/**
 * toolfab-check: PreToolUse "brain" for the toolfab plugin.
 *
 * The shell launcher passes through the original payload. This hook owns
 * registry lookup as well as the invocation decision:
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
 *      defaults with user and project overrides) and an approved tool's `covers` pattern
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
import { isLegacyUserRegistryPath, isUserToolPath, legacyUserStateDir, resolveHome, sameFile, userStateDir, userStateSpellings } from './user-state-dir.ts';
import { _formatPathArgument, _needsInvocationPathQuoting, _unsupportedInvocationPathNote } from '../../../packages/toolfab/src/lib/invocation-path.ts';
import { _registeredToolName } from '../../../packages/toolfab/src/lib/run-rule.ts';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, isAbsolute, basename, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const isCursor = input.tool_name === 'Shell';
  // The installed shim speaks the Claude wire format to this hook, while
  // the calling host still uses direct-path tool instructions.
  const cursorHost = isCursor || !!(process.env['CURSOR_PROJECT_DIR'] || process.env['CURSOR_PLUGIN_ROOT']);
  // Claude Code's session setup puts the CLI on PATH and binds it to the project.
  const hostUsesRunRule = !cursorHost && !!process.env['CLAUDE_PROJECT_DIR'];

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
      'Run `toolfab run <name> [args]` as a command on its own, without `npx` or another package runner; piping its output or redirecting it is fine. ' +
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
        'command and ask the user to run it themselves. See `/toolfab:approve`. If this command only ' +
        'mentions toolfab in text, write that text to a file with your file tool and pass the file.',
      isCursor,
    );
    return;
  }

  const root = projectRoot(input);

  const home = resolveHome();
  const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : root;
  if (home && invokesLegacyUserTool(command, cwd, home)) {
    deny('This legacy user tool path is unregistered. Re-draft and approve the tool with --user before running it.', isCursor);
    return;
  }
  const userToolsDir = home ? userStateDir(home, process.env, process.platform) : null;
  const userRegistryPath = userToolsDir ? join(userToolsDir, 'registry.json') : null;
  const projectStateDir = join(root, '.claude', 'toolfab');
  const projectRegistryPath = join(projectStateDir, 'registry.json');
  const homeProject = home !== null && sameFile(root, home);

  // An override or symlink can make the scopes share a registry. Interpret it
  // once as user scope so its stored paths resolve against the state directory.
  const projectIsUserRegistry = userRegistryPath !== null && sameFile(projectRegistryPath, userRegistryPath);

  const registry = projectIsUserRegistry ? null : readJson(projectRegistryPath);
  const projectTools = (isArray(registry?.['tools']) ? registry['tools'] : [])
    .filter(isTool)
    .filter((tool) => !homeProject || !isLegacyUserRegistryPath(tool.path));
  const projectNames = new Set(projectTools.filter((t) => typeof t.path === 'string').map((t) => t.name));

  const userRegistry = userToolsDir ? readJson(userRegistryPath) : null;
  const rawUserTools = (isArray(userRegistry?.['tools']) ? userRegistry['tools'] : []).filter(isTool);
  // Project shadows user on name collision: a user tool whose `name` matches
  // a project tool is ignored entirely while the project defines it.
  const userTools = rawUserTools
    .filter((t) => typeof t.path === 'string' && isUserToolPath(t.path))
    .filter((t) => !projectNames.has(t.name))
    .map((t) => ({ ...t, path: t.path.trim().replace(/^\.\//, ''), _scope: 'user', _root: userToolsDir ?? root }));

  const tools = [...projectTools.map((t) => ({ ...t, _scope: 'project', _root: root })), ...userTools];
  if (tools.length === 0) return;

  // Step 1 — hash-pin. If the command invokes a registered tool, that fully
  // governs the decision (allow or deny); never fall through to redirect.
  // Project tools are listed first, so a basename collision resolves in the
  // project's favor (project precedence).
  const executables = commandSegments(command).map(firstExecutable);
  const invoked = tools.find((tool) =>
    typeof tool.path === 'string' && executables.some((path) => path !== null && matchesTool(path, tool, cwd, home))
  );
  if (invoked) {
    // A run-rule approval delegates interpreter selection and pin checks to
    // the CLI where session setup provides it. Path-based hosts check the pin here.
    if (hostUsesRunRule && hasRunRule(invoked)) {
      const name = _registeredToolName(invoked);
      deny(
        `\`${metadataText(name)}\` is an approved toolfab tool. Run it as \`toolfab run ${String(name)}` +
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
  const projectConfigPath = join(projectStateDir, 'config.json');
  const userConfigPath = userToolsDir ? join(userToolsDir, 'config.json') : null;
  // Resolve config aliases independently of registry aliases. A shared
  // config contributes a single watchlist layer.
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
    // User tools can fall back to a known CLI name where the host provides it.
    // A covering approval still governs the raw command if its path is withheld.
    const path = displayPath(tool);
    const name = _registeredToolName(tool);
    const userScope = tool._scope === 'user';
    const needsQuoting = _needsInvocationPathQuoting(path);
    const byName = hostUsesRunRule && (hasRunRule(tool) || (userScope && needsQuoting && validToolName(name)));
    if (!byName && needsQuoting) {
      deny(
        `The approved tool \`${metadataText(name)}\` covers this command — ${metadataText(tool.purpose || 'see the registry')}. ` +
          _unsupportedInvocationPathNote(userScope),
        isCursor,
      );
      return;
    }
    const runnable = byName ? `toolfab run ${String(name)}` : path;
    const call = `${runnable}${typeof tool.args === 'string' && tool.args ? ' ' + tool.args : ''}`;
    deny(
      `A purpose-built, pre-approved tool already covers this. Run \`${call}\` (the approved ` +
        `\`${metadataText(name)}\` tool) instead of a one-off command — ${metadataText(tool.purpose || 'see the registry')}. ` +
        `It exists precisely so this narrow operation is allowlisted while the broad ` +
        `command stays gated. ` +
        `If it genuinely does not fit, tell the user why and ask them to run the raw command.`,
      isCursor,
    );
    return;
  }
  // Watched but uncovered → allow through to the normal permission flow.
}

/** A registry name can be printed as an argument to the CLI only in its supported syntax. */
function validToolName(name: unknown): name is string {
  return typeof name === 'string' && /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(name);
}

