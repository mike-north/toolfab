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
 *   - reads the tool's bytes once and checks their sha256 against the pin,
 *     then runs the interpreter the registry names on a read-only copy of
 *     those bytes in a fresh private folder, checked again after it is
 *     written and removed when the tool exits. The tool file itself is never
 *     executed, so it needs no execute bit, and an edit to it after the check
 *     does not change what runs. A tool runs as its own main script, as it
 *     would from its file, and a load relative to the tool
 *     (`require("./x")`, `source "$(dirname "$0")/x"`) finds nothing rather
 *     than code in whatever folder the shell is in: a tool is one reviewed
 *     file. (A bash `source ./x` is relative to the working directory by
 *     definition, as it would be from the file.)
 *
 * This keeps an agent's commands from running other bytes by mistake or
 * through a path the hook does not see. It is not a sandbox: a process
 * already running as the same user can still write to the private copy.
 *
 * Run owns which bytes run and the run log. Each tool owns its own
 * preconditions (a merge tool checks CI, for example).
 */
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { isAbsolute, join, resolve } from "node:path";
import { constants } from "node:os";
import { _sha256OfBytes } from "../lib/fsutil.js";
import { _isInterpreter, _readShebang, type _Interpreter } from "../lib/interpreter.js";
import { _readRegistry, _metadataText, type _Registry, type _ToolEntry } from "../lib/registry.js";
import {
  _isQuarantinedRegistryPath,
  _normalizePath,
  _normalizeUserRegistryPath,
  _registryPathFor,
  _resolveHome,
  _sameFile,
  _userStateDir,
} from "../lib/scope.js";
import { _errorMessage } from "../lib/validation.js";
import { _registeredToolName, _TOOL_NAME as TOOL_NAME } from "../lib/run-rule.js";


/** Exit status when run refuses to start a tool it found, as a shell does for a file it cannot execute. */
const EXIT_REFUSED = 126;
/** Exit status when no tool has the name, as a shell does for an unknown command. */
const EXIT_NOT_FOUND = 127;

/** Where a host names the session's project, most specific first. */
const PROJECT_VARIABLES = ["TOOLFAB_PROJECT_DIR", "CLAUDE_PROJECT_DIR", "CURSOR_PROJECT_DIR"] as const;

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
  for (const key of PROJECT_VARIABLES) {
    const dir = process.env[key];
    if (dir && isAbsolute(dir)) return resolve(dir);
  }
  return null;
}

/** True when the host has named a project in any form, usable or not; --project is then refused. @internal */
export function _hostNamesProject(): boolean {
  return PROJECT_VARIABLES.some((key) => Boolean(process.env[key]));
}

/** The tool run selected, with the file its scope resolves it to. @internal */
export interface _SelectedRunTool {
  entry: _ToolEntry;
  scope: "project" | "user";
  abs: string;
  /** Directory holding the scope's registry, where the run log is kept. */
  stateDir: string;
}

/** A selection is a tool to check, or a refusal to print. @internal */
export type _RunSelection = { ok: true; tool: _SelectedRunTool } | { ok: false; error: string; notFound: boolean };

/** A lookup keeps one registry snapshot per scope for a batch of names. @internal */
export interface _RunLookup {
  projectStatus: () => "absent" | "invalid" | "present";
  select: (name: string) => _RunSelection;
}

type RegistryIndex = { status: "absent" | "invalid" } | { status: "present"; entries: Map<string, _ToolEntry[]> };

/** One registry observation used to construct an indexed lookup. @internal */
export type _RegistrySnapshot = { status: "absent" | "invalid" } | { status: "present"; registry: _Registry };

/** Read a registry with the same absence and parse behavior as execution. */
function readRegistrySnapshot(path: string): _RegistrySnapshot {
  if (!existsSync(path)) return { status: "absent" };
  const registry = _readRegistry(path);
  return registry ? { status: "present", registry } : { status: "invalid" };
}

