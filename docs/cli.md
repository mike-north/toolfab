# toolfab CLI

This package exposes the `toolfab` executable only. It exports no programmatic library. Internal modules and hook executables are implementation details. API Extractor tracks internal source-module signatures for review; API Documenter generates their analysis pages. These reports do not make modules supported package exports.

The CLI output below describes the extracted local implementation. Its promotion, hash pins, shell assessment stopgap and invocation hooks do not implement the [approval and seal contract](toolfab/approval-contract.md). In particular, run checks a hash pin rather than a per-tool seal. The promotion guard is best effort, not proof of human presence. Future assessment belongs to toolprep.

A separate apply invocation rereads the staged file, so its bytes are not bound to those shown by dry-run.

```text
toolfab 0.4.0 — purpose-built-tool lifecycle for the toolfab plugin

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
XDG_CONFIG_HOME is absolute. On Windows, %APPDATA%\toolfab is the second
choice, and overrides must use an absolute drive path or a UNC share.
The fallback is ~/.config/toolfab.
Grants are tracked per registry location, so revoke a tool before changing its location.

Run `toolfab <verb> --help` for verb details.

toolfab approve — the staged/live promotion handshake (write side)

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
run `attest-it run --suite toolfab-admission` in your terminal to seal it.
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

toolfab revoke — retire a live tool (the symmetric inverse of approve)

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

toolfab verify — integrity check of LIVE pins

Usage:
  toolfab verify [--user] [<path>]
  toolfab verify --name <approved-name> [--user]

Prints one line per registry tool, prefixed with its status:
  OK       file present and sha256 matches the pinned approvedSha256
  DRIFTED  hash differs from the pinned value (the hook blocks invocation)
  MISSING  the file no longer exists (or its registry path is invalid)
  RENAMED  an approved entry's name changed; revoke and re-approve it
  draft    not yet approved
  retired  revoked via `toolfab revoke` — no live file
           grant remains while another approved entry uses it

Exit 0 when everything is OK/draft/retired; exit 1 for DRIFTED, MISSING or RENAMED.
Before checking, toolfab may recover settings saved by an interrupted approval.
An approved entry with covers but no replaces is reported as a warning.

toolfab draft — scaffold a staged draft and its registry entry

Usage:
  toolfab draft <name> [--user] [--purpose "<text>"] [--args "<text>"]
                [--example "<invocation>"] [--scope "<text>"] [--covers "<regex>"]... [--watch "<regex>"]...
                [--replaces "<prefix>"]...
                [--note "<text>"]

A new draft requires --example in the form `npx toolfab run <name> [args]`.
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
test one with `toolfab check "<command>"`. If it says "Watched: no", pass
--watch "<regex>" to add a pattern to watchlist.add in the scope's
config.json (.claude/toolfab/config.json, or <user-state-dir>/config.json
with --user). See toolfab --help for the user state location.
--replaces records one or more command prefixes with the staged draft. They
are published on approval; the current hook continues to use covers.

draft writes nothing live and grants nothing: the tool stays inert until a
human runs `toolfab approve`.

toolfab check — explain the hook's redirect decision for one command

Usage:
  toolfab check "<command>"

Prints which effective watchlist pattern watches the command (shipped
defaults, then <user-state-dir>/config.json, then the project's
.claude/toolfab/config.json), which registered tools' covers match it (both
scopes, any status), and the result: redirected to an approved tool, will be
redirected once a draft is approved, or passed through to the normal
permission flow. Toolfab may recover settings saved by an interrupted approval
before checking. Quote the command so your shell passes it as one argument.

toolfab lint — the proposal gate for staged drafts

Usage:
  toolfab lint <file>

Assessment stopgap; future assessment belongs to toolprep.
Runs the same gate `toolfab approve` enforces: Node module-grammar syntax
or Bash syntax (bash -n) and shellcheck errors (when installed), plus draft
sanity (non-empty, text). Node syntax checking does not establish runtime
module format; CommonJS-only top-level return is rejected. Unsupported
interpreter shebangs are errors. Warnings (missing shebang, shellcheck warnings,
interactivity, secret-bearing flags) don't block; errors do. The forge rule
pack (docs/toolfab/lint-rule-concepts.md) awaits toolprep assessment and is
reported as such — never silently implied to have run.

Exit 0 on pass (warnings allowed), 1 on errors.

toolfab list — deterministic registry inventory (relay-markdown)

Usage:
  toolfab list [--json]

Reads both registries (.claude/toolfab/registry.json and
<user-state-dir>/registry.json), verifies every live pin, and renders
per-scope tables plus pending staged drafts with drift state
(pending / live-drifted-too / staged-missing / new). It also reports
unregistered files when registration is known and paths not inspected.
A retired tool (revoked
via `toolfab revoke`) is reported distinctly from draft — it was live once
and no longer is. A registry that exists but won't parse is reported as a
PARSE ERROR for that scope — the hook fails open on malformed JSON, so the
redirect/tamper block is disarmed until fixed.

With --json, emit schema version 1 as a single JSON document. See the package
README for its fields. Exit 0 when clean; exit 1 if anything is
DRIFTED/MISSING/RENAMED or a registry fails to parse.

Usage: toolfab show <name> [--json]

toolfab analyze — deterministic mining of the Bash history log

Usage:
  toolfab analyze

Reads .claude/toolfab/history.jsonl, clusters commands by normalized shape,
counts frequency/failures, and classifies each cluster against the effective
watchlist and approved tools' covers patterns. Output is relay-markdown of
FACTS only — the agent applies the authoring-checklist rubric on top.

The history log can contain inline secrets; every emitted example is
normalized and secret-redacted, and the raw log should never leave the
machine.
```
