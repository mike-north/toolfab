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
 *   2. Redirect — if a shell invocation matches an approved tool's
 *      replacement prefix, deny and name the tool to use instead.
 *
 * Fail-open: any infrastructure error (bad stdin, unreadable files) exits 0
 * so a hook bug can never brick the user's shell. The permission system, not
 * this hook, is the security boundary; this is a guidance/redirect layer.
 *
 * Escape hatch: CLAUDE_TOOLFAB_HOOK=off disables the hook entirely.
 *
 * @see https://code.claude.com/docs/en/hooks.md
 */
import { isArray, isTool, metadataText, parseInput, parseRecord } from './input.ts';
import type { HookInput, Tool } from './input.ts';
import { legacyUserStateDir, resolveHome, sameFile, userStateDir, userStateSpellings } from './user-state-dir.ts';
import { _executableRealpath, _formatLifecyclePathArgument, _needsInvocationPathQuoting, _unsupportedInvocationPathNote } from '../../../packages/toolfab/src/lib/invocation-path.ts';
import { _LEGACY_WRAPPER_NAMES, _LEGACY_WRAPPER_OPTIONS } from '../../../packages/toolfab/src/lib/legacy-wrapper-options.ts';
import { _findToolEntry, _readRegistry } from '../../../packages/toolfab/src/lib/registry.ts';
import { _invokesApprovedTool, _matchReplacement, _readReplaces, _replacementArgv } from '../../../packages/toolfab/src/lib/replaces.ts';
import { _registeredToolName, _runRuleFor, _TOOL_NAME } from '../../../packages/toolfab/src/lib/run-rule.ts';
import { _hookRegistryPath, _normalizePath, _normalizeUserRegistryPath } from '../../../packages/toolfab/src/lib/scope.ts';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, isAbsolute, basename, resolve, sep } from 'node:path';

/** The resolved identity and location belong to this hook invocation. */
interface ScopedTool extends Tool { identity: unknown; _scope: string; _root: string }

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
  const codexHost = typeof input.turn_id === 'string';
  const hostUsesRunRule = !cursorHost && !codexHost && !!process.env['CLAUDE_PROJECT_DIR'];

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
    .filter((tool) => _hookRegistryPath(tool.path, 'project', homeProject) !== null)
    .map((tool) => ({ ...tool, identity: _registeredToolName(tool) }));
  const projectNames = new Set(projectTools.map((t) => t.identity));

  const userRegistry = userToolsDir ? readJson(userRegistryPath) : null;
  const rawUserTools = (isArray(userRegistry?.['tools']) ? userRegistry['tools'] : []).filter(isTool);
  // Project entries shadow personal ones by the same name the CLI resolves.
  const userTools = rawUserTools
    .flatMap((t) => {
      const path = _hookRegistryPath(t.path, 'user');
      const identity = _registeredToolName(t);
      return path === null || projectNames.has(identity) ? [] : [{ ...t, path, identity, _scope: 'user', _root: userToolsDir ?? root }];
    });

  const tools = [...projectTools.map((t) => ({ ...t, _scope: 'project', _root: root })), ...userTools];
  if (tools.length === 0) return;

  // Step 1 — hash-pin. A registered invocation must pass the integrity
  // guard, even when it is part of a larger shell command.
  // Project tools are listed first, so a basename collision resolves in the
  // project's favor (project precedence).
  const executables = commandSegments(command).flatMap((segment) => {
    const spelling = firstExecutable(segment);
    if (!spelling) return [];
    const pathHit = spelling.includes('/') ? null : _executableRealpath(spelling, cwd);
    return [{ spelling, pathHit }];
  });
  const invoked = tools.find((tool) =>
    typeof tool.path === 'string' && executables.some(({ spelling, pathHit }) => matchesTool(spelling, tool, cwd, home, pathHit))
  );
  const directDenial = (tool: ScopedTool) => {
    // A run-rule approval delegates interpreter selection and pin checks to
    // the CLI where session setup provides it. Path-based hosts check the pin here.
    if (hostUsesRunRule && hasRunRule(tool)) {
      return `\`${metadataText(tool.identity)}\` is an approved toolfab tool. Run it as \`toolfab run ${String(tool.identity)}` +
        `${typeof tool.args === 'string' && tool.args ? ' ' + tool.args : ''}\`, on its own, ` +
        'not by its file path or through bash, sh, source, . or node. toolfab run checks the file before running it.';
    }
    return hashDenial(tool, tool._scope === 'user' ? userRegistryPath : projectRegistryPath);
  };
  const denial = invoked ? directDenial(invoked) : null;
  if (denial) {
    deny(denial, isCursor);
    return;
  }

  // Parse once, and only when an approved entry declares a usable prefix.
  // Separate commands in a compound line still need their own redirect.
  const approved = tools.filter((tool) => tool.status === 'approved');
  const targets = approved.map((tool) => ({ path: tool.path, root: tool._root, identity: tool.identity, tool }));
  const inspected = new Set<ScopedTool>(invoked ? [invoked] : []);
  const integrityDenials: string[] = [];
  let invocations: ReturnType<typeof _replacementArgv> | undefined;
  for (const tool of approved) {
    const prefixes = _readReplaces(tool.replaces);
    if (prefixes === null) continue;
    try {
      invocations ??= _replacementArgv(command, cwd, (argv) => _invokesApprovedTool(argv, targets, cwd, ({ tool: direct }) => {
        // A resolved alias or quoted filename can identify the approved file
        // even when the inherited pre-parser scan did not recognize it.
        if (inspected.has(direct)) return;
        inspected.add(direct);
        const blocked = directDenial(direct);
        if (blocked) integrityDenials.push(blocked);
      }));
    } catch {
      // Without parser facts the hook has no redirect decision. A nonzero
      // exit would make Cursor's shim deny the call on the hook's behalf.
      // sh-ast can also reject its Go startup promise after reporting a
      // synchronous ABI error. This one-shot hook has no remaining work.
      process.once('unhandledRejection', () => {
        // A failed parser startup has already ended this invocation check.
      });
      return;
    }
    const blocked = integrityDenials[0];
    if (blocked) {
      deny(blocked, isCursor);
      return;
    }
    if (!_matchReplacement(prefixes, invocations)) continue;
    // User tools can fall back to a known CLI name where the host provides it.
    // A covering approval still governs the raw command if its path is withheld.
    const path = displayPath(tool);
    const userScope = tool._scope === 'user';
    const needsQuoting = _needsInvocationPathQuoting(path);
    const byName = hostUsesRunRule && (hasRunRule(tool) || (userScope && needsQuoting && validToolName(tool.identity)));
    if (!byName && needsQuoting) {
      deny(
        `The approved tool \`${metadataText(tool.identity)}\` replaces this command — ${metadataText(tool.purpose || 'see the registry')}. ` +
          _unsupportedInvocationPathNote(userScope),
        isCursor,
      );
      return;
    }
    const runnable = byName ? `toolfab run ${String(tool.identity)}` : path;
    const call = `${runnable}${typeof tool.args === 'string' && tool.args ? ' ' + tool.args : ''}`;
    deny(
      `A purpose-built, pre-approved tool replaces this command. Run \`${call}\` (the approved ` +
        `\`${metadataText(tool.identity)}\` tool) instead of a one-off command — ${metadataText(tool.purpose || 'see the registry')}. ` +
        `It exists precisely so this narrow operation is allowlisted while the broad ` +
        `command stays gated. ` +
        `If it genuinely does not fit, tell the user why and ask them to run the raw command.`,
      isCursor,
    );
    return;
  }
}

