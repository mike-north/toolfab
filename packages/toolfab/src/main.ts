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
import { _runList } from "./commands/list.js";
import { _runAnalyze } from "./commands/analyze.js";
import { _runLint } from "./commands/lint.js";
import { _runDraft, type _DraftOptions } from "./commands/draft.js";
import { _runCheck } from "./commands/check.js";
import { _runTool } from "./commands/run.js";
import { _projectRoot } from "./lib/scope.js";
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
  toolfab revoke <name-or-path> [--user] [--dry-run]  Retire a live tool — the symmetric inverse of approve
  toolfab verify [<path>] [--user]              Check live pins and legacy replacements
  toolfab draft <name> [--user] [options]       Scaffold a staged draft + its registry entry
  toolfab check "<command>"                     Would the hook redirect this command? Which tool?
  toolfab lint <file>                           Proposal gate: lint a staged draft
  toolfab list                                  Registry inventory + drift, both scopes (markdown)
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
                                          Select a revision by its approved name
  toolfab approve --setup               One-time: scaffold the attest-it admission gate
                                          (project scope only — see below)

Admission gate (project scope, docs/toolfab/attest-it-admission.md): once
\`approve --setup\` has run for this project, every promotion additionally
requires a valid attest-it seal — a cryptographic, presence-backed human
signature over the staged draft AND its registry entry (replaces/grants/
permissionRule). Seal it yourself, in your own terminal, with
\`attest-it run --suite toolfab-admission\` before re-running approve.
Projects that have never run --setup are unaffected (today's pin-only
ceremony, unchanged). User scope does not have this gate (D-018).

What to do:
  1. Run with --dry-run and READ the review surface — for a revision it is a
     diff against current live; for a new tool it is the full script text.
     What you review is exactly what is placed, byte for byte.
  2. If you approve of the script AND of granting the printed Bash(...) rule,
     re-run without --dry-run.

What the commit run does (deterministic, idempotent):
  - places the staged bytes at the live path (atomic write + rename)
  - sets the live file to mode 0555 (+ BSD immutable flag where available)
  - computes sha256 from the placed bytes
  - ensures one Bash(...) rule in the scope's settings.json allowlist
  - publishes the pin, name, and replacement prefixes and clears "staged"
    in one registry update
  - removes the staging file

<path> is a project-relative path naming a registry entry in
.claude/toolfab/registry.json. With --user, pass a bare tool name or
"use-only-toolfab-to-run/<name>", relative to the user state directory.
If a bare argument names two entries, use --name for the approved name
or prefix the recorded live path with ./ to choose the path.

Validation failures before placement write nothing. If a write fails before
publication, approval attempts to restore the prior live script and grant.
The staged draft stays available for retry. Future edits go through staging.
`;

/** Retirement guidance explains the inherited local grant and artifact removal contract. */
const REVOKE_HELP = `toolfab revoke — retire a live tool (the symmetric inverse of approve)

You are the human in this handshake, same as approve. Agents are denied the
commit run by the toolfab PreToolUse hook — only --dry-run passes for them.

Usage:
  toolfab revoke <name-or-path>         Retire the entry and remove the live file
  toolfab revoke <name-or-path> --dry-run
                                          Preview the revoke — no writes
  toolfab revoke <name-or-path> --user [--dry-run]
                                          Same, for a user-scope (global) tool
  toolfab revoke --name <name> [--user] [--dry-run]
                                          Select by registered name only

What the commit run does (deterministic and idempotent):
  1. removes the tool's execution grant (Bash(toolfab run <name>:*) for new
     approvals) from the scope's settings.json allowlist unless another
     approved entry still uses it
  2. marks the registry entry status: "retired" (this is also the
     de-registration — steering only honors "approved" entries)
  3. clears the BSD immutable flag where available and removes the live file

The registry entry itself is KEPT, not deleted, so its history (name, pinned
hash, the rule it held) stays auditable.

A bare argument can identify one entry by its recorded name or live path.
An approved entry keeps its approved name even if the registry name was edited.
If a bare argument names two entries, use --name for the registered name
or prefix the recorded live path with ./ to choose the path. Project paths
are relative to the project root. With --user, use the approved name or a
path under "use-only-toolfab-to-run/", relative to the user state directory.

Fail-closed and idempotent: revoking an already-retired or unknown tool is a
clean no-op, not an error; a kill mid-revoke never leaves a stale grant, and
re-running converges.
`;

