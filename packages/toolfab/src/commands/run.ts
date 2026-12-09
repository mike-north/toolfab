/**
 * `toolfab run <name> [args...]` — the only way an approved tool runs.
 *
 * The property it upholds: only a file a human reviewed runs, from whatever
 * folder the shell is in, and an approval keeps working when the project is
 * moved or cloned. So run:
 *
 *   - finds the tool by its registry name, never by a path the caller types;
 *   - takes the project from the host session, never from the working
 *     directory, so `cd ../other && toolfab run x` still means this session's
 *     project, exactly as skills and rules do (see _sessionProjectDir);
 *   - reads the tool's bytes once, checks their sha256 against the pin, and
 *     hands those same in-memory bytes to the interpreter the registry names.
 *     The file on disk is never executed, so it needs no execute bit, and a
 *     write after the check cannot change what runs.
 *
 * Run owns which bytes run and the run log. Each tool owns its own
 * preconditions (a merge tool checks CI, for example).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { isAbsolute, join, resolve } from "node:path";
import { constants } from "node:os";
import { _sha256OfBytes } from "../lib/fsutil.js";
import { _isInterpreter, _readShebang, type _Interpreter } from "../lib/interpreter.js";
import { _readRegistry, _metadataText, type _ToolEntry } from "../lib/registry.js";
import {
  _normalizePath,
  _normalizeUserPath,
  _registryPathFor,
  _resolveHome,
  _sameFile,
  _userRegistryPath,
} from "../lib/scope.js";
import { _errorMessage } from "../lib/validation.js";

/** A tool name is one path segment that cannot be read as an option. */
const TOOL_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/**
 * Tool bytes travel to the interpreter as one argv string. Linux refuses a
 * single argument over 128 KiB; tools are small scripts, so a lower cap keeps
 * the failure legible instead of an E2BIG from the kernel.
 */
const MAX_TOOL_BYTES = 100 * 1024;

/** Options for one run; `projectDir` is an explicit --project given before the name. @internal */
export interface _RunOptions {
  name: string;
  args: string[];
  projectDir?: string | undefined;
}

/**
 * The project of the host session this command runs in. Claude Code gives
 * its hooks the project dir but not the Bash commands an agent runs, so the
 * toolfab SessionStart hook exports TOOLFAB_PROJECT_DIR into every Bash
 * command of the session (through CLAUDE_ENV_FILE). An export in one command
 * does not reach the next, and setting the variable inside a command changes
 * the command text, which then no longer matches the allow rule for this tool,
 * so the human is asked. The working directory is never consulted: after
 * `cd ../other-project` it points at another project's folder, and that
 * project's tools must not run, just as its skills and rules do not load.
 * @internal
 */
export function _sessionProjectDir(): string | null {
  const dir =
    process.env["TOOLFAB_PROJECT_DIR"] || process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"];
  return dir && isAbsolute(dir) ? resolve(dir) : null;
}

/** The tool run selected, with the file its scope resolves it to. */
interface Selected {
  entry: _ToolEntry;
  scope: "project" | "user";
  abs: string;
  /** Directory holding the scope's registry, where the run log is kept. */
  stateDir: string;
}

/** A selection is a tool to check, or a refusal to print. */
type Selection = { ok: true; tool: Selected } | { ok: false; error: string; stateDir: string | null };

/** Entries with this name; more than one is a registry the human must fix, not a choice to guess. */
function named(tools: readonly (_ToolEntry | null)[], name: string): _ToolEntry[] {
  return tools.filter((t): t is _ToolEntry => t !== null && t.name === name);
}

