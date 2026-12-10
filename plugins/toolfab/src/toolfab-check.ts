/**
 * toolfab-check: PreToolUse "brain" for the toolfab plugin.
 *
 * Spawned by toolfab-gate.sh only when a Bash command is a plausible
 * candidate (references a registered tool, hits a coarse watch token, a
 * project config exists, or the command mentions the toolfab CLI or the
 * legacy toolfab-approve.mjs). It makes the precise decision:
 *
 *   0. Approve-guard — best-effort nudge against an agent running a
 *      committing promotion (`toolfab approve` without --dry-run, or the
 *      legacy toolfab-approve.mjs; promotion is human-initiated via
 *      /toolfab:approve). Registry-independent; runs before scope
 *      resolution. See its own comment below for the durable-gate note.
 *
 *   1. Hash-pin — if the command invokes a registered tool, the tool must be
 *      status:approved AND its on-disk sha256 must match approvedSha256.
 *      Otherwise DENY (the script was edited or never approved). A matching
 *      approved tool is ALLOWED through to the normal permission flow (the
 *      user's `Bash(path:*)` allowlist rule auto-approves it).
 *
 *   2. Redirect — if the command matches the effective watchlist (shipped
 *      defaults ± project config) and an approved tool's `covers` pattern
 *      matches it, DENY and name the tool to use instead. A watched command
 *      with no covering tool is ALLOWED (never block novel uses).
 *
 * Fail-open: any infrastructure error (bad stdin, unreadable files) exits 0
 * so a hook bug can never brick the user's shell. The permission system, not
 * this hook, is the security boundary; this is a guidance/redirect layer.
 *
 * Escape hatch: CLAUDE_TOOLFAB_HOOK=off disables the hook entirely.
 *
 * @see https://code.claude.com/docs/en/hooks.md
 */