/** Verification help distinguishes file integrity from replacement migration. */
const VERIFY_HELP = `toolfab verify — check live pins and legacy replacements

Usage:
  toolfab verify [--user] [<path>]
  toolfab verify --name <approved-name> [--user]

If a bare argument names two entries, use --name for the approved name
or prefix the recorded live path with ./ to choose the path.

Prints one line per registry tool, prefixed with its status:
  OK       file present and sha256 matches the pinned approvedSha256
  DRIFTED  hash differs from the pinned value (the hook blocks invocation)
  MISSING  the file no longer exists (or its registry path is invalid)
  MIGRATE  pin matches, but a legacy covers entry needs a replaces declaration
  draft    not yet approved
  retired  entry revoked via \`toolfab revoke\`

Exit 0 when everything is OK/draft/retired. Exit 1 if anything drifted,
is missing, or needs migration.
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

/** Drafting help describes the staged registry fields. */
const DRAFT_HELP = `toolfab draft — scaffold a staged draft and its registry entry

Usage:
  toolfab draft <name> [--user] [--purpose "<text>"] [--args "<text>"]
                [--scope "<text>"] [--replaces "<prefix>"]...
                [--note "<text>"]

Creates the registry if it is missing and adds or updates the draft entry.
Project drafts are staged in .claude/toolfab/staging/<name> and are promoted
to scripts/use-only-toolfab-to-run/<name>. With --user, staging/<name> and
use-only-toolfab-to-run/<name> are under the user state directory.
Names are unique within the selected registry. A project entry shadows a
personal entry of the same name in that project.
If no staged script exists it writes a
skeleton there; for an approved tool it copies the live script so you can
revise it. An existing staged script is never overwritten.

New tools require at least one --replaces. Repeat the flag for multiple
prefixes. Each prefix lists the leading argv words, for example
--replaces "gh api repos/*/pulls/*/comments". In a known argument, an
asterisk matches within one non-empty word without whitespace. A quoted
filename containing spaces does not match *. Runtime parts such as
expansions and glob operators can supply any text. The command word and
the prefix word must allow a common value. Trailing arguments are allowed.
For example, gh api repos/acme/widgets/pulls/42/comments --paginate matches.
gh api --paginate repos/acme/widgets/pulls/42/comments does not match because
the option appears between prefix words. For that order, also declare
--replaces "gh api --paginate repos/*/pulls/*/comments".
Re-running with --replaces replaces the proposed list. For an approved tool,
the new list stays staged until approval. The live purpose, args and scope
cannot be changed with draft.

draft writes nothing live and grants nothing: the tool stays inert until a
human runs \`toolfab approve\`.
`;

/** Redirect-check help explains the two conditions the hook needs before it redirects. */
const CHECK_HELP = `toolfab check — explain the hook's redirect decision for one command

Usage:
  toolfab check "<command>"

Reports the matching replaces prefixes in both scopes and the resulting
redirect or normal permission flow. Shows which draft prefixes would match
after approval, and flags approved entries that need a replaces declaration.
Exits 1 if an approved legacy covers entry still needs a replaces declaration.
Read-only. Quote the command so your shell passes it as one
argument.
`;

/** Inventory help explains scope and drift reporting without mutating registry state. */
const LIST_HELP = `toolfab list — deterministic registry inventory (relay-markdown)

Usage:
  toolfab list

Reads both registries (.claude/toolfab/registry.json and
<user-state-dir>/registry.json), verifies every live pin, and renders
per-scope tables plus pending staged drafts with a three-way drift state
(pending / live-drifted-too / staged-missing / new). A retired tool (revoked
via \`toolfab revoke\`) is reported distinctly from draft — it was live once
and no longer is. A registry that exists but won't parse is reported as a
PARSE ERROR for that scope — the hook fails open on malformed JSON, so the
redirect/tamper block is disarmed until fixed.

Exit 0 when clean; exit 1 if anything is DRIFTED/MISSING or a registry
fails to parse.
`;