/** Build the index from the same names and quarantines used for execution. */
function indexRegistry(path: string, kind: "project" | "user", homeProject: boolean, readSnapshot: (path: string) => _RegistrySnapshot): RegistryIndex {
  const snapshot = readSnapshot(path);
  if (snapshot.status !== "present") return { status: snapshot.status };
  const registry = snapshot.registry;
  const entries = new Map<string, _ToolEntry[]>();
  for (const tool of registry.tools) {
    if (tool === null || _isQuarantinedRegistryPath(tool.path, kind, homeProject)) continue;
    const name = _registeredToolName(tool);
    if (typeof name !== "string") continue;
    const matches = entries.get(name) ?? [];
    matches.push(tool);
    entries.set(name, matches);
  }
  return { status: "present", entries };
}

/** Resolve names against lazily read, indexed registries; project lookup retains precedence. @internal */
export function _createRunLookup(projectDir: string | null, home: string, userStateDir: string, readSnapshot: (path: string) => _RegistrySnapshot = readRegistrySnapshot): _RunLookup {
  const userRegPath = join(userStateDir, "registry.json");
  const regPath = projectDir ? _registryPathFor(projectDir) : null;
  let projectIndex: RegistryIndex | undefined;
  let userIndex: RegistryIndex | undefined;
  const project = (): RegistryIndex => {
    if (projectIndex) return projectIndex;
    if (!projectDir || !regPath || _sameFile(regPath, userRegPath)) return projectIndex = { status: "absent" };
    return projectIndex = indexRegistry(regPath, "project", _sameFile(projectDir, home), readSnapshot);
  };
  const user = (): RegistryIndex => userIndex ??= indexRegistry(userRegPath, "user", false, readSnapshot);
  const select = (name: string): _RunSelection => {
    const projectRegistry = project();
    if (projectRegistry.status === "invalid") {
      return { ok: false, notFound: false, error: `Error: the project registry ${regPath ?? ""} is not valid JSON with a "tools" array, so no tool runs until it is fixed.\n` };
    }
    if (projectRegistry.status === "present" && projectDir && regPath) {
      const matches = projectRegistry.entries.get(name) ?? [];
      if (matches.length > 1) return { ok: false, notFound: false, error: `Error: more than one project registry entry is named "${name}". Edit ${regPath} so exactly one is.\n` };
      const [entry] = matches;
      if (entry) {
        const path = _normalizePath(entry.path);
        if (!path) return { ok: false, notFound: false, error: `Error: the project entry "${name}" has an invalid path, so it cannot run.\n` };
        return { ok: true, tool: { entry, scope: "project", abs: join(projectDir, path), stateDir: join(projectDir, ".claude", "toolfab") } };
      }
    }
    const userRegistry = user();
    if (userRegistry.status === "invalid") return { ok: false, notFound: false, error: `Error: the user registry ${userRegPath} is not valid JSON with a "tools" array.\n` };
    if (userRegistry.status === "present") {
      const matches = userRegistry.entries.get(name) ?? [];
      if (matches.length > 1) return { ok: false, notFound: false, error: `Error: more than one user registry entry is named "${name}". Edit ${userRegPath} so exactly one is.\n` };
      const [entry] = matches;
      if (entry) {
        const path = _normalizeUserRegistryPath(entry.path);
        if (!path) return { ok: false, notFound: false, error: `Error: the user entry "${name}" has an invalid path, so it cannot run.\n` };
        return { ok: true, tool: { entry, scope: "user", abs: join(userStateDir, path), stateDir: userStateDir } };
      }
    }
    const where = projectDir
      ? `the project registry (${_registryPathFor(projectDir)}) or the user registry`
      : `the user registry. No project is known here (TOOLFAB_PROJECT_DIR, CLAUDE_PROJECT_DIR and CURSOR_PROJECT_DIR are unset), so project tools were not looked up. ` +
        `In an agent session, the toolfab plugin's SessionStart hook sets it; restart the session if the plugin was installed after it began. ` +
        `When you run a tool yourself in a terminal, pass --project <dir> before the name`;
    return { ok: false, notFound: true, error: `Error: no tool named "${name}" in ${where}.\n` };
  };
  return { projectStatus: () => project().status, select };
}