/** Pick the tool: a project entry of that name shadows any user entry, whatever its status. */
function select(name: string, projectDir: string | null, home: string | null): Selection {
  const userRegPath = home ? _userRegistryPath(home) : null;
  if (projectDir) {
    const regPath = _registryPathFor(projectDir);
    const stateDir = join(projectDir, ".claude", "toolfab");
    const isUserRegistry = userRegPath !== null && _sameFile(regPath, userRegPath);
    if (!isUserRegistry && existsSync(regPath)) {
      const registry = _readRegistry(regPath);
      if (!registry) {
        return {
          ok: false,
          stateDir: null,
          error: `Error: the project registry ${regPath} is not valid JSON with a "tools" array, so no tool runs until it is fixed.\n`,
        };
      }
      const matches = named(registry.tools, name);
      if (matches.length > 1) {
        return { ok: false, stateDir, error: `Error: more than one project registry entry is named "${name}". Edit ${regPath} so exactly one is.\n` };
      }
      const [entry] = matches;
      if (entry) {
        const path = _normalizePath(entry.path);
        if (!path) return { ok: false, stateDir, error: `Error: the project entry "${name}" has an invalid path, so it cannot run.\n` };
        return { ok: true, tool: { entry, scope: "project", abs: join(projectDir, path), stateDir } };
      }
    }
  }
  if (home && userRegPath && existsSync(userRegPath)) {
    const stateDir = join(home, ".claude", "toolfab");
    const registry = _readRegistry(userRegPath);
    if (!registry) {
      return { ok: false, stateDir: null, error: `Error: the user registry ${userRegPath} is not valid JSON with a "tools" array.\n` };
    }
    const matches = named(registry.tools, name);
    if (matches.length > 1) {
      return { ok: false, stateDir, error: `Error: more than one user registry entry is named "${name}". Edit ${userRegPath} so exactly one is.\n` };
    }
    const [entry] = matches;
    if (entry) {
      const path = _normalizeUserPath(entry.path);
      if (!path) return { ok: false, stateDir, error: `Error: the user entry "${name}" has an invalid path, so it cannot run.\n` };
      return { ok: true, tool: { entry, scope: "user", abs: resolve(home, ".claude", "toolfab", path), stateDir } };
    }
  }
  const where = projectDir
    ? `the project registry (${_registryPathFor(projectDir)}) or the user registry`
    : `the user registry. No project is known for this session (TOOLFAB_PROJECT_DIR is unset), so project tools are not looked up: run it from an agent session with the toolfab plugin, or pass --project <dir> before the name`;
  return { ok: false, stateDir: null, error: `Error: no tool named "${name}" in ${where}.\n` };
}

/** One line per run, kept next to the scope's registry. Arguments are left out: they can carry secrets. */
interface RunLogLine {
  ts: string;
  name: string;
  scope: "project" | "user";
  sha256: string | null;
  argc: number;
  outcome: "ran" | "refused";
  exitCode: number | null;
  durationMs: number;
}

/** The log keeps the most recent lines only, like the history log. */
const LOG_MAX_LINES = 2000;
/** Lines kept when the log is trimmed. */
const LOG_KEEP_LINES = 1500;

/** Append a run record. Logging never changes the run's outcome. */
function logRun(stateDir: string, line: RunLogLine): void {
  try {
    mkdirSync(stateDir, { recursive: true });
    const gitignore = join(stateDir, ".gitignore");
    const ignored = existsSync(gitignore) ? readFileSync(gitignore, "utf8") : "";
    if (!ignored.split("\n").includes("runs.jsonl")) {
      writeFileSync(gitignore, `${ignored}${ignored && !ignored.endsWith("\n") ? "\n" : ""}runs.jsonl\n`);
    }
    const log = join(stateDir, "runs.jsonl");
    appendFileSync(log, `${JSON.stringify(line)}\n`);
    const lines = readFileSync(log, "utf8").split("\n").filter(Boolean);
    if (lines.length > LOG_MAX_LINES) writeFileSync(log, `${lines.slice(-LOG_KEEP_LINES).join("\n")}\n`);
  } catch {
    // The log is a record, not a gate.
  }
}

/** Why the bytes cannot run, or the text and interpreter to run them with. */
type Checked = { ok: true; text: string; interpreter: _Interpreter; sha256: string } | { ok: false; error: string; sha256: string | null };