/** Mining help describes inherited history reports; heuristic matching remains extraction debt. */
const ANALYZE_HELP = `toolfab analyze — deterministic mining of the Bash history log

Usage:
  toolfab analyze

Reads .claude/toolfab/history.jsonl, clusters commands by normalized shape,
counts frequency and failures, and names approved replacements. Watched
commands without a replacement are candidates for forging.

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

/** Parse draft's flags; a string result is the usage error to print. */
function parseDraftArgs(rest: string[]): _DraftOptions | string {
  const valued = new Set(["--purpose", "--args", "--scope", "--replaces", "--note"]);
  const values: Record<string, string> = {};
  const replaces: string[] = [];
  const names: string[] = [];
  let userScope = false;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] ?? "";
    if (arg === "--user") {
      userScope = true;
    } else if (valued.has(arg)) {
      const value = rest[i + 1];
      if (value === undefined) return `${arg} needs a value.`;
      i++;
      if (arg === "--replaces") replaces.push(value);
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
    scope: values["--scope"],
    note: values["--note"],
    replaces: replaces.length > 0 ? replaces : undefined,
  };
}

/** Route public CLI verbs to their existing handlers and keep help/version paths read-only. */
function main(): void {
  const argv = process.argv.slice(2);
  // A tool's stderr belongs to the tool, so run stays quiet about Node.
  const versionWarning = _nodeVersionWarning(process.versions.node);
  if (versionWarning && argv[0] !== "run") process.stderr.write(versionWarning);

  if (argv[0] !== "run" && (argv.includes("--version") || argv[0] === "version")) {
    process.stdout.write(`${VERSION}\n`);
    process.exit(0);
  }

  const verb = argv[0];
  const rest = argv.slice(1);

  // Everything after a tool's name belongs to the tool, so run is routed
  // before any global flag is read from argv.
  if (verb === "run") {
    let projectDir: string | undefined;
    let i = 0;
    for (; i < rest.length; i++) {
      const arg = rest[i] ?? "";
      if (arg === "--help" || arg === "-h") {
        process.stdout.write(RUN_HELP);
        process.exit(0);
      } else if (arg === "--project") {
        projectDir = rest[i + 1];
        if (projectDir === undefined) {
          process.stderr.write("Error: --project needs a directory.\n\n" + RUN_HELP);
          process.exit(126);
        }
        i++;
      } else {
        break;
      }
    }
    const name = rest[i];
    if (name === undefined) {
      process.stderr.write("Error: expected a tool <name>.\n\n" + RUN_HELP);
      process.exit(127);
    }
    _runTool({ name, args: rest.slice(i + 1), projectDir })
      .then((code) => process.exit(code))
      .catch((err: unknown) => {
        process.stderr.write(`Error: ${_errorMessage(err)}\n`);
        process.exit(126);
      });
    return;
  }

  const wantsHelp = argv.includes("--help") || argv.includes("-h");

  if (!verb || (wantsHelp && !(/^(approve|revoke|verify|lint|list|analyze|draft|check)$/.exec(verb)))) {
    process.stdout.write(HELP);
    process.exit(verb ? 0 : 1);
  }

  switch (verb) {
    case "approve": {
      if (wantsHelp) {
        process.stdout.write(APPROVE_HELP);
        process.exit(0);
      }
      if (rest.includes("--setup")) {
        if (rest.includes("--user")) {
          process.stderr.write(
            "Error: --setup is project-scope only (D-018); there is no --user form.\n\n" + APPROVE_HELP,
          );
          process.exit(1);
        }
        _runApproveSetup({ root: _projectRoot() })
          .then((code) => process.exit(code))
          .catch((err: unknown) => {
            process.stderr.write(`Error: ${_errorMessage(err)}\n`);
            process.exit(1);
          });
        return;
      }
      const userScope = rest.includes("--user");
      const dryRun = rest.includes("--dry-run");
      const nameOnly = rest.includes("--name");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--dry-run" && a !== "--name");
      if (pathArgs.length !== 1 || !pathArgs[0]) {
        process.stderr.write("Error: expected exactly one <path> argument.\n\n" + APPROVE_HELP);
        process.exit(1);
      }
      process.exit(_runApprove({ rawPath: pathArgs[0], nameOnly, commit: !dryRun, userScope }));
      break;
    }
    case "revoke": {
      if (wantsHelp) {
        process.stdout.write(REVOKE_HELP);
        process.exit(0);
      }
      const userScope = rest.includes("--user");
      const dryRun = rest.includes("--dry-run");
      const nameOnly = rest.includes("--name");
      const targetArgs = rest.filter((a) => a !== "--user" && a !== "--dry-run" && a !== "--name");
      if (targetArgs.length !== 1 || !targetArgs[0]) {
        process.stderr.write("Error: expected exactly one <name-or-path> argument.\n\n" + REVOKE_HELP);
        process.exit(1);
      }
      process.exit(_runRevoke({ rawPath: targetArgs[0], nameOnly, commit: !dryRun, userScope }));
      break;
    }
    case "verify": {
      if (wantsHelp) {
        process.stdout.write(VERIFY_HELP);
        process.exit(0);
      }
      const userScope = rest.includes("--user");
      const nameOnly = rest.includes("--name");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--name");
      if (pathArgs.length > 1 || (nameOnly && !pathArgs[0])) {
        process.stderr.write("Error: verify takes at most one <path> argument.\n\n" + VERIFY_HELP);
        process.exit(1);
      }
      process.exit(_runVerify({ rawPath: pathArgs[0], nameOnly, userScope }));
      break;
    }
    case "lint": {
      if (wantsHelp) {
        process.stdout.write(LINT_HELP);
        process.exit(0);
      }
      if (rest.length !== 1 || !rest[0]) {
        process.stderr.write("Error: expected exactly one <file> argument.\n\n" + LINT_HELP);
        process.exit(1);
      }
      process.exit(_runLint({ file: rest[0] }));
      break;
    }
    case "draft": {
      if (wantsHelp) {
        process.stdout.write(DRAFT_HELP);
        process.exit(0);
      }
      const parsed = parseDraftArgs(rest);
      if (typeof parsed === "string") {
        process.stderr.write(`Error: ${parsed}\n\n` + DRAFT_HELP);
        process.exit(1);
      }
      process.exit(_runDraft(parsed));
      break;
    }
    case "check": {
      if (wantsHelp) {
        process.stdout.write(CHECK_HELP);
        process.exit(0);
      }
      if (rest.length !== 1 || !rest[0]) {
        process.stderr.write("Error: expected exactly one quoted \"<command>\" argument.\n\n" + CHECK_HELP);
        process.exit(1);
      }
      process.exit(_runCheck(rest[0]));
      break;
    }
    case "list": {
      if (wantsHelp) {
        process.stdout.write(LIST_HELP);
        process.exit(0);
      }
      if (rest.length > 0) {
        process.stderr.write("Error: list takes no arguments.\n\n" + LIST_HELP);
        process.exit(1);
      }
      process.exit(_runList());
      break;
    }
    case "analyze": {
      if (wantsHelp) {
        process.stdout.write(ANALYZE_HELP);
        process.exit(0);
      }
      if (rest.length > 0) {
        process.stderr.write("Error: analyze takes no arguments.\n\n" + ANALYZE_HELP);
        process.exit(1);
      }
      process.exit(_runAnalyze());
      break;
    }
    default: {
      process.stderr.write(`Error: unknown verb "${verb}".\n\n` + HELP);
      process.exit(1);
    }
  }
}

main();