/** The run rule delegates interpreter selection and pin verification to the CLI. */
function hasRunRule(tool: Tool) {
  const name = _registeredToolName(tool);
  return validToolName(name) && tool.permissionRule === `Bash(toolfab run ${name}:*)`;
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

/** Refuse explicit retired invocations without consulting the retired registry. */
function invokesLegacyUserTool(command: string, cwd: string, home: string): boolean {
  const state = legacyUserStateDir(home);
  const directory = join(state, 'tools');
  const spellings = userStateSpellings(state, home, 'tools');
  return commandSegments(command).some((segment) => {
    const word = firstExecutable(segment);
    if (!word) return false;
    if (spellings.some((path) => word.startsWith(path + '/') || word.startsWith(path + sep))) return true;
    // A bare command uses PATH. The current directory only binds explicit paths.
    if (!word.includes('/') && !word.includes(sep)) return false;
    return resolve(cwd, word).startsWith(directory + sep);
  });
}

/** Compare executable positions supplied by the inherited matcher with the tool's scoped paths. */
function matchesTool(exec: string, tool: ScopedTool, cwd: string, home: string | null) {
  const base = basename(tool.path);
  if (exec === base || exec === tool.name) return true;
  if (tool._scope === 'project') return tool.path === exec || tool.path === exec.replace(/^\.\//, '') || basename(exec) === base;
  const userFile = join(tool._root, tool.path);
  if (home && userStateSpellings(tool._root, home, tool.path).includes(exec)) return true;
  if (!exec.includes('/') && !exec.includes(sep)) return false;
  // A basename alone cannot distinguish an unrelated file with the same name.
  const expanded = home ? exec.replace(/^(?:~|\$HOME)\//, () => `${home}/`) : exec;
  return sameFile(resolve(cwd, expanded), userFile);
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
//   - the `toolfab` CLI (a path ending in `toolfab.mjs`, the bare `toolfab`
//     bin, or a package runner such as `npx toolfab`): committing iff its
//     verb is `approve` or `revoke` AND the segment carries no
//     `--dry-run`/`--help` — every other verb is read-only;
//   - the legacy `toolfab-approve.mjs` script: committing unless the
//     segment carries `--dry-run`/`--verify`/`--help` (its old flag surface).
function invokesCommittingPromotion(command: string) {
  const unquote = (t: string) => t.replace(/^['"]|['"]$/g, '');
  const isLegacyPath = (t: string) => /(^|\/)toolfab-approve\.mjs$/.test(unquote(t));
  const isCliPath = (t: string) => /(^|\/)toolfab(\.mjs)?$/.test(unquote(t));
  // A backslash-newline continues the same command; it does not separate two.
  for (const segment of commandSegments(command.replace(/\\\r?\n/g, ' '))) {
    const exe = firstExecutable(segment);
    if (!exe) continue;
    const tokens = segment.trim().split(/\s+/).filter(Boolean).map(unquote);
    const commits = !/--dry-run\b|--help\b|(^|\s)-h(\s|$)/.test(segment);
    if (commits && packageRunnerVerbs(tokens, tokens.indexOf(unquote(exe))).some(isCommittingVerb)) return true;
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
      if (commits && isCommittingVerb(verb)) return true;
    }
  }
  return false;
}

/** The verbs that change what may run; only a human runs them. */
function isCommittingVerb(verb: string | null | undefined): boolean {
  return verb === 'approve' || verb === 'revoke';
}

/** Commands that start a package's CLI by name, directly or after one of the subcommands below. */
const PACKAGE_RUNNERS = new Set(['npx', 'pnpx', 'bunx', 'npm', 'pnpm', 'yarn', 'bun']);
const RUNNER_SUBCOMMANDS = new Set(['exec', 'dlx', 'x', 'run']);
/** Runner options that never take a value, so the word after one is what the runner starts. */
const RUNNER_SWITCHES = new Set(['--', '-y', '--yes', '--no', '--no-install', '-q', '--quiet', '-s', '--silent', '-r', '--recursive', '--bun']);

/**
 * The toolfab verbs a package runner could start: the first argument after
 * each `toolfab` (or `toolfab@<version>`) the runner may be launching. The
 * search ends at the first word that is neither a runner option, an option's
 * possible value, nor a launching subcommand, so toolfab named as another
 * command's argument (`npm install toolfab`) is not an invocation. An option
 * not known to be a switch may take a value, so `npx -p toolfab toolfab
 * approve` considers both words. `yarn workspace <name>` launches like yarn.
 */
function packageRunnerVerbs(tokens: string[], runnerIndex: number): string[] {
  if (!PACKAGE_RUNNERS.has(basename(tokens[runnerIndex] ?? ''))) return [];
  const verbs: string[] = [];
  for (let i = runnerIndex + 1; i < tokens.length; i++) {
    const token = tokens[i] ?? '';
    if (/^toolfab(?:@\S*)?$/.test(token)) {
      const verb = tokens.slice(i + 1).find((next) => !next.startsWith('-'));
      if (verb !== undefined) verbs.push(verb);
      continue;
    }
    if (token === 'workspace' && i === runnerIndex + 1) {
      i++;
      continue;
    }
    const previous = tokens[i - 1] ?? '';
    const optionValue = i > runnerIndex + 1 && previous.startsWith('-') && !RUNNER_SWITCHES.has(previous);
    if (!token.startsWith('-') && !RUNNER_SUBCOMMANDS.has(token) && !optionValue) break;
  }
  return verbs;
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
  // Re-approval takes the normalized registry path and its original scope.
  const approveCmd =
    tool._scope === 'user'
      ? `/toolfab:approve ${_formatPathArgument(tool.path.trim().replace(/^\.\//, ''))} --user`
      : `/toolfab:approve ${_formatPathArgument(projectRulePath(tool.path))}`;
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
