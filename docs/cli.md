# toolfab CLI

This package exposes the `toolfab` executable only. It exports no programmatic library. Internal modules and hook executables are implementation details. API Extractor tracks internal source-module signatures for review; API Documenter generates their analysis pages. These reports do not make modules supported package exports.

The extracted local promotion, hash pins, shell assessment stopgap and invocation hooks are inherited debt. They do not implement the founding toolbox PR/merge/commit-pin/revert lifecycle. Future assessment belongs to toolprep.

```text
toolfab 0.2.0 — purpose-built-tool lifecycle for the toolfab plugin

Usage:
  toolfab run <name> [args...]                  Run an approved tool: the only way tools run
  toolfab approve <path> [--user] [--dry-run]   Promote a staged draft to live (see below)
  toolfab revoke <path> [--user] [--dry-run]    Retire a live tool — the symmetric inverse of approve
  toolfab verify [<path>] [--user]              Read-only integrity check of live pins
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
XDG_CONFIG_HOME is absolute. On Windows, %APPDATA%\toolfab is the second
choice, and overrides must use an absolute drive path or a UNC share.
The fallback is ~/.config/toolfab.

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

Admission gate (project scope, docs/toolfab/attest-it-admission.md): once
`approve --setup` has run for this project, every promotion additionally
requires a valid attest-it seal — a cryptographic, presence-backed human
signature over the staged draft AND its registry entry (replaces/grants/
permissionRule). Seal it yourself, in your own terminal, with
`attest-it run --suite toolfab-admission` before re-running approve.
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
  toolfab revoke <path>                 Retire: remove the rule, mark retired, remove the live file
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

An already-retired or unknown tool may still have a grant or file to remove.
After an interrupted revoke or concurrent revokes, retry
  toolfab revoke --name <approved-name>
and add --user for a personal tool to remove a leftover grant.

toolfab verify — check live pins and legacy replacements

Usage:
  toolfab verify [--user] [<path>]
  toolfab verify --name <approved-name> [--user]

If a bare argument names two entries, use --name for the approved name
or prefix the recorded live path with ./ to choose the path.

Prints one line per registry tool, prefixed with its status:
  OK       file present and sha256 matches the pinned approvedSha256
  DRIFTED  hash differs from the pinned value (the hook blocks invocation)
  MISSING  the file no longer exists (or its registry path is invalid)
  draft    not yet approved
  retired  entry revoked via `toolfab revoke`

Exit 1 if any file drifted or is missing, or if an approved legacy covers
entry needs a replaces declaration. Otherwise exits 0.

toolfab draft — scaffold a staged draft and its registry entry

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
human runs `toolfab approve`.

toolfab check — explain the hook's redirect decision for one command

Usage:
  toolfab check "<command>"

Reports the matching replaces prefixes in both scopes and the resulting
redirect or normal permission flow. Shows which draft prefixes would match
after approval, and flags approved entries that need a replaces declaration.
Exits 1 if an approved legacy covers entry still needs a replaces declaration.
Read-only. Quote the command so your shell passes it as one
argument.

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
  toolfab list

Reads both registries (.claude/toolfab/registry.json and
<user-state-dir>/registry.json), verifies every live pin, and renders
per-scope tables plus pending staged drafts with a three-way drift state
(pending / live-drifted-too / staged-missing / new). A retired tool (revoked
via `toolfab revoke`) is reported distinctly from draft — it was live once
and no longer is. A registry that exists but won't parse is reported as a
PARSE ERROR for that scope — the hook fails open on malformed JSON, so the
redirect/tamper block is disarmed until fixed.

Exit 0 when clean; exit 1 if anything is DRIFTED/MISSING or a registry
fails to parse.

toolfab analyze — deterministic mining of the Bash history log

Usage:
  toolfab analyze

Reads .claude/toolfab/history.jsonl, clusters commands by normalized shape,
counts frequency and failures, and names approved replacements. Watched
commands without a replacement are candidates for forging.

The history log can contain inline secrets; every emitted example is
normalized and secret-redacted, and the raw log should never leave the
machine.
```
