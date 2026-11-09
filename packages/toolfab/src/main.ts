import { errorMessage } from './lib/validation.js';
/**
 * toolfab — the deterministic backbone for repeatable toolfab operations
 * (docs/toolfab/cli-surface.md). Verbs: approve (the one trust boundary),
 * revoke (its symmetric demotion/retirement counterpart), verify, lint (the
 * proposal gate), list, analyze. Authoring (`new`/`modify`) is deliberately
 * NOT a verb — drafting is agent file-editing against the skill's skeleton;
 * only re-approval after an edit is privileged.
 *
 * This file is bundled (esbuild) into the committed, dependency-free
 * executable at plugins/toolfab/scripts/toolfab.mjs so marketplace
 * installs need no build step, and into this package's dist/toolfab.mjs bin.
 * Source of truth: packages/toolfab/src/.
 */
import { runApprove } from "./commands/approve.js";
import { runApproveSetup } from "./commands/approve-setup.js";
import { runRevoke } from "./commands/revoke.js";
import { runVerify } from "./commands/verify.js";
import { runList } from "./commands/list.js";
import { runAnalyze } from "./commands/analyze.js";
import { runLint } from "./commands/lint.js";
import { projectRoot } from "./lib/scope.js";

/** Injected at build time from the plugin manifest (never hand-typed — see
 * packages/toolfab/scripts/build.ts and ~/.claude/rules/no-hardcoded-versions.md). */
declare const __TOOLFAB_VERSION__: string;

/** CLI identity is supplied by the package build; the source-only fallback is never a release version authority. */
const VERSION: string = typeof __TOOLFAB_VERSION__ === "string" ? __TOOLFAB_VERSION__ : "0.0.0";

/** Top-level CLI discovery describes the inherited executable surface without exposing internal modules as a library. */
const HELP = `toolfab ${VERSION} — purpose-built-tool lifecycle for the toolfab plugin

Usage:
  toolfab approve <path> [--user] [--dry-run]   Promote a staged draft to live (see below)
  toolfab revoke <path> [--user] [--dry-run]    Retire a live tool — the symmetric inverse of approve
  toolfab verify [<path>] [--user]              Read-only integrity check of live pins
  toolfab lint <file>                           Proposal gate: lint a staged draft
  toolfab list                                  Registry inventory + drift, both scopes (markdown)
  toolfab analyze                               Mine .claude/toolfab/history.jsonl (markdown)
  toolfab --help | --version

approve is the one trust boundary and its commit run is a HUMAN act: run it
in your own terminal after reading the --dry-run review surface. revoke's
commit run is the same human act, in reverse. Agents may only run --dry-run /
verify / lint / list / analyze.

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
  toolfab approve --setup               One-time: scaffold the attest-it admission gate
                                          (project scope only — see below)

Admission gate (project scope, docs/toolfab/attest-it-admission.md): once
\`approve --setup\` has run for this project, every promotion additionally
requires a valid attest-it seal — a cryptographic, presence-backed human
signature over the staged draft AND its registry entry (covers/grants/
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
  - recomputes sha256 from the placed bytes and pins it in the registry
  - adds exactly one Bash(...) rule to the scope's settings.json allowlist
  - clears the entry's "staged" field and removes the staging file

<path> is a project-relative path naming a registry entry in
.claude/toolfab/registry.json. With --user, pass a bare tool name or
"tools/<name>", resolved against ~/.claude/toolfab/.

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
  toolfab revoke <path>                 Retire: remove the rule, mark retired, remove the live file
  toolfab revoke <path> --dry-run       Preview the revoke — no writes
  toolfab revoke <name-or-path> --user [--dry-run]
                                          Same, for a user-scope (global) tool

What the commit run does (deterministic, idempotent, in this order — the
capability is always removed before the artifact):
  1. removes the tool's Bash(...) rule from the scope's settings.json
  2. marks the registry entry status: "retired" (this is also the
     de-registration — steering only honors "approved" entries)
  3. clears the BSD immutable flag where available and removes the live file

The registry entry itself is KEPT, not deleted, so its history (name, pinned
hash, the rule it held) stays auditable.

<path> is a project-relative path naming a registry entry in
.claude/toolfab/registry.json. With --user, pass a bare tool name or
"tools/<name>", resolved against ~/.claude/toolfab/.

Fail-closed and idempotent: revoking an already-retired or unknown tool is a
clean no-op, not an error; a kill mid-revoke never leaves a stale grant, and
re-running converges.
`;

