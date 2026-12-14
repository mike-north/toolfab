import { _errorMessage } from './lib/validation.js';
/**
 * toolfab — the deterministic backbone for repeatable toolfab operations
 * (docs/toolfab/cli-surface.md). Verbs: approve (the one trust boundary),
 * revoke (its symmetric demotion/retirement counterpart), verify, lint (the
 * proposal gate), list, analyze, plus two authoring aids: draft (scaffolds a
 * staged draft and its registry entry, granting nothing) and check (explains
 * the hook's redirect decision for a command). Writing the script itself
 * stays agent file-editing; only approval is privileged.
 *
 * This file is bundled (esbuild) into the committed, dependency-free
 * executable at plugins/toolfab/scripts/toolfab.mjs so marketplace
 * installs need no build step, and into this package's dist/toolfab.mjs bin.
 * Source of truth: packages/toolfab/src/.
 */
import { _runApprove } from "./commands/approve.js";
import { _runApproveSetup } from "./commands/approve-setup.js";
import { _runRevoke } from "./commands/revoke.js";
import { _runVerify } from "./commands/verify.js";
import { _runList, _runShow } from "./commands/list.js";
import { _runAnalyze } from "./commands/analyze.js";
import { _runLint } from "./commands/lint.js";
import { _runDraft, type _DraftOptions } from "./commands/draft.js";
import { _runCheck } from "./commands/check.js";
import { _runTool } from "./commands/run.js";
import { resolve } from "node:path";
import { _projectRoot, _resolveHome, _resolveScope, _settingsPathFor, _userSettingsPath } from "./lib/scope.js";
import { _hasSettingsBackups, _recoverSettingsBackups } from "./lib/settings-recovery.js";
import { _withSettingsLock } from "./lib/settings-lock.js";
import { _nodeVersionWarning } from "./lib/node-version.js";

/** Injected at build time from the plugin manifest (never hand-typed — see
 * packages/toolfab/scripts/build.ts and ~/.claude/rules/no-hardcoded-versions.md). */
declare const __TOOLFAB_VERSION__: string;

/** CLI identity is supplied by the package build; the source-only fallback is never a release version authority. */
const VERSION: string = typeof __TOOLFAB_VERSION__ === "string" ? __TOOLFAB_VERSION__ : "0.0.0";

/** Top-level CLI discovery describes the inherited executable surface without exposing internal modules as a library. */
const HELP = `toolfab ${VERSION} — purpose-built-tool lifecycle for the toolfab plugin

Usage:
  toolfab run <name> [args...]                  Run an approved tool: the only way tools run
  toolfab approve <path> [--user] [--dry-run]   Promote a staged draft to live (see below)
  toolfab revoke <path> [--user] [--dry-run]    Retire a live tool — the symmetric inverse of approve
  toolfab verify [<path>] [--user]              Integrity check of live pins
  toolfab draft <name> [--user] [options]       Scaffold a staged draft + its registry entry
  toolfab check "<command>"                     Would the hook redirect this command? Which tool?
  toolfab lint <file>                           Proposal gate: lint a staged draft
  toolfab show <name> [--json]                  Details for one tool
  toolfab list [--json]                         Registry and file inventory, both scopes
  toolfab analyze                               Mine .claude/toolfab/history.jsonl (markdown)
  toolfab --help | --version

approve is the one trust boundary and its commit run is a HUMAN act: run it
in your own terminal after reading the --dry-run review surface. revoke's
commit run is the same human act, in reverse. Agents may run run, draft,
check, lint, verify, list, analyze and the --dry-run forms; none of those
grant anything.

User state (<user-state-dir>) uses $XDG_CONFIG_HOME/toolfab when
XDG_CONFIG_HOME is absolute. On Windows, %APPDATA%\\toolfab is the second
choice, and overrides must use an absolute drive path or a UNC share.
The fallback is ~/.config/toolfab.
Grants are tracked per registry location, so revoke a tool before changing its location.

Run \`toolfab <verb> --help\` for verb details.
`;