/** Pick the tool: a project entry of that name shadows any user entry, whatever its status. @internal */
export function _selectRunTool(name: string, projectDir: string | null, home: string, userStateDir: string, lookup?: _RunLookup): _RunSelection {
  return (lookup ?? _createRunLookup(projectDir, home, userStateDir)).select(name);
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
    const log = join(stateDir, "runs.jsonl");
    // Both files sit where an agent can write; a symlink there would turn
    // the log's trim into a truncation of whatever file it points at.
    if ([gitignore, log].some((path) => existsSync(path) && lstatSync(path).isSymbolicLink())) return;
    const ignored = existsSync(gitignore) ? readFileSync(gitignore, "utf8") : "";
    if (!ignored.split("\n").includes("runs.jsonl")) {
      writeFileSync(gitignore, `${ignored}${ignored && !ignored.endsWith("\n") ? "\n" : ""}runs.jsonl\n`);
    }
    appendFileSync(log, `${JSON.stringify(line)}\n`);
    const lines = readFileSync(log, "utf8").split("\n").filter(Boolean);
    if (lines.length > LOG_MAX_LINES) writeFileSync(log, `${lines.slice(-LOG_KEEP_LINES).join("\n")}\n`);
  } catch {
    // The log is a record, not a gate.
  }
}

/** Why the bytes cannot run, or the verified bytes and how to run them. */
type Checked =
  | { ok: true; bytes: Buffer; interpreter: _Interpreter; program: string; sha256: string }
  | { ok: false; error: string; sha256: string | null };

/** Check status, pin and interpreter against the bytes read once from disk. */
function check(tool: _SelectedRunTool, name: string): Checked {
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
  // The pin covers the bytes, not the registry's interpreter field, so the
  // name must still agree with the shebang the human reviewed.
  const shebang = _readShebang(bytes.toString("utf8"));
  if (shebang.interpreter !== entry.interpreter || !shebang.program) {
    return {
      ok: false,
      sha256,
      error: `Error: "${name}" names the interpreter "${entry.interpreter}" in the registry, but its reviewed first line says otherwise ("${shebang.firstLine}"). Approve it again.\n`,
    };
  }
  // Node runs as the Node running toolfab; bash runs as the reviewed shebang
  // names it: a direct absolute path, or a PATH lookup for `env bash`.
  const program = entry.interpreter === "node" ? process.execPath : shebang.program;
  return { ok: true, bytes, interpreter: entry.interpreter, program, sha256 };
}

/** Explain why a selected tool cannot be started. @internal */
export function _runRefusal(tool: _SelectedRunTool, name: string): string | null {
  const result = check(tool, name);
  return result.ok ? null : result.error.trim();
}

/** Copies older than this belong to runs that were killed outright, not to a tool still running; the next run removes them. */
const STALE_COPY_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Write the verified bytes, read-only, into a fresh private folder under
 * the user state directory's run/ and read them back, so what the interpreter opens is
 * exactly what was hashed. The folder is the user's own, so a bare package
 * import walks up through the configured state directory's ancestors, and
 * an empty package.json at its root keeps Node from taking a module "type"
 * from one further up: a tool runs as CommonJS or ES module by its own
 * syntax. The file is named for the tool without its extension, so a tool
 * that prints its own name shows that name, and Node goes by its syntax.
 */
function privateCopy(bytes: Buffer, name: string, userStateDir: string): { dir: string; file: string } | string {
  let dir: string | undefined;
  try {
    const root = join(userStateDir, "run");
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const pkg = join(root, "package.json");
    if (!existsSync(pkg) || lstatSync(pkg).isSymbolicLink() || readFileSync(pkg, "utf8") !== "{}\n") {
      // Replace by rename, so a planted symlink is replaced rather than written through.
      const tmp = mkdtempSync(join(root, "p-"));
      writeFileSync(join(tmp, "package.json"), "{}\n");
      renameSync(join(tmp, "package.json"), pkg);
      rmSync(tmp, { recursive: true, force: true });
    }
    sweepStaleCopies(root);
    dir = mkdtempSync(join(root, "r-"));
    // The copy keeps the tool's name without any extension, which would
    // otherwise decide Node's module type instead of the tool's own syntax.
    const file = join(dir, name.replace(/\..*$/, ""));
    writeFileSync(file, bytes, { mode: 0o400, flag: "wx" });
    if (!readFileSync(file).equals(bytes)) {
      rmSync(dir, { recursive: true, force: true });
      return "the private copy of the tool did not match the verified bytes";
    }
    return { dir, file };
  } catch (err) {
    if (dir) rmSync(dir, { recursive: true, force: true });
    return _errorMessage(err);
  }
}