/** Integrity help exposes the read-only live-pin check and its failure exit status. */
const VERIFY_HELP = `toolfab verify — read-only integrity check of LIVE pins

Usage:
  toolfab verify [--user] [<path>]

Prints one line per registry tool, prefixed with its status:
  OK       file present and sha256 matches the pinned approvedSha256
  DRIFTED  hash differs from the pinned value (the hook blocks invocation)
  MISSING  the file no longer exists (or its registry path is invalid)
  draft    not yet approved
  retired  revoked via \`toolfab revoke\` — no live file, no grant

Exit 0 when everything is OK/draft/retired; exit 1 if anything DRIFTED or MISSING.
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

/** Inventory help explains scope and drift reporting without mutating registry state. */
const LIST_HELP = `toolfab list — deterministic registry inventory (relay-markdown)

Usage:
  toolfab list

Reads both registries (.claude/toolfab/registry.json and
~/.claude/toolfab/registry.json), verifies every live pin, and renders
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
counts frequency/failures, and classifies each cluster against the effective
watchlist and approved tools' covers patterns. Output is relay-markdown of
FACTS only — the agent applies the authoring-checklist rubric on top.

The history log can contain inline secrets; every emitted example is
normalized and secret-redacted, and the raw log should never leave the
machine.
`;

/** Route public CLI verbs to their existing handlers and keep help/version paths read-only. */
function main(): void {
  const argv = process.argv.slice(2);

  if (argv.includes("--version") || argv[0] === "version") {
    process.stdout.write(`${VERSION}\n`);
    process.exit(0);
  }

  const verb = argv[0];
  const rest = argv.slice(1);
  const wantsHelp = argv.includes("--help") || argv.includes("-h");

  if (!verb || (wantsHelp && !(/^(approve|revoke|verify|lint|list|analyze)$/.exec(verb)))) {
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
        runApproveSetup({ root: projectRoot() })
          .then((code) => process.exit(code))
          .catch((err: unknown) => {
            process.stderr.write(`Error: ${errorMessage(err)}\n`);
            process.exit(1);
          });
        return;
      }
      const userScope = rest.includes("--user");
      const dryRun = rest.includes("--dry-run");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--dry-run");
      if (pathArgs.length !== 1 || !pathArgs[0]) {
        process.stderr.write("Error: expected exactly one <path> argument.\n\n" + APPROVE_HELP);
        process.exit(1);
      }
      process.exit(runApprove({ rawPath: pathArgs[0], commit: !dryRun, userScope }));
      break;
    }
    case "revoke": {
      if (wantsHelp) {
        process.stdout.write(REVOKE_HELP);
        process.exit(0);
      }
      const userScope = rest.includes("--user");
      const dryRun = rest.includes("--dry-run");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--dry-run");
      if (pathArgs.length !== 1 || !pathArgs[0]) {
        process.stderr.write("Error: expected exactly one <path> argument.\n\n" + REVOKE_HELP);
        process.exit(1);
      }
      process.exit(runRevoke({ rawPath: pathArgs[0], commit: !dryRun, userScope }));
      break;
    }
    case "verify": {
      if (wantsHelp) {
        process.stdout.write(VERIFY_HELP);
        process.exit(0);
      }
      const userScope = rest.includes("--user");
      const pathArgs = rest.filter((a) => a !== "--user");
      if (pathArgs.length > 1) {
        process.stderr.write("Error: verify takes at most one <path> argument.\n\n" + VERIFY_HELP);
        process.exit(1);
      }
      process.exit(runVerify({ rawPath: pathArgs[0], userScope }));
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
      process.exit(runLint({ file: rest[0] }));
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
      process.exit(runList());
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
      process.exit(runAnalyze());
      break;
    }
    default: {
      process.stderr.write(`Error: unknown verb "${verb}".\n\n` + HELP);
      process.exit(1);
    }
  }
}

main();