/** Human-facing promotion guidance includes the read-only preview and inherited admission ceremony. */
const APPROVE_HELP = `toolfab approve — the staged/live promotion handshake (write side)

You are the human in this handshake. An agent authored a draft under the
staging namespace; nothing about it is executable or granted until YOU
promote it here, in your own terminal. Agents are denied the commit run by
the toolfab PreToolUse hook — only --dry-run passes for them.

Usage:
  toolfab approve <path>                Promote: place the staged draft as live, pin + grant
  toolfab approve <path> --dry-run      Preview the promotion — read the review surface; no writes
  toolfab approve <name-or-path> --user [--dry-run]
                                          Same, for a user-scope (global) tool
  toolfab approve --name <approved-name> [--user] [--dry-run]
                                          Select an approved entry by its fixed name
  toolfab approve --setup               One-time: scaffold the attest-it admission gate
                                          (project scope only — see below)

Admission gate (project scope, docs/toolfab/attest-it-admission.md):
Promotion checks the gate, suite and signer pin. Admission is selected only
when the config has the recognized gate and suite and the signer-pin file exists.
If any is not detected, promotion skips admission, even after --setup. When
selected, promotion requires a valid attest-it seal and a usable signer pin;
run \`attest-it run --suite toolfab-admission\` in your terminal to seal it.
User scope does not have this gate.

What to do:
  1. Run with --dry-run and READ the review surface — for a revision it is a
     diff against current live; for a new tool it is the full script text.
     Apply rereads the staged file; its bytes are not bound to the preview.
     Pending settings recovery is reported but not performed in a dry run;
     the preview may not reflect the saved settings.
  2. If you approve of the script AND of granting the printed Bash(...) rule,
     re-run without --dry-run.

What the commit run does (deterministic, idempotent):
  - places the staged bytes at the live path (atomic write + rename)
  - sets the live file to mode 0555 (+ BSD immutable flag where available)
  - recomputes sha256 from the placed bytes and ensures the execution grant
  - publishes the pin, name and optional replacement prefixes in the registry
  - clears the entry's "staged" field and removes the staging file

<path> is a project-relative path naming a registry entry in
.claude/toolfab/registry.json. With --user, pass a bare tool name or
"use-only-toolfab-to-run/<name>", relative to the user state directory.
If a bare argument selects different entries by name and path, use --name
or prefix the path with ./ to select one.

Fail-closed: any validation failure before placement writes nothing. If
interrupted mid-apply, live is refused-closed (its pin won't match) until you
re-run; re-running converges. Every future edit to a promoted tool goes back
through staging — live never accepts a direct edit.
`;

/** Retirement guidance explains the inherited local grant and artifact removal contract. */
const REVOKE_HELP = `toolfab revoke — retire a live tool (the symmetric inverse of approve)

You are the human in this handshake, same as approve. Agents are denied the
commit run by the toolfab PreToolUse hook — only --dry-run passes for them.

Usage:
  toolfab revoke <path>                 Retire: remove an unshared rule, mark retired, remove the live file
  toolfab revoke <path> --dry-run       Preview the revoke — no writes
  toolfab revoke <name-or-path> --user [--dry-run]
                                          Same, for a user-scope (global) tool
  toolfab revoke --name <name> [--user] [--dry-run]
                                          Select an entry by its registered name

What the commit run does (deterministic, idempotent, in this order — the
capability is always removed before the artifact):
  1. removes the tool's Bash(...) rule unless another approved entry uses it
  2. marks the registry entry status: "retired" (this is also the
     de-registration — steering only honors "approved" entries)
  3. clears the BSD immutable flag where available and removes the live file

The registry entry itself is KEPT, not deleted, so its history (name, pinned
hash, the rule it held) stays auditable.

<path> is a project-relative path naming a registry entry in
.claude/toolfab/registry.json. With --user, pass a bare tool name or
"use-only-toolfab-to-run/<name>", relative to the user state directory.
If a bare argument selects different entries by name and path, use --name
or prefix the path with ./ to select one.

Fail-closed and idempotent: revoking an already-retired or unknown tool is a
clean no-op, not an error; a kill mid-revoke never leaves a stale grant, and
re-running converges.
`;