/** Remove copies left by runs that were killed before they could clean up. */
function sweepStaleCopies(root: string): void {
  const now = Date.now();
  for (const entry of readdirSync(root)) {
    if (!entry.startsWith("r-")) continue;
    const path = join(root, entry);
    try {
      if (now - statSync(path).mtimeMs > STALE_COPY_MS) rmSync(path, { recursive: true, force: true });
    } catch {
      // Another run may be removing it.
    }
  }
}

/** Signals sent to toolfab alone that the tool must also get, so it never outlives the run. */
const FORWARDED = ["SIGTERM", "SIGHUP", "SIGQUIT"] as const;

/** Run the interpreter on the private copy and resolve to the tool's exit status. */
function runInterpreter(program: string, file: string, args: string[]): Promise<number | Error> {
  return new Promise((done) => {
    const child = spawn(program, [file, ...args], { stdio: "inherit" });
    // The terminal sends Ctrl-C to the whole process group, so the tool gets
    // it already; toolfab waits for the tool and records the outcome.
    const ignoreInterrupt = (): void => undefined;
    const forward = (signal: NodeJS.Signals): void => {
      child.kill(signal);
    };
    process.on("SIGINT", ignoreInterrupt);
    for (const signal of FORWARDED) process.on(signal, forward);
    const finish = (result: number | Error): void => {
      process.off("SIGINT", ignoreInterrupt);
      for (const signal of FORWARDED) process.off(signal, forward);
      done(result);
    };
    child.once("error", finish);
    child.once("close", (status, signal) => {
      const signo = signal ? constants.signals[signal] : undefined;
      finish(status ?? (signo !== undefined ? 128 + signo : 1));
    });
  });
}

/** Run an approved tool by name and resolve to its exit status. @internal */
export async function _runTool({ name, args, projectDir }: _RunOptions): Promise<number> {
  if (!TOOL_NAME.test(name)) {
    process.stderr.write(`Error: "${name}" is not a tool name. Pass the name from the registry, not a path.\n`);
    return EXIT_NOT_FOUND;
  }
  const sessionProject = _sessionProjectDir();
  if (projectDir && _hostNamesProject()) {
    process.stderr.write(
      `Error: this session's project is ${sessionProject ?? "named by the host"}, so --project is refused: an agent session runs only ` +
        `its own project's tools. --project is for running a tool yourself outside an agent session.\n`,
    );
    return EXIT_REFUSED;
  }
  const home = _resolveHome();
  if (!home) {
    process.stderr.write(`Error: could not resolve the home directory, where toolfab keeps the private copy a tool runs from.\n`);
    return EXIT_REFUSED;
  }
  const userStateDir = _userStateDir(home, process.env, process.platform);
  const project = projectDir ? resolve(projectDir) : sessionProject;
  const selection = _selectRunTool(name, project, home, userStateDir);
  const started = Date.now();
  if (!selection.ok) {
    process.stderr.write(selection.error);
    return selection.notFound ? EXIT_NOT_FOUND : EXIT_REFUSED;
  }
  const { tool } = selection;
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
  const checked = check(tool, name);
  if (!checked.ok) {
    record("refused", null, checked.sha256);
    process.stderr.write(checked.error);
    return EXIT_REFUSED;
  }
  const copy = privateCopy(checked.bytes, name, userStateDir);
  if (typeof copy === "string") {
    record("refused", null, checked.sha256);
    process.stderr.write(`Error: could not prepare "${name}" to run: ${copy}.\n`);
    return EXIT_REFUSED;
  }
  let result: number | Error;
  try {
    result = await runInterpreter(checked.program, copy.file, args);
  } finally {
    rmSync(copy.dir, { recursive: true, force: true });
  }
  if (result instanceof Error) {
    record("refused", null, checked.sha256);
    process.stderr.write(`Error: could not start ${checked.program} for "${name}": ${result.message}.\n`);
    return EXIT_REFUSED;
  }
  record("ran", result, checked.sha256);
  return result;
}