/** A registry name can be printed as an argument to the CLI only in its supported syntax. */
function validToolName(name: unknown): name is string {
  return typeof name === 'string' && _TOOL_NAME.test(name);
}

/** The run rule delegates interpreter selection and pin verification to the CLI. */
function hasRunRule(tool: ScopedTool) {
  return validToolName(tool.identity) && tool.permissionRule === _runRuleFor(tool.identity);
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
function matchesTool(exec: string, tool: ScopedTool, cwd: string, home: string | null, pathHit: string | null) {
  // A verified PATH result takes precedence over the legacy name fallback.
  // Aliases still have to pass the registered file's integrity decision.
  if (pathHit !== null) return pathHit === _executableRealpath(resolve(tool._root, tool.path), cwd);
  const base = basename(tool.path);
  if (exec === base || exec === tool.identity) return true;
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
const WRAPPER_ARG_FLAGS: Readonly<Record<string, readonly string[] | undefined>> = _LEGACY_WRAPPER_OPTIONS;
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
const WRAPPERS = new Set<string>(_LEGACY_WRAPPER_NAMES);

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
        if (t !== '--' && argFlags?.includes(t) && i < tokens.length) i++;
      } else {
        break;
      }
    }
  }
  return tokens[i] || null;
}

/** Only print an approval command if the CLI path lookup can select this entry. */
function approvalCommand(tool: ScopedTool, registryPath: string | null): string | null {
  const user = tool._scope === 'user';
  const path = user ? _normalizeUserRegistryPath(tool.path) : _normalizePath(tool.path);
  const registry = registryPath === null ? null : _readRegistry(registryPath);
  if (path === null || registry === null) return null;
  const target = _findToolEntry(registry.tools, path);
  const entry = registry.tools[target.index];
  if (!entry || (!user && entry.path !== tool.path)) return null;
  return `/toolfab:approve ${_formatLifecyclePathArgument(path)}${user ? ' --user' : ''}`;
}

/** Returns a denial reason if the tool is unapproved or its hash drifted; else null. */
function hashDenial(tool: ScopedTool, registryPath: string | null) {
  const shown = displayPath(tool);
  const review = (instruction: (command: string) => string) => {
    const approve = approvalCommand(tool, registryPath);
    return approve === null
      ? 'Repair the registry so the live path identifies exactly one entry before approving.'
      : instruction(approve);
  };
  if (tool.status !== 'approved') {
    return (
      `\`${metadataText(tool.identity)}\` is registered but not yet approved. ` +
      review((approve) => `Have the user proofread it, then run \`${approve}\` before using it.`)
    );
  }
  const abs = isAbsolute(tool.path) ? tool.path : join(tool._root, tool.path);
  let contents;
  try {
    contents = readFileSync(abs);
  } catch {
    return (
      `\`${metadataText(tool.identity)}\` is approved in the registry but its file (${shown}) could not be ` +
      `read. ` + review((approve) => `Restore it or re-run \`${approve}\`.`)
    );
  }
  const sha = createHash('sha256').update(contents).digest('hex');
  if (sha !== tool.approvedSha256) {
    return (
      `\`${metadataText(tool.identity)}\` (${shown}) has changed since it was approved (sha256 mismatch), so ` +
      `its prior approval no longer applies. ` +
      review((approve) => `Have the user re-review the new contents and run \`${approve}\` to re-pin it.`)
    );
  }
  return null;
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