/** Integrity help explains live-pin checks and the settings recovery performed before commands. */
const VERIFY_HELP = `toolfab verify — integrity check of LIVE pins

Usage:
  toolfab verify [--user] [<path>]
  toolfab verify --name <approved-name> [--user]

Prints one line per registry tool, prefixed with its status:
  OK       file present and sha256 matches the pinned approvedSha256
  DRIFTED  hash differs from the pinned value (the hook blocks invocation)
  MISSING  the file no longer exists (or its registry path is invalid)
  RENAMED  an approved entry's name changed; revoke and re-approve it
  draft    not yet approved
  retired  revoked via \`toolfab revoke\` — no live file
           grant remains while another approved entry uses it

Exit 0 when everything is OK/draft/retired; exit 1 for DRIFTED, MISSING or RENAMED.
Before checking, toolfab may recover settings saved by an interrupted approval.
An approved entry with covers but no replaces is reported as a warning.
`;

/** Proposal help explains the bounded syntax stopgap and its assessment boundary. */
const LINT_HELP = `toolfab lint — the proposal gate for staged drafts

Usage:
  toolfab lint <file>

Assessment stopgap; future assessment belongs to toolprep.
Runs the same gate \`toolfab approve\` enforces: Node module-grammar syntax
or Bash syntax (bash -n) and shellcheck errors (when installed), plus draft
sanity (non-empty, text). Node syntax checking does not establish runtime
module format; CommonJS-only top-level return is rejected. Unsupported
interpreter shebangs are errors. Warnings (missing shebang, shellcheck warnings,
interactivity, secret-bearing flags) don't block; errors do. The forge rule
pack (docs/toolfab/lint-rule-concepts.md) awaits toolprep assessment and is
reported as such — never silently implied to have run.

Exit 0 on pass (warnings allowed), 1 on errors.
`;

/** Drafting help covers the fields an agent would otherwise hand-write into registry JSON. */
const DRAFT_HELP = `toolfab draft — scaffold a staged draft and its registry entry

Usage:
  toolfab draft <name> [--user] [--purpose "<text>"] [--args "<text>"]
                [--example "<invocation>"] [--scope "<text>"] [--covers "<regex>"]... [--watch "<regex>"]...
                [--replaces "<prefix>"]...
                [--note "<text>"]

A new draft requires --example in the form \`npx toolfab run <name> [args]\`.
Examples must be single-line text without exclamation marks or control characters.
Arguments must be literal plain words or quoted strings without expansions.
Creates the registry if it is missing and adds or updates the draft entry.
Project drafts are staged in .claude/toolfab/staging/<name> and are promoted
to scripts/use-only-toolfab-to-run/<name>. With --user, staging/<name> and
use-only-toolfab-to-run/<name> are under the user state directory.
If no staged script exists it writes a
skeleton there; for an approved tool it copies the live script so you can
revise it. An existing staged script is never overwritten.

Re-running updates only the fields you pass. For an approved tool, draft
stages a script revision and replacement prefixes: its purpose, args, scope and covers are live
at once, so draft refuses to change them. --covers may be repeated and
replaces the whole covers list; each value must be a valid JavaScript
regular expression. Covers only redirect commands the watchlist watches:
test one with \`toolfab check "<command>"\`. If it says "Watched: no", pass
--watch "<regex>" to add a pattern to watchlist.add in the scope's
config.json (.claude/toolfab/config.json, or <user-state-dir>/config.json
with --user). See toolfab --help for the user state location.
--replaces records one or more command prefixes with the staged draft. They
are published on approval; the current hook continues to use covers.

draft writes nothing live and grants nothing: the tool stays inert until a
human runs \`toolfab approve\`.
`;

/** Redirect-check help explains the two conditions the hook needs before it redirects. */
const CHECK_HELP = `toolfab check — explain the hook's redirect decision for one command

Usage:
  toolfab check "<command>"

Prints which effective watchlist pattern watches the command (shipped
defaults, then <user-state-dir>/config.json, then the project's
.claude/toolfab/config.json), which registered tools' covers match it (both
scopes, any status), and the result: redirected to an approved tool, will be
redirected once a draft is approved, or passed through to the normal
permission flow. Toolfab may recover settings saved by an interrupted approval
before checking. Quote the command so your shell passes it as one argument.
`;

/** Inventory help explains scope and drift reporting without mutating registry state. */
const LIST_HELP = `toolfab list — deterministic registry inventory (relay-markdown)

Usage:
  toolfab list [--json]

Reads both registries (.claude/toolfab/registry.json and
<user-state-dir>/registry.json), verifies every live pin, and renders
per-scope tables plus pending staged drafts with drift state
(pending / live-drifted-too / staged-missing / new). It also reports
unregistered files when registration is known and paths not inspected.
A retired tool (revoked
via \`toolfab revoke\`) is reported distinctly from draft — it was live once
and no longer is. A registry that exists but won't parse is reported as a
PARSE ERROR for that scope — the hook fails open on malformed JSON, so the
redirect/tamper block is disarmed until fixed.

With --json, emit schema version 1 as a single JSON document. See the package
README for its fields. Exit 0 when clean; exit 1 if anything is
DRIFTED/MISSING/RENAMED or a registry fails to parse.
`;