import { isRecord, isArray, isTool, metadataText, parseInput, parseRecord } from './input.ts';
import type { HookInput, JsonRecord, Tool } from './input.ts';
import { readFileSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, isAbsolute, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

/** Registry location context is ephemeral and is never persisted as registry data. */
interface ScopedTool extends Tool { _scope: string; _root: string }

/** Installed executable location anchors shipped defaults without requiring a workspace checkout. */
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
/** The installed plugin's defaults remain the source of inherited redirect patterns. */
const DEFAULT_WATCHLIST_PATH = join(
  SCRIPT_DIR,
  '..',
  'skills',
  'toolfab',
  'references',
  'watchlist-defaults.json',
);

/** Apply inherited promotion, integrity and redirect guards without expanding command matching responsibilities. */
function main() {
  if (process.env['CLAUDE_TOOLFAB_HOOK'] === 'off') return;

  let input;
  try {
    input = parseInput(readFileSync(0, 'utf8'));
  } catch {
    return; // fail-open
  }
  // The Bash-tool matcher is called `Bash` on Claude/Codex and `Shell` on
  // Cursor (its preToolUse hook). Accept either; anything else is not ours.
  if (input.tool_name !== 'Bash' && input.tool_name !== 'Shell') return;
  // Event name is `PreToolUse` (Claude/Codex) or `preToolUse` (Cursor); some
  // hosts omit it. Only reject a clearly-different event.
  const evt = input.hook_event_name;
  if (evt && evt !== 'PreToolUse' && evt !== 'preToolUse') return;
  // Legacy direct-wiring compatibility: since PR #32, the shipped cursor.json
  // routes Cursor's preToolUse through the emitted cursor-shim.mjs, which
  // rewrites `Shell` -> `Bash` and translates the deny shape itself before
  // this script ever sees the event — so on the current shipped wiring,
  // `tool_name` is always `Bash` here and this branch is unreachable. But
  // installs still running a pre-0.7.0-toolkit version of the plugin ship
  // the pre-shim cursor.json, which feeds `Shell` directly into this script,
  // so we still need to detect it and emit Cursor's own deny contract for
  // those installs. Keep this branch until pre-shim installs are plausibly
  // gone.
  //
  // This IS the kind of hand-rolled Shell/Bash harness-detection branching
  // #34 wants handlers to stop doing in favor of payload-adapter's normalized
  // `harness.name`/`is_subagent` fields. It is a deliberate, benchmarked
  // exception for the PreToolUse Bash hot path specifically: #38 measured
  // that piping the adapter (sh + jq) ahead of toolfab-gate.sh roughly
  // doubles the cost of the not-opted-in no-op path (the one path whose
  // entire reason for existing is that it's ~free for shells that never
  // opted into toolfab), so adoption was declined here and #34 was updated
  // to scope its criterion around this exception rather than re-litigate it
  // per PR. The PostToolUse logger and dream's Stop hook are not on a hot
  // path and are unaffected — see #38.
  const isCursor = input.tool_name === 'Shell';

  const command = input.tool_input?.['command'];
  if (typeof command !== 'string' || !command.trim()) return;

  // Run guard: `toolfab run` takes its project from TOOLFAB_PROJECT_DIR,
  // which the SessionStart hook exports. Anything in the same shell that runs
  // before it (an assignment, `export`, a loop variable, `env`, `eval`) or
  // `--project` could point it at another project's tools, so this steers an
  // agent to run it on its own. A pipe or redirect around it changes nothing
  // it reads. This is steering, not the boundary: a command the shell expands
  // into `toolfab run` (brace expansion, a glob, an unquoted `$(...)` verb,
  // `$IFS`, a variable, `eval "..."`, `bash -c '...'`) is not recognized
  // here. When the quoting can't be read (`${...}`, `$'...'`, a quoted
  // `$(...)`), a toolfab word before an expansion is denied even if it is
  // only an argument, as in `grep toolfab "${F}"`. The boundary is the host's
  // permission check, which asks the human unless every part of the command
  // matches an allow rule, and the rules toolfab grants name only
  // `<toolfab> run <name>` itself.
  if (invokesToolfabRun(command) && !runsToolfabRunAlone(command)) {
    deny(
      'Run `toolfab run <name> [args]` as a command on its own; piping its output or redirecting it is fine. ' +
        'Nothing may come before it in the same command (no `cd`, `;`, `&&`, variable assignment, `env`, `eval` ' +
        'or subshell), and `--project` is not for agents. toolfab run always uses this session\'s project, ' +
        'whatever the current folder, so there is nothing to set up first. If this command only mentions ' +
        'toolfab in text, such as a multi-line commit message, write that text to a file and pass the file.',
      isCursor,
    );
    return;
  }

  // Promotion guard: agents never run a committing promotion or retirement —
  // there is no marker or escape. Two invocation shapes are guarded: the
  // `toolfab` CLI (`toolfab.mjs`/`toolfab`) running its `approve` or
  // `revoke` verb without `--dry-run` (both mutate settings.json and the live
  // tool files), and the legacy `toolfab-approve.mjs` script (retired from
  // this plugin, but older installs and muscle memory still produce the
  // command shape). Read-only forms — `--dry-run`, `--help`, and every other
  // CLI verb (verify/lint/list/analyze) — always pass since they write
  // nothing; a committing run is denied with a steer telling the agent to hand
  // the exact command to the human, who runs it in their own terminal. This
  // hook IS the agent-side boundary for promotion; the durable cryptographic
  // gate is the attest-it seal (#76, docs/toolfab/attest-it-admission.md).
  // Only actual invocations are guarded — read-only references to the files
  // (`cat`/`grep`/`rg ... toolfab.mjs`) pass through untouched.
  if (invokesCommittingPromotion(command)) {
    deny(
      'Promotion and retirement are human acts, run in the human\'s own terminal ' +
        '— never by an agent. Preview with `--dry-run`, then print the exact ' +
        'command and ask the user to run it themselves. See `/toolfab:approve`.',
      isCursor,
    );
    return;
  }

  const root = projectRoot(input);

  // User scope: tools defined once in ~/.claude/toolfab/registry.json and
  // reused across every project. Resolved defensively — if the home
  // directory can't be determined, the user scope is simply empty (never
  // crash the fail-open hook over it).
  const home = resolveHome();
  const userToolsDir = home ? join(home, '.claude', 'toolfab') : null;
  const userRegistryPath = userToolsDir ? join(userToolsDir, 'registry.json') : null;
  const projectRegistryPath = join(root, '.claude', 'toolfab', 'registry.json');

  // The project registry path and the user registry path resolve to the same
  // file when the session's project root IS the home directory (a session
  // rooted at `~`, or at a path that resolves to it via symlink). Ingesting that
  // file a second time as "project scope" mis-tags every entry: a user
  // tool's `path` is relative to `<home>/.claude/toolfab/`, not to `root`,
  // so hashDenial() resolves the wrong on-disk file (false "could not be
  // read" denials) and displayPath() emits the relative `tools/<name>` form,
  // which can't match the user's absolute `Bash(<abs>:*)` allowlist rule.
  // The fix is to treat the project registry as empty in that case and let
  // the genuine user-scope ingestion below (which resolves paths correctly)
  // handle everything — issue #36.
  const projectIsUserRegistry = userRegistryPath !== null && sameFile(projectRegistryPath, userRegistryPath);

  const registry = projectIsUserRegistry ? null : readJson(projectRegistryPath);
  const projectTools = (isArray(registry?.['tools']) ? registry['tools'] : []).filter(isTool);
  const projectNames = new Set(projectTools.filter((t) => typeof t.path === 'string').map((t) => t.name));

  const userRegistry = userToolsDir ? readJson(userRegistryPath) : null;
  const rawUserTools = (isArray(userRegistry?.['tools']) ? userRegistry['tools'] : []).filter(isTool);
  // Project shadows user on name collision: a user tool whose `name` matches
  // a project tool is ignored entirely while the project defines it.
  const userTools = rawUserTools
    .filter((t) => typeof t.path === 'string' && isUserToolPath(t.path))
    .filter((t) => !projectNames.has(t.name))
    .map((t) => ({ ...t, _scope: 'user', _root: userToolsDir ?? root }));

  const tools = [...projectTools.map((t) => ({ ...t, _scope: 'project', _root: root })), ...userTools];

  // Step 1 — hash-pin. If the command invokes a registered tool, that fully
  // governs the decision (allow or deny); never fall through to redirect.
  // Project tools are listed first, so a basename collision resolves in the
  // project's favor (project precedence).
  const invoked = tools.find((t) => typeof t.path === 'string' && invokesTool(command, t));
  if (invoked) {
    // A tool approved with the `toolfab run <name>` rule runs only that way
    // in Claude Code: its file sits in a use-only-toolfab-to-run folder and is not
    // the command the rule allows. Running it by path, or through `bash`,
    // `sh`, `source`, `.` or `node`, would skip that rule and the run-time
    // hash check, so steer the agent back.
    if (!isCursor && runsByName(invoked)) {
      deny(
        `\`${metadataText(invoked.name)}\` is an approved toolfab tool. Run it as \`toolfab run ${String(invoked.name)}` +
          `${typeof invoked.args === 'string' && invoked.args ? ' ' + invoked.args : ''}\`, on its own, ` +
          'not by its file path or through bash, sh, source, . or node. toolfab run checks the file before running it.',
        isCursor,
      );
      return;
    }
    const denial = hashDenial(invoked);
    if (denial) deny(denial, isCursor);
    return; // approved + matching hash → allow through untouched
  }

  // Step 2 — redirect. Only meaningful if the command is watched.
  const projectConfigPath = join(root, '.claude', 'toolfab', 'config.json');
  const userConfigPath = userToolsDir ? join(userToolsDir, 'config.json') : null;
  // Same $HOME-rooted-session conflation as the registry (issue #36): when the
  // project root IS the home dir, the user and project config files are the
  // same file. Reading it as both layers would apply its `add`/`remove`
  // twice, which is a no-op for `add` (union) but is exactly the kind of
  // double-application the acceptance criteria call out — so read it once.
  const projectIsUserConfig = userConfigPath !== null && sameFile(projectConfigPath, userConfigPath);
  const userConfig = !projectIsUserConfig && userConfigPath ? readJson(userConfigPath) : null;
  const projectConfig = readJson(projectConfigPath);
  const watchlist = effectiveWatchlist(userConfig, projectConfig);
  if (!watchlist.some((re) => safeTest(re, command))) return;

  for (const tool of tools) {
    if (tool.status !== 'approved') continue;
    const covers = isArray(tool.covers) ? tool.covers : [];
    const hit = covers.some((entry) => {
      const pattern = coverPattern(entry);
      return typeof pattern === 'string' && safeTest(toRegExp(pattern), command);
    });
    if (!hit) continue;
    // A tool approved with the `toolfab run <name>` rule is run that way, in
    // Claude Code, whose SessionStart hook gives `toolfab run` its project
    // and PATH. Anywhere else, or for a tool an older approve granted by
    // path, the path is what runs without a prompt. Only a string `args` is
    // documentation the agent can type; any other JSON would print as
    // `[object Object]` or a comma-joined list.
    const runnable = !isCursor && runsByName(tool) ? `toolfab run ${String(tool.name)}` : displayPath(tool);
    const call = `${runnable}${typeof tool.args === 'string' && tool.args ? ' ' + tool.args : ''}`;
    deny(
      `A purpose-built, pre-approved tool already covers this. Run \`${call}\` (the approved ` +
        `\`${metadataText(tool.name)}\` tool) instead of a one-off command — ${metadataText(tool.purpose || 'see the registry')}. ` +
        `It exists precisely so this narrow operation is allowlisted while the broad ` +
        `command stays gated. ` +
        `If it genuinely does not fit, tell the user why and ask them to run the raw command.`,
      isCursor,
    );
    return;
  }
  // Watched but uncovered → allow through to the normal permission flow.
}

/**
 * True when approve granted the tool `Bash(toolfab run <name>:*)` and the
 * host is Claude Code (its hooks get CLAUDE_PROJECT_DIR; Codex's don't).
 */
function runsByName(tool: { name?: unknown; permissionRule?: unknown }) {
  return (
    !!process.env['CLAUDE_PROJECT_DIR'] &&
    typeof tool.name === 'string' &&
    /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(tool.name) &&
    tool.permissionRule === `Bash(toolfab run ${tool.name}:*)`
  );
}

/** The toolfab CLI as an executable token: `toolfab`, a path ending in it, or its `.mjs` bundle. */
const TOOLFAB_TOKEN = /^(?:\S*\/)?toolfab(?:\.mjs)?$/;

/**
 * The command as the shell would see its words, roughly: a quoted span that
 * contains whitespace is data (a commit message, a PR body) and becomes the
 * placeholder word `_`, while quotes and backslashes inside a word are
 * removed, so `"toolfab" run` and `\toolfab run` read as `toolfab run`.
 * Null when this reading cannot be trusted: quoting that does not close, a
 * word built by expansion (`$'…'`, `${…}`), or a quoted span holding a
 * newline (a `#` comment can hide its opening quote) or a command
 * substitution (which runs before the command it sits in). Callers fail
 * closed then.
 */
function shellWords(command: string): string | null {
  if (/\$'|\$\{/.test(command)) return null;
  let out = '';
  let i = 0;
  while (i < command.length) {
    const c = command[i] ?? '';
    if (c === '\\') {
      // An escaped separator is part of a word, so it must not start a
      // command here. A backslash-newline keeps its newline: joining lines
      // would also join a `#` comment onto the next line, which bash does
      // not, so a continued command fails the single-line check instead.
      const escaped = command[i + 1] ?? '';
      out += /[;&|()<>{}!`$]/.test(escaped) ? '_' : escaped;
      i += 2;
    } else if (c === "'" || c === '"') {
      let span = '';
      let j = i + 1;
      while (j < command.length && command[j] !== c) {
        if (c === '"' && command[j] === '\\') {
          span += command[j + 1] ?? '';
          j += 2;
        } else {
          span += command[j] ?? '';
          j += 1;
        }
      }
      if (j >= command.length) return null;
      if (span.includes('\n') || (c === '"' && (span.includes('$(') || span.includes('`')))) return null;
      // A span with whitespace or shell punctuation is one argument, never
      // structure; only a plain word keeps its text, so `"toolfab"` still reads.
      out += /[\s;&|!`<>()]/.test(span) ? '_' : span;
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/**
 * A package manager's workspace or folder selector given the toolfab
 * package as the manager's first argument: `pnpm --filter toolfab run
 * build` runs the package's script, never the CLI. Each manager is named
 * bare with nothing before it (an assignment could change PATH), and only
 * selectors that take a value are listed (pnpm's `-w` takes none).
 */
const SELECTOR_COMMAND =
  /^([ \t]*(?:pnpm[ \t]+(?:--filter|-F|--dir|-C)|npm[ \t]+(?:--prefix|-w|--workspace)|yarn[ \t]+(?:--cwd|workspace))[ \t]+)(?:[^\s;&|()`]*\/)?toolfab(?=[ \t]+run(?:\s|$))/;

/**
 * The words with the toolfab package name blanked in the selector commands
 * that open the command. Only a leading run of such commands counts:
 * anything earlier in the line (`hash -p`, a PATH change, a function or
 * alias) could make the manager's name run something else, so a selector
 * after it is read as a possible run. A command with `()`, `function` or
 * `alias` anywhere gets no exception.
 */
function blankLeadingSelectors(words: string) {
  if (/\(\s*\)|function|alias/.test(words)) return words;
  const parts = words.split(/(\|\||&&|[\n;&|])/);
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i] ?? '';
    if (!SELECTOR_COMMAND.test(part)) break;
    parts[i] = part.replace(SELECTOR_COMMAND, '$1_');
  }
  return parts.join('');
}

/**
 * The words with each redirection and its target removed, so one between
 * or glued to the CLI and its verb (`toolfab 2>/dev/null run x`,
 * `toolfab run</dev/null x`, `toolfab &>log run x`) can't hide a run. A
 * target stops at a backtick or `$`, so a substitution in it is still read.
 * A here-document or here-string keeps its word: that word is input a
 * shell may run (`bash <<< toolfab\ run\ y`), not a file name.
 */
function withoutRedirections(words: string) {
  return words
    .replace(/<<+-?/g, ' ')
    .replace(/(?<![\d&])(?:\{[A-Za-z_]\w*\}|\d*|&)[<>]+[&|]?[ \t]*[^\s;&|()<>`$]*/g, ' ');
}

/**
 * True when the command runs the toolfab CLI with its `run` verb: the CLI
 * name or a path to it, wherever a word starts, followed by `run`, so a
 * wrapper (`sudo -u me`, `env -C /x`, `find -exec`) can't hide one. The
 * one exception is a package manager's selector naming the toolfab
 * package at the start of the command. When the quoting can't be read, a CLI name followed by a word
 * that is `run`, quoted, or built by expansion counts, so the caller's
 * checks fail closed rather than miss one.
 */
function invokesToolfabRun(command: string) {
  const words = shellWords(command);
  if (words === null) return /toolfab(?:\.mjs)?["']?\s+(?:["'$\\]|\S*run)/.test(command);
  return /(?:^|[\s;&|(`$!])(?:[^\s;&|()`$!]*\/)?toolfab(?:\.mjs)?\s+run(?=\s|$)/.test(
    blankLeadingSelectors(withoutRedirections(words)),
  );
}

/**
 * True when every place the command runs `toolfab run` starts a pipeline
 * segment of a single-line command with no sequencing (`;`, `&&`, `||`),
 * negation, background job, command substitution or process substitution,
 * names the CLI directly or by path (never through `npx`), and gives no
 * `--project`. Each pipeline segment runs in its own process,
 * so nothing earlier in a pipe can change the environment or folder
 * `toolfab run` starts with. Textual, like the rest of this hook;
 * command-steering owns real matching.
 */
function runsToolfabRunAlone(command: string) {
  const words = shellWords(command);
  if (words === null || /[\n\r]/.test(words)) return false;
  const text = words.replace(/(?<!\d)\d*>&\d+-?|>&\d+-?/g, ' ').replace(/&>>?/g, '>');
  if (/[;`&!]|\|\||\$\(|<\(|>\(/.test(text)) return false;
  for (const segment of text.split('|')) {
    if (!invokesToolfabRun(segment)) continue;
    const tokens = withoutRedirections(segment).trim().split(/\s+/);
    // `node <path>/toolfab.mjs` names the CLI by path; `npx toolfab` would
    // look it up from the current folder's node_modules, so it is refused.
    const at = /^(?:\S*\/)?node$/.test(tokens[0] ?? '') ? 1 : 0;
    if (!TOOLFAB_TOKEN.test(tokens[at] ?? '') || tokens[at + 1] !== 'run') return false;
    if (tokens[at + 2] === '--project' || tokens[at + 2]?.startsWith('--project=')) return false;
  }
  return true;
}

/** Resolve os.homedir() defensively: never let a homedir failure crash the fail-open hook. */
function resolveHome() {
  try {
    const h = homedir();
    return typeof h === 'string' && h ? h : null;
  } catch {
    return null;
  }
}

/**
 * True if two paths name the same file on disk. Used to detect the $HOME-
 * rooted-session conflation (issue #36) — see the call site's comment.
 * Prefers realpath so a symlinked $HOME is still caught; if either path
 * doesn't exist yet (realpath throws — e.g. neither registry has been
 * created), falls back to a plain resolved-path string comparison. Never
 * throws: this hook is fail-open.
 */
function sameFile(a: string, b: string) {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return resolve(a) === resolve(b);
  }
}

// Conservative safe character set — mirrors the toolfab CLI's
// normalizePath so a registry's `path` field can't smuggle traversal or
// shell-metacharacter noise into a resolved filesystem path.
const SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;

/**
 * A user-tool registry entry's `path` MUST be `tools/<name>` (relative to
 * `<home>/.claude/toolfab/`), with no traversal/absolute/unsafe segments —
 * anything else is rejected outright and the entry is treated as absent
 * rather than resolved onto an unintended filesystem location.
 */
function isUserToolPath(rawPath: unknown) {
  if (typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes('\\') || trimmed.startsWith('/')) return false;
  if (/^[A-Za-z]:/.test(trimmed)) return false;
  const stripped = trimmed.startsWith('./') ? trimmed.slice(2) : trimmed;
  if (!stripped || stripped.startsWith('/') || !SAFE_PATH_CHARS.test(stripped)) return false;
  const segments = stripped.split('/');
  if (segments.some((seg) => seg === '..' || seg === '.' || seg === '')) return false;
  return segments[0] === 'tools';
}

/**
 * The path to surface in a deny message: absolute for a user tool,
 * project-relative otherwise. A project tool's allowlist rule is written for
 * its path without a leading `./` (approve normalizes it), so a hand-edited
 * `./tools/foo` is shown as `tools/foo`: the form the rule actually matches.
 */
function displayPath(tool: ScopedTool) {
  if (tool._scope === 'user' && tool._root) return join(tool._root, tool.path);
  return projectRulePath(tool.path);
}

/**
 * Drop one leading `./` only when what remains is still a relative path with a
 * directory: a bare `foo` would be looked up on PATH, and `/x` would name a
 * different file, so those keep the form the registry wrote.
 */
function projectRulePath(path: string) {
  if (!path.startsWith('./')) return path;
  const rest = path.slice(2);
  return rest.includes('/') && !rest.startsWith('/') ? rest : path;
}

/**
 * Does `command` actually EXECUTE this tool (not merely mention its path as an
 * argument)? We split the command into simple-command segments and check the
 * executable position of each. This is critical: matching a bare path mention
 * would deny innocent commands like `cat <path>` or `git add <path>` — and,
 * worst, the `shasum -a 256 <path>` step in the re-approval flow, deadlocking
 * the plugin's own lifecycle.
 */
function invokesTool(command: string, tool: ScopedTool) {
  const base = basename(tool.path);
  const names = new Set([tool.path, base]);
  if (typeof tool.name === 'string') names.add(tool.name);
  // A user tool is invoked by its fully-expanded absolute path (the form the
  // approve tool prints and the allowlist rule matches), or the equivalent
  // `~/`/`$HOME/`-prefixed shorthand a human/agent might type instead.
  if (tool._scope === 'user' && tool._root) {
    names.add(join(tool._root, tool.path));
    names.add(`~/.claude/toolfab/${tool.path}`);
    names.add(`$HOME/.claude/toolfab/${tool.path}`);
  }
  return commandSegments(command).some((seg) => {
    const exec = firstExecutable(seg);
    if (!exec) return false;
    const norm = exec.replace(/^\.\//, '');
    return names.has(exec) || names.has(norm) || basename(norm) === base;
  });
}

// Split on shell command separators (pipe, &&, ||, ;, &, newline). Not a full
// shell parser — good enough to isolate each simple command's executable.
function commandSegments(command: string) {
  return command.split(/\|\||&&|[|;&\n]/);
}

// Wrapper commands that exec another command, and the short/long option flags
// each one consumes an argument for. When a wrapper carries options, the real
// executable sits after them — e.g. `sudo -u root <tool>`, `env -i <tool>`,
// `env -u FOO <tool>`, `time -o out <tool>`. Missing this lets a draft or
// hash-drifted tool run via a wrapper unchecked, defeating the pin.
const WRAPPER_ARG_FLAGS: Record<string, Set<string> | undefined> = {
  sudo: new Set(['-u', '-g', '-h', '-p', '-C', '-D', '-r', '-t', '-U', '--user', '--group', '--host', '--prompt', '--chdir', '--role', '--type', '--other-user']),
  env: new Set(['-u', '-C', '-S', '--unset', '--chdir', '--split-string', '--block-signal', '--default-signal', '--ignore-signal']),
  time: new Set(['-o', '-f', '--output', '--format']),
  node: new Set(['-r', '--require', '--import', '--loader', '-e', '--eval', '-p', '--print', '--env-file']),
};
// True only when some segment of the command actually *executes* a committing
// promotion or retirement — either directly (the script path in executable
// position) or via `node <path>` — never when a filename merely appears as a
// data argument (`cat`, `grep`, `rg`, editors reading the file, etc.).
//
// Two guarded shapes:
//   - the `toolfab` CLI (a path ending in `toolfab.mjs`, or the bare
//     `toolfab` bin): committing iff its verb is `approve` or `revoke` AND
//     the segment carries no `--dry-run`/`--help` — every other verb is
//     read-only;
//   - the legacy `toolfab-approve.mjs` script: committing unless the
//     segment carries `--dry-run`/`--verify`/`--help` (its old flag surface).
function invokesCommittingPromotion(command: string) {
  const unquote = (t: string) => t.replace(/^['"]|['"]$/g, '');
  const isLegacyPath = (t: string) => /(^|\/)toolfab-approve\.mjs$/.test(unquote(t));
  const isCliPath = (t: string) => /(^|\/)toolfab(\.mjs)?$/.test(unquote(t));
  for (const segment of commandSegments(command)) {
    const exe = firstExecutable(segment);
    if (!exe) continue;
    const tokens = segment.trim().split(/\s+/).filter(Boolean).map(unquote);
    // Resolve the script token: the executable itself, or — when the
    // executable is node — its first non-flag argument.
    let scriptIdx = tokens.indexOf(unquote(exe));
    if (/^node(js)?$/.test(unquote(exe))) {
      let found = -1;
      for (let i = scriptIdx + 1; i < tokens.length; i++) {
        if (tokens[i]?.startsWith('-')) continue;
        found = i;
        break;
      }
      if (found === -1) continue;
      scriptIdx = found;
    }
    const script = tokens[scriptIdx];
    if (script === undefined) continue;
    if (isLegacyPath(script)) {
      if (!/--dry-run\b|--verify\b|--help\b|(^|\s)-h(\s|$)/.test(segment)) return true;
      continue;
    }
    if (isCliPath(script)) {
      // The CLI's verb is its first non-flag argument after the script.
      let verb = null;
      for (let i = scriptIdx + 1; i < tokens.length; i++) {
        if (tokens[i]?.startsWith('-')) continue;
        verb = tokens[i];
        break;
      }
      if ((verb === 'approve' || verb === 'revoke') && !/--dry-run\b|--help\b|(^|\s)-h(\s|$)/.test(segment)) return true;
    }
  }
  return false;
}

/** Inherited wrapper recognition is preserved extraction debt; command-steering owns future invocation matching. */
const WRAPPERS = new Set(['bash', 'sh', 'env', 'command', 'exec', 'sudo', 'nohup', 'time', 'source', '.', 'node']);

// The executable token of a simple command: skip leading VAR=val assignments,
// then any wrapper words together with their option flags (and the operands of
// arg-taking flags) and env assignments, until the first real command token.
function firstExecutable(segment: string) {
  const tokens = segment.trim().split(/\s+/).filter(Boolean);
  const isAssignment = (t: string) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(t);
  let i = 0;
  while (i < tokens.length && isAssignment(tokens[i] ?? '')) i++;
  while (i < tokens.length && WRAPPERS.has(tokens[i] ?? '')) {
    const argFlags = WRAPPER_ARG_FLAGS[tokens[i] ?? ''];
    i++;
    // Consume this wrapper's options / assignments before its target command.
    while (i < tokens.length) {
      const t = tokens[i];
      if (t === undefined) break;
      if (isAssignment(t)) {
        i++;
      } else if (t.startsWith('-')) {
        i++;
        // A flag that takes a separate-token value consumes the next token too
        // (e.g. `-u root`). `--` (end-of-options) takes none.
        if (t !== '--' && argFlags && argFlags.has(t) && i < tokens.length) i++;
      } else {
        break;
      }
    }
  }
  return tokens[i] || null;
}

/** Returns a denial reason if the tool is unapproved or its hash drifted; else null. */
function hashDenial(tool: ScopedTool) {
  const shown = displayPath(tool);
  // Name the tool the way approve's rule does: a personal tool as tools/<name>
  // (the hook only reads `tools/...` or `./tools/...`), a project tool as its
  // redirect text shows it.
  const approveCmd =
    tool._scope === 'user'
      ? `/toolfab:approve ${tool.path.trim().replace(/^\.\//, '')} --user`
      : `/toolfab:approve ${projectRulePath(tool.path)}`;
  if (tool.status !== 'approved') {
    return (
      `\`${metadataText(tool.name)}\` is registered but not yet approved. Have the user proofread it, ` +
      `then run \`${approveCmd}\` before using it.`
    );
  }
  const abs = isAbsolute(tool.path) ? tool.path : join(tool._root, tool.path);
  let contents;
  try {
    contents = readFileSync(abs);
  } catch {
    return (
      `\`${metadataText(tool.name)}\` is approved in the registry but its file (${shown}) could not be ` +
      `read. Restore it or re-run \`${approveCmd}\`.`
    );
  }
  const sha = createHash('sha256').update(contents).digest('hex');
  if (sha !== tool.approvedSha256) {
    return (
      `\`${metadataText(tool.name)}\` (${shown}) has changed since it was approved (sha256 mismatch), so ` +
      `its prior approval no longer applies. Have the user re-review the new contents and run ` +
      `\`${approveCmd}\` to re-pin it.`
    );
  }
  return null;
}

/**
 * Effective watchlist = shipped defaults, then the user-scope config, then the
 * project-scope config, applied broad→specific: at each layer, `add` unions
 * in new patterns and `remove` subtracts a pattern present so far (a default,
 * or an `add` from a broader layer already applied) — so a project `remove`
 * can drop a pattern the user config just added, and a user `remove` can drop
 * a shipped default for every project.
 */
function effectiveWatchlist(userConfig: JsonRecord | null, projectConfig: JsonRecord | null) {
  const defaults = readJson(DEFAULT_WATCHLIST_PATH);
  const defaultPatterns = isArray(defaults?.['watchlist'])
    ? defaults['watchlist'].map((e) => isRecord(e) ? e['pattern'] : undefined).filter((p) => typeof p === 'string')
    : [];
  let patterns = defaultPatterns;
  for (const config of [userConfig, projectConfig]) {
    patterns = applyWatchlistLayer(patterns, config);
  }
  // Multiline so a `^`-anchored pattern still matches a watched command that
  // appears on a later line of a multi-line command string.
  return patterns.map((p) => toRegExp(p, 'm')).filter((value): value is RegExp => value !== null);
}

/**
 * Apply one config layer's `remove` (verbatim match against patterns so far)
 * then union in its `add`: non-string entries are dropped and duplicates of a
 * pattern already present are not re-added, preserving insertion order.
 */
function applyWatchlistLayer(patterns: string[], config: JsonRecord | null) {
  const watchlist = config?.['watchlist'];
  const remove = new Set(isRecord(watchlist) && isArray(watchlist['remove']) ? watchlist['remove'] : []);
  const add = isRecord(watchlist) && isArray(watchlist['add']) ? watchlist['add'].filter((p): p is string => typeof p === 'string') : [];
  return [...new Set([...patterns.filter((p) => !remove.has(p)), ...add])];
}

/** Resolve the inherited host/project root precedence; an empty host override falls back to the current directory. */
function projectRoot(input: HookInput) {
  return (
    process.env['CLAUDE_PROJECT_DIR'] ||
    process.env['CURSOR_PROJECT_DIR'] ||
    (typeof input.cwd === 'string' ? input.cwd : '') ||
    process.cwd()
  );
}

/** Missing or malformed optional hook data contributes no rules, preserving the inherited fail-open behavior. */
function readJson(path: string | null) {
  try {
    return parseRecord(readFileSync(path ?? '', 'utf8'));
  } catch {
    return null;
  }
}

// Normalize a `covers` entry to its matcher pattern, per
// docs/toolfab/registration-emission.md §"The registration record" ("`covers`
// migrates from bare strings to `{pattern, matcherVersion}` objects"): a bare
// string `S` is read as `{pattern: S, matcherVersion: "1.0.0"}` (the
// extraction baseline); an object entry is used as-is, matched on `.pattern`.
// The reader never consumes `matcherVersion` itself (stamping/enforcing it is
// #74-gated, out of scope here) — only `.pattern` feeds the match below.
// Anything else (a malformed entry) yields no usable pattern, which the
// caller treats as "doesn't match" — fail-closed toward the normal
// permission flow, never toward a silent match.
function coverPattern(entry: unknown) {
  if (typeof entry === 'string') return entry;
  if (isRecord(entry) && typeof entry['pattern'] === 'string') return entry['pattern'];
  return null;
}

/** Malformed user patterns contribute no match rather than breaking the caller's hook or report. */
function toRegExp(pattern: string, flags?: string) {
  try {
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}

/** A missing or unusable inherited matcher never produces a positive match. */
function safeTest(re: RegExp | null, s: string) {
  if (!re) return false;
  try {
    return re.test(s);
  } catch {
    return false;
  }
}

// Emit the deny in the shape the calling host understands. Claude/Codex read
// `hookSpecificOutput.permissionDecision`; Cursor reads a flat `permission`
// with user_message/agent_message. We emit only the host's shape (not both) so
// a host that rejects unknown fields can't fail the hook into a silent allow.
function deny(reason: string, isCursor: boolean) {
  const payload = isCursor
    ? { permission: 'deny', user_message: reason, agent_message: reason }
    : {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      };
  process.stdout.write(JSON.stringify(payload));
}

main();