/** Check status, pin and interpreter against the bytes read once from disk. */
function check(tool: Selected, name: string): Checked {
  const { entry } = tool;
  if (entry.status !== "approved") {
    return { ok: false, sha256: null, error: `Error: "${name}" is ${_metadataText(entry.status ?? "unknown")}, not approved, so it cannot run.\n` };
  }
  let bytes: Buffer;
  try {
    bytes = readFileSync(tool.abs);
  } catch (err) {
    return { ok: false, sha256: null, error: `Error: could not read "${name}" at ${tool.abs}: ${_errorMessage(err)}.\n` };
  }
  const sha256 = _sha256OfBytes(bytes);
  if (sha256 !== entry.approvedSha256) {
    return {
      ok: false,
      sha256,
      error: `Error: "${name}" (${tool.abs}) has changed since it was approved (sha256 mismatch), so it does not run. Re-review it and approve it again.\n`,
    };
  }
  if (!_isInterpreter(entry.interpreter)) {
    return {
      ok: false,
      sha256,
      error: `Error: "${name}" has no pinned interpreter in its registry entry. Approve it again so approve pins the interpreter from its shebang.\n`,
    };
  }
  if (bytes.length > MAX_TOOL_BYTES || bytes.includes(0)) {
    return { ok: false, sha256, error: `Error: "${name}" is not a text script of at most ${String(MAX_TOOL_BYTES)} bytes, so it cannot be passed to its interpreter.\n` };
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, sha256, error: `Error: "${name}" is not valid UTF-8, so it cannot be passed to its interpreter unchanged.\n` };
  }
  // The pin covers the bytes, not the registry's interpreter field, so the
  // name must still agree with the shebang the human reviewed.
  const shebang = _readShebang(text);
  if (shebang.interpreter !== entry.interpreter) {
    return {
      ok: false,
      sha256,
      error: `Error: "${name}" names the interpreter "${entry.interpreter}" in the registry, but its reviewed first line says otherwise ("${shebang.firstLine}"). Approve it again.\n`,
    };
  }
  return { ok: true, text, interpreter: entry.interpreter, sha256 };
}

/**
 * The interpreter command for the verified text. The text is one argv string,
 * so what runs is exactly what was hashed; the tool's own stdin stays free.
 * Each form gives the tool its name as $0 or process.argv[1], and its
 * arguments where a script file would see them.
 */
function command(interpreter: _Interpreter, text: string, name: string, args: string[]): [string, string[]] {
  if (interpreter === "node") return [process.execPath, ["-e", text, "--", name, ...args]];
  return ["bash", ["-c", text, name, ...args]];
}

/** Run an approved tool by name and return its exit status. @internal */
export function _runTool({ name, args, projectDir }: _RunOptions): number {
  if (!TOOL_NAME.test(name)) {
    process.stderr.write(`Error: "${name}" is not a tool name. Pass the name from the registry, not a path.\n`);
    return 2;
  }
  const home = _resolveHome();
  const project = projectDir ? resolve(projectDir) : _sessionProjectDir();
  const selection = select(name, project, home);
  const started = Date.now();
  if (!selection.ok) {
    process.stderr.write(selection.error);
    return 2;
  }
  const { tool } = selection;
  const checked = check(tool, name);
  const record = (outcome: "ran" | "refused", exitCode: number | null, sha256: string | null): void => {
    logRun(tool.stateDir, {
      ts: new Date().toISOString(),
      name,
      scope: tool.scope,
      sha256,
      argc: args.length,
      outcome,
      exitCode,
      durationMs: Date.now() - started,
    });
  };
  if (!checked.ok) {
    record("refused", null, checked.sha256);
    process.stderr.write(checked.error);
    return 2;
  }
  const [file, argv] = command(checked.interpreter, checked.text, name, args);
  const result = spawnSync(file, argv, { stdio: "inherit" });
  if (result.error) {
    record("refused", null, checked.sha256);
    process.stderr.write(`Error: could not start ${checked.interpreter} for "${name}": ${result.error.message}.\n`);
    return 2;
  }
  const signal = result.signal ? constants.signals[result.signal] : undefined;
  const exitCode = result.status ?? (signal !== undefined ? 128 + signal : 1);
  record("ran", exitCode, checked.sha256);
  return exitCode;
}