/** Mining help describes inherited history reports; heuristic matching remains extraction debt. */
const ANALYZE_HELP = `toolfab analyze — deterministic mining of the Bash history log

Usage:
  toolfab analyze

Reads .claude/toolfab/history.jsonl, clusters commands by normalized shape,
counts frequency/failures, and classifies each cluster against the effective
watchlist and approved tools' covers patterns. Output is relay-markdown of
FACTS only — the agent applies the authoring-checklist rubric on top.

The history log can contain inline secrets; every emitted example is
normalized and secret-redacted, and the raw log should never leave the
machine.
`;

/** Run help explains how a tool is found and why its file is never executed directly. */
const RUN_HELP = `toolfab run — run an approved tool by name

Usage:
  toolfab run [--project <dir>] <name> [args...]

Everything after <name> goes to the tool unchanged, flags included.

run finds <name> in the session's project registry, then in
<user-state-dir>/registry.json; a project entry shadows a user entry of the
same name. The project is the one the session started in (TOOLFAB_PROJECT_DIR,
which the toolfab SessionStart hook exports, or the host's CLAUDE_PROJECT_DIR
or CURSOR_PROJECT_DIR), never the
current directory, so changing directory never selects another project's
tools. When you run a tool yourself outside an agent session, pass
--project <dir> before the name; inside a session it is refused.

The tool must be approved. run reads its file once, checks the sha256 of
those bytes against the pin, and runs the interpreter the registry names
(bash as its shebang names it, or node) on a read-only private copy of the
same bytes, removed when the tool exits. The file itself is never executed,
and a relative load from the tool finds nothing rather than code in the
current folder. Each run is recorded in runs.jsonl next to the registry,
without its arguments.

Exit status: the tool's own; 126 when run refuses the tool; 127 when there is
no tool of that name.
`;

/** Draft options that consume the following argument. */
const DRAFT_VALUE_OPTIONS = new Set(["--purpose", "--args", "--example", "--scope", "--covers", "--watch", "--replaces", "--note"]);

/** Parse draft's flags; a string result is the usage error to print. */
function parseDraftArgs(rest: string[]): _DraftOptions | string {
  const values: Record<string, string> = {};
  const covers: string[] = [];
  const watch: string[] = [];
  const replaces: string[] = [];
  const names: string[] = [];
  let userScope = false;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] ?? "";
    if (arg === "--user") {
      userScope = true;
    } else if (DRAFT_VALUE_OPTIONS.has(arg)) {
      const value = rest[i + 1];
      if (value === undefined) return `${arg} needs a value.`;
      if (arg === "--replaces" && value.startsWith("-")) return "--replaces needs a command prefix.";
      i++;
      if (arg === "--covers") covers.push(value);
      else if (arg === "--watch") watch.push(value);
      else if (arg === "--replaces") replaces.push(value);
      else values[arg] = value;
    } else if (arg.startsWith("--")) {
      return `unknown option "${arg}".`;
    } else {
      names.push(arg);
    }
  }
  if (names.length !== 1 || !names[0]) return "expected exactly one <name> argument.";
  return {
    name: names[0],
    userScope,
    purpose: values["--purpose"],
    args: values["--args"],
    example: values["--example"],
    scope: values["--scope"],
    note: values["--note"],
    covers: covers.length > 0 ? covers : undefined,
    watch: watch.length > 0 ? watch : undefined,
    replaces: replaces.length > 0 ? replaces : undefined,
  };
}

/** Recover settings while their lock is held, reporting conflicts without changing the registry. */
function recoverSettings(path: string): number {
  const problem = _recoverSettingsBackups(path);
  if (problem === null) return 0;
  process.stderr.write(`Error: ${problem}\n`);
  return 1;
}

/** Resolve and lock the scope before reading its registry or changing its grants. */
function mutateScope(userScope: boolean, action: () => number): number {
  const resolution = _resolveScope(userScope);
  if (!resolution.ok) { process.stderr.write(resolution.error); return 1; }
  const settings = resolution.scope.settingsFile;
  return _withSettingsLock(settings, () => recoverSettings(settings) === 0 ? action() : 1);
}

/** Route public CLI verbs to their existing handlers and keep help/version paths read-only. */
async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  // A tool's stderr belongs to the tool, so run stays quiet about Node.
  const versionWarning = _nodeVersionWarning(process.versions.node);
  if (versionWarning && argv[0] !== "run") process.stderr.write(versionWarning);

  const exampleValues = new Set<number>();
  if (argv[0] === "draft") for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg !== undefined && DRAFT_VALUE_OPTIONS.has(arg)) {
      if (arg === "--example") exampleValues.add(i + 1);
      i++;
    }
  }
  const optionArgs = argv.filter((_, index) => !exampleValues.has(index));
  if (argv[0] !== "run" && (optionArgs.includes("--version") || argv[0] === "version")) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  const verb = argv[0];
  const rest = argv.slice(1);

  // Recovery changes settings, so it takes the same lock as lifecycle writes.
  // Mutation commands recover their own scope under the lock they keep for
  // the transaction; previews only report that recovery is pending.
  if (verb && verb !== "list" && !optionArgs.includes("--help") && !optionArgs.includes("-h")) {
    const project = verb === "run" && rest[0] === "--project" && rest[1] ? resolve(rest[1]) : _projectRoot();
    const home = _resolveHome();
    const paths = new Set([_settingsPathFor(project), ...(home ? [_userSettingsPath(home)] : [])]);
    const dryRun = (verb === "approve" || verb === "revoke") && rest.includes("--dry-run");
    const mutation = verb === "draft" || ((verb === "approve" || verb === "revoke") && !dryRun && !rest.includes("--setup"));
    if (!mutation) {
      for (const path of paths) {
        try {
          if (!_hasSettingsBackups(path)) continue;
          if (dryRun) process.stderr.write(`Warning: settings recovery is pending for ${path}; this preview may not reflect those settings.\n`);
          else if (_withSettingsLock(path, () => recoverSettings(path)) !== 0) process.exit(1);
        } catch (error) {
          process.stderr.write(`Error: could not inspect settings recovery for ${path}: ${_errorMessage(error)}\n`);
          process.exit(1);
        }
      }
    }
  }

  // Everything after a tool's name belongs to the tool, so run is routed
  // before any global flag is read from argv.
  if (verb === "run") {
    let projectDir: string | undefined;
    let i = 0;
    for (; i < rest.length; i++) {
      const arg = rest[i] ?? "";
      if (arg === "--help" || arg === "-h") {
        process.stdout.write(RUN_HELP);
        return 0;
      } else if (arg === "--project") {
        projectDir = rest[i + 1];
        if (projectDir === undefined) {
          process.stderr.write("Error: --project needs a directory.\n\n" + RUN_HELP);
          return 126;
        }
        i++;
      } else {
        break;
      }
    }
    const name = rest[i];
    if (name === undefined) {
      process.stderr.write("Error: expected a tool <name>.\n\n" + RUN_HELP);
      return 127;
    }
    try {
      return await _runTool({ name, args: rest.slice(i + 1), projectDir });
    } catch (err: unknown) {
      process.stderr.write(`Error: ${_errorMessage(err)}\n`);
      return 126;
    }
  }

  const wantsHelp = optionArgs.includes("--help") || optionArgs.includes("-h");

  if (!verb || (wantsHelp && !(/^(approve|revoke|verify|lint|list|show|analyze|draft|check)$/.exec(verb)))) {
    process.stdout.write(HELP);
    return verb ? 0 : 1;
  }

  switch (verb) {
    case "approve": {
      if (wantsHelp) {
        process.stdout.write(APPROVE_HELP);
        return 0;
      }
      if (rest.includes("--setup")) {
        if (rest.includes("--user")) {
          process.stderr.write(
            "Error: --setup is project-scope only (D-018); there is no --user form.\n\n" + APPROVE_HELP,
          );
          return 1;
        }
        try {
          return await _runApproveSetup({ root: _projectRoot() });
        } catch (err: unknown) {
          process.stderr.write(`Error: ${_errorMessage(err)}\n`);
          return 1;
        }
      }
      const userScope = rest.includes("--user");
      const dryRun = rest.includes("--dry-run");
      const nameOnly = rest.includes("--name");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--dry-run" && a !== "--name");
      if (pathArgs.length !== 1 || !pathArgs[0]) {
        process.stderr.write("Error: expected exactly one <path> argument.\n\n" + APPROVE_HELP);
        return 1;
      }
      const rawPath = pathArgs[0];
      return dryRun ? _runApprove({ rawPath, nameOnly, commit: false, userScope })
        : mutateScope(userScope, () => _runApprove({ rawPath, nameOnly, commit: true, userScope }));
    }
    case "revoke": {
      if (wantsHelp) {
        process.stdout.write(REVOKE_HELP);
        return 0;
      }
      const userScope = rest.includes("--user");
      const dryRun = rest.includes("--dry-run");
      const nameOnly = rest.includes("--name");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--dry-run" && a !== "--name");
      if (pathArgs.length !== 1 || !pathArgs[0]) {
        process.stderr.write("Error: expected exactly one <path> argument.\n\n" + REVOKE_HELP);
        return 1;
      }
      const rawPath = pathArgs[0];
      return dryRun ? _runRevoke({ rawPath, nameOnly, commit: false, userScope })
        : mutateScope(userScope, () => _runRevoke({ rawPath, nameOnly, commit: true, userScope }));
    }
    case "verify": {
      if (wantsHelp) {
        process.stdout.write(VERIFY_HELP);
        return 0;
      }
      const userScope = rest.includes("--user");
      const nameOnly = rest.includes("--name");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--name");
      if (pathArgs.length > 1 || (nameOnly && !pathArgs[0])) {
        process.stderr.write("Error: verify takes at most one <path> argument.\n\n" + VERIFY_HELP);
        return 1;
      }
      return _runVerify({ rawPath: pathArgs[0], nameOnly, userScope });
    }
    case "lint": {
      if (wantsHelp) {
        process.stdout.write(LINT_HELP);
        return 0;
      }
      if (rest.length !== 1 || !rest[0]) {
        process.stderr.write("Error: expected exactly one <file> argument.\n\n" + LINT_HELP);
        return 1;
      }
      return _runLint({ file: rest[0] });
    }
    case "draft": {
      if (wantsHelp) {
        process.stdout.write(DRAFT_HELP);
        return 0;
      }
      const parsed = parseDraftArgs(rest);
      if (typeof parsed === "string") {
        process.stderr.write(`Error: ${parsed}\n\n` + DRAFT_HELP);
        return 1;
      }
      return mutateScope(parsed.userScope, () => _runDraft(parsed));
    }
    case "check": {
      if (wantsHelp) {
        process.stdout.write(CHECK_HELP);
        return 0;
      }
      if (rest.length !== 1 || !rest[0]) {
        process.stderr.write("Error: expected exactly one quoted \"<command>\" argument.\n\n" + CHECK_HELP);
        return 1;
      }
      return _runCheck(rest[0]);
    }
    case "show": {
      if (wantsHelp) { process.stdout.write("Usage: toolfab show <name> [--json]\n"); return 0; }
      const names = rest.filter((arg) => arg !== "--json");
      if (names.length !== 1 || !names[0] || names[0].startsWith("-") || rest.length > 2) {
        process.stderr.write("Error: show requires one name and accepts --json.\n"); return 1;
      }
      return _runShow(names[0], rest.includes("--json"));
    }
    case "list": {
      if (wantsHelp) {
        process.stdout.write(LIST_HELP);
        return 0;
      }
      if (rest.length > 1 || (rest.length === 1 && rest[0] !== "--json")) {
        process.stderr.write("Error: list accepts only --json.\n\n" + LIST_HELP);
        return 1;
      }
      return _runList(rest[0] === "--json");
    }
    case "analyze": {
      if (wantsHelp) {
        process.stdout.write(ANALYZE_HELP);
        return 0;
      }
      if (rest.length > 0) {
        process.stderr.write("Error: analyze takes no arguments.\n\n" + ANALYZE_HELP);
        return 1;
      }
      return _runAnalyze();
    }
    default: {
      process.stderr.write(`Error: unknown verb "${verb}".\n\n` + HELP);
      return 1;
    }
  }
}

void main().then((code) => { process.exitCode = code; });
