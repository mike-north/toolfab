# Toolfab registry schema

There are two independent registries, same schema, read by the same
**PreToolUse hook** on every candidate Bash command (see the shared-contract
table below):

- **Project registry** — `<project>/.claude/toolfab/registry.json`. Commit
  it to git so approvals are reviewable in PRs.
- **User (global) registry** — `<user-state-dir>/registry.json`. Personal,
  reused across every project, **not** committed.

The hook builds an *effective* tool set from both: all project tools, plus
any user tool whose `name` isn't already defined by a project tool — a
project tool **shadows** a same-named user tool.

## User state directory

Use `$XDG_CONFIG_HOME/toolfab` for `<user-state-dir>` when `XDG_CONFIG_HOME`
is absolute. On Windows, the next choice is `%APPDATA%\toolfab`. Windows
overrides require an absolute drive path or a UNC share. The fallback is
`~/.config/toolfab`.

## The staged/live split

Every tool's on-disk bytes exist in one of three states — see
[`docs/toolfab/staged-live-split.md`](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/staged-live-split.md)
for the full design (write-denial mechanism and its honest limits, the
promotion apply manifest, rollout):

- **Staged** — an agent-authored draft (new tool, or a proposed revision of
  an existing one) under the staging namespace below. Never executable, never
  registered with steering. The hook never reads it.
- **Live** — the registered `path`, unchanged from today. Owner-writable only
  through `/toolfab:approve`'s promotion; otherwise `0555` (r-x, no write)
  and (on macOS/BSD) the `uchg` immutable flag.
- **Retired** — removed from live; the registry entry's `status` becomes
  `retired` (via `toolfab revoke <path>`, the symmetric demotion/
  retirement counterpart to promotion — see below).

**An edit to a live tool never touches live.** The agent always authors into
staging; `/toolfab:approve <path>` is the only path that moves bytes from
staging to live. Promotion places and protects the script, computes its hash,
and writes the execution grant. One registry update publishes the pin and
replacement prefixes and clears `staged`. Staging file cleanup follows
publication. If a write fails before publication, approval attempts to
restore the previous script and grant and leaves the draft available for retry.

### Revoke: demotion/retirement

`toolfab revoke <path>` (`--user` for a user-scope tool) is the symmetric
inverse of promotion (docs/toolfab/staged-live-split.md §Promotion,
"Demotion/retirement"): it retires a tool that is no longer wanted. It runs
as its own safety-ordered apply manifest — deliberately in the opposite
order from promotion, so an exclusive grant is removed before the artifact:

1. Keep the grant if another approved entry still uses it; otherwise remove
   the tool's `permissionRule` from the allowlist.
2. Mark the registry entry `status: "retired"` to withdraw its replacement prefixes.
3. Clear the BSD immutable flag where available (`chflags nouchg` — its
   absence is the same honest platform degradation as promotion's, not an
   error) and remove the live file.

If there is no registry entry for the path at all (a stale grant or
lingering file outlived its entry — manual edit, corruption, a reset
registry), step 2 has nothing to flip; steps 1 and 3 still tear down
whatever standing grant or live file remains, so an explicit `revoke` never
leaves a stale capability behind just because the registry doesn't know
about it.

**Retired entries are kept, not deleted.** Revoke keeps the entry (with its
`approvedSha256` and `permissionRule` intact) so a tool's history stays
auditable — matching
[`docs/toolfab/attest-it-admission.md`](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/attest-it-admission.md)
§"Promotion integration": "Revocation stays human-gated through the same
ceremony; a revoked tool's seal is not deleted... the registry state and
live placement are what change." The live file is removed; a grant remains
when another approved entry still uses it.

Each step is independently idempotent: it inspects the current state and
only acts if something remains to do. Revoking an already-retired tool with
no remaining grant or file, or a path with no registry entry and no orphaned grant/live file, is a clean
no-op (exit 0, nothing written), not an error — but a never-registered path
that still has a stale `settings.json` rule or a lingering live file is
*not* treated as a no-op; those are torn down per steps 1 and 3 above. A
revoke interrupted partway through can be retried. Concurrent revokes can
leave a shared grant behind; retry `toolfab revoke --name <approved-name>`
after both finish, adding `--user` for a personal tool.

### Staging namespace

- **Project scope**: `<projectRoot>/.claude/toolfab/staging/<name>`.
- **User scope**: `<user-state-dir>/staging/<name>`.

A project entry's `staged.path` is project-root-relative and **must** resolve
strictly under `.claude/toolfab/staging/` — validated with the same strict
`normalizePath` rules used for the live `path` field, plus a check that its
first three segments are exactly `.claude`, `toolfab`, `staging`. A user
entry's `staged.path` is relative to `<user-state-dir>/` (e.g.
`staging/<name>`) and validated the same way the live `use-only-toolfab-to-run/<name>` path is,
with `staging` required as the first segment instead of `tools`.

## `registry.json`

```json
{
  "version": 1,
  "tools": [
    {
      "name": "gh-pr-reactions",
      "path": "scripts/use-only-toolfab-to-run/gh-pr-reactions",
      "purpose": "Read emoji reactions on review comments for a PR in this repo",
      "args": "<pr-number>",
      "scope": "repo:mike-north/ai-plugins (read-only)",
      "replaces": [
        "gh api repos/*/pulls/*/comments",
        "gh api repos/*/comments/*/reactions"
      ],
      "status": "approved",
      "approvedSha256": "9f2b…（64 hex chars）",
      "permissionRule": "Bash(toolfab run gh-pr-reactions:*)",
      "staged": {
        "path": ".claude/toolfab/staging/gh-pr-reactions",
        "sha256": "advisory — recomputed at promotion, never trusted",
        "note": "adds a --json flag",
        "replaces": ["gh api repos/*/pulls/*/comments"],
        "since": "2026-07-19T18:00:00Z"
      }
    }
  ]
}
```

A brand-new tool (never yet live) is `status: draft` with only `staged`
populated — no `approvedSha256`/`permissionRule` active yet. `staged` is
**optional**: its absence means there is no pending draft for that entry
(today's semantics, unchanged).

Field reference:

| Field | Meaning |
|---|---|
| `name` | Proposed bare command name. It can differ from the basename of the recorded live path after retirement and re-drafting. |
| `path` | Location of the **live** executable script, relative to the registry's own scope (see the shared-contract table below). Unchanged by promotion — the live location is fixed at registration time. |
| `purpose` | One sentence: what the tool does. Shown to the agent in redirect messages. |
| `args` | Human-readable argument summary (e.g. `<pr-number>`), shown in the suggested call. |
| `scope` | What the tool is bounded to (repo/org/read-only). Documentation for the reviewer. |
| `replaces` | Last approved list of command prefixes. Each lists the leading argv words. A `*` can match inside one nonempty whitespace-free argument. Expansions and unquoted glob operators can supply any text. A command word and a declared word match when they allow a common value. Trailing arguments are allowed. Only approved entries redirect. |
| `status` | `draft` (registered, not yet approved), `approved`, or `retired` (revoked via `toolfab revoke <path>` — see "Revoke: demotion/retirement" above and the design doc's Rollout/Demotion notes). Only `approved` tools redirect; invoking a `draft`/`retired`/unapproved tool is denied. |
| `approvedSha256` | sha256 of the **live** script's bytes, recomputed from the bytes actually placed at promotion time (never trusted from `staged.sha256`) and pinned by `/toolfab:approve`. The hook denies execution if the on-disk live file no longer matches. |
| `interpreter` | `bash` or `node`: what `toolfab run` hands the verified bytes to. Pinned by approve from the reviewed shebang (a script without one is `bash`); `toolfab run` refuses an approved entry without it, or one whose shebang names a different interpreter. |
| `approvedName` | The fixed name `toolfab run` and the hooks use while the approval is active. Revoke and re-draft to change it. |
| `permissionRule` | The exact allowlist rule owned by the approval in the scope's `settings.json`. Null means the entry owns no grant. |
| `staged` (optional) | Present iff a draft is pending promotion. `path` — the staging draft's location (see "Staging namespace" above). `sha256` — advisory only, shown by `/toolfab:list`. Promotion recomputes it from the placed bytes. `note` — one-line agent-authored summary of the change. `since` — ISO 8601 timestamp of the draft. `replaces` — proposed list, installed on promotion. |

Supply at least one `--replaces "<prefix>"` when creating a tool. Use additional
flags for additional prefixes. List independent wrapper binaries explicitly,
for example `gh_dotcom api …` alongside `gh api …`. Shell quoting belongs to
the invocation. Prefix strings are written as whitespace-separated literal
words with `*` as the only wildcard.

Older approved entries without `replaces` remain runnable. They contribute no
prefixes. `toolfab check` identifies those entries and reports any leftover
`covers` data as ignored. Add replacement prefixes with `toolfab draft`
and approve the staged revision.

## The attest-it admission gate (project scope only)

Per [`docs/toolfab/attest-it-admission.md`](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/attest-it-admission.md),
once a project has run
`toolfab approve --setup`, every project-scope promotion additionally requires a valid,
presence-backed [`attest-it`](https://www.npmjs.com/package/attest-it) seal before the apply
manifest runs — a cryptographic human signature over the staged draft's bytes AND its registry
entry's `replaces` (including staged revisions), grants and `permissionRule` (the same content this schema describes above). This is
entirely additive: **no new `registry.json` field exists for it.** The seal is attest-it's own
artifact, not toolfab's — it lives at `.attest-it/seals.yaml`, bound by content fingerprint over
the whole `.claude/toolfab/` tree (registry.json + the staging namespace), so any edit to a
staged script or its registration data voids the seal without toolfab needing to track a
per-entry hash of its own. Two files toolfab DOES own, both under `.attest-it/` (deliberately
outside the sealed `.claude/toolfab/` surface):

- `.attest-it/config.yaml` — the gate (`toolfab-admission`) and suite `approve --setup`
  scaffolds; attest-it's own config format, documented on the attest-it project.
- `.attest-it/toolfab-admission-signer.json` — toolfab's own signer-fingerprint pin
  (`{slug, publicKey, pinnedAt}`), the interim self-enrollment guard while the published
  attest-it CLI has no `verify --base` (attest-it#151; see the design doc's §Trust boundaries).

A project that has never run `approve --setup` is entirely unaffected — promotion behaves exactly
as documented above (today's pin-only ceremony). User scope does not have this gate at all (D-018;
attest-it seals committed project content in a clean tree).

## Project vs. user scope — the shared contract

Both the PreToolUse hook and the `toolfab` CLI agree on this table:

| Concern | Project scope | User scope |
|---|---|---|
| Registry file | `<projectRoot>/.claude/toolfab/registry.json` | `<user-state-dir>/registry.json` |
| Entry `path` field | project-relative, e.g. `scripts/use-only-toolfab-to-run/gh-x` | user-state-relative, e.g. `use-only-toolfab-to-run/gh-x` (relative to `<user-state-dir>/`) |
| Script file resolves to | `<projectRoot>/<path>` | `<user-state-dir>/<path>` (i.e. `<user-state-dir>/use-only-toolfab-to-run/gh-x`) |
| Claude Code settings file | `<projectRoot>/.claude/settings.json` | `<home>/.claude/settings.json` |
| `permissionRule` | `Bash(toolfab run <name>:*)` | `Bash(toolfab run <name>:*)` |
| sha256 | of the script file bytes | of the script file bytes (unchanged) |

`<home>` is `os.homedir()`. A user-scope entry's `path` **must** be under
`use-only-toolfab-to-run/` — it is validated with the same strict `normalizePath` used for
project paths (no `..`, no absolute, safe characters only), plus a check that
its first path segment is exactly `use-only-toolfab-to-run`, so it resolves inside
`<user-state-dir>/use-only-toolfab-to-run/`. New approvals grant
`Bash(toolfab run <name>:*)`; in Claude Code such a tool runs as
`toolfab run <name> [args]`, which checks the file's hash before running it
(on other hosts it runs by the path the redirect or session inventory
prints). The rule names exactly that command, with `toolfab` found on
PATH so a committed project rule works on every clone. A rule naming a
tool's own path (from an older approve) still works until revoked, but new
approvals never write one.

See the [registration reference](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/registration-emission.md)
for hook matching and invocation advice.

## Write denial on live: the harness deny-rule layer

Per docs/toolfab/staged-live-split.md §Write denial, layer 2 (defense in
depth alongside the live file's `0555` + `uchg` mode/flag, layer 1, and the
hook's integrity-pin backstop, layer 3): this layer now **ships as a plugin
hook** — `scripts/toolfab-write-check.mjs`, wired via
`scripts/toolfab-write-gate.sh` on `PreToolUse` for
`Write`/`Edit`/`NotebookEdit` (see `hooks/claude.yaml` and its per-host
mirrors). It denies any of those tools when the resolved target path falls
under a scope's live tool directory:

- project live dir: `<project>/scripts/use-only-toolfab-to-run/`
- user live dir: `<user-state-dir>/use-only-toolfab-to-run/`

For either scope's settings file (`<project>/.claude/settings.json`,
`~/.claude/settings.json`) the check is **content-targeted, not blanket**: an
edit is denied only when it would *introduce* a `Bash(...)` rule pointing at
a toolfab live tool path — the self-grant reserved for `/toolfab:approve`.
All other settings edits (other permissions, hooks, env, plugin config) pass
through untouched, so installing toolfab never makes the harness's main
configuration files uneditable.

The live-dir rule is unconditional — it fires whether or not the project has
a toolfab registry at all, unlike the redirect/hash-pin logic in
`toolfab-check.mjs`. Staging directories (`.claude/toolfab/staging/` and
`<user-state-dir>/staging/`) are deliberately never checked — the agent is
expected to write there constantly; that write activity is exactly what the
split is for. The settings guard does not break the promotion handshake
either: `toolfab-approve.mjs` writes settings via `node:fs`, not the
Write/Edit tools, so it is unaffected by this hook.

Keeping `Bash(chflags:*)`/`Bash(chmod:*)` **out** of the allowlist for live
paths (so flag-stripping falls to a manual ask) remains a recommendation this
plugin does not enforce — that is host-config the plugin doesn't own. As
**optional defense in depth**, a project may additionally add its own
`permissions.deny` rules (Claude Code shape shown, adapt per host):

```json
{
  "permissions": {
    "deny": [
      "Edit(scripts/use-only-toolfab-to-run/**)",
      "Write(scripts/use-only-toolfab-to-run/**)",
      "NotebookEdit(scripts/use-only-toolfab-to-run/**)",
      "Edit(<user-state-dir>/use-only-toolfab-to-run/**)",
      "Write(<user-state-dir>/use-only-toolfab-to-run/**)",
      "NotebookEdit(<user-state-dir>/use-only-toolfab-to-run/**)"
    ]
  }
}
```

Adjust the project-scope glob to match wherever `scripts/use-only-toolfab-to-run/` (or
this repo's chosen live directory) actually lives. Substitute the absolute
user state directory for `<user-state-dir>` in the three user-scope rules.

**Honest limit:** the hook only runs where this plugin's hooks are wired for
a given host and tool. Where it can't fire (an unsupported host, or a tool
outside Write/Edit/NotebookEdit), layer 1 (mode + `uchg`) and layer 3 (the
hook's integrity pin) still hold — this layer only makes the *common*
accidental edit fail earlier and more politely (a clear denial from the
agent's own tool, before ever reaching the filesystem).

## `toolfab run` and the session project

`toolfab run <name> [args...]` runs a tool by the name recorded at approval.
It reads the file once and checks the sha256 of those bytes against
`approvedSha256`. It then writes them, read-only, to a fresh private folder
under `<user-state-dir>/run/` (whose empty `package.json` keeps Node from
taking a module type from your home folder), checks the copy, runs the pinned
`interpreter` on it, and removes it when the tool exits. Bash is the program
the shebang names (`/bin/bash`, or `bash` on PATH for `#!/usr/bin/env
bash`); node is the Node running toolfab. The tool file is never executed
and needs no execute bit. A tool runs as its own main script, and a relative
load relative to the tool, such as `require("./x")` or
`source "$(dirname "$0")/x"`, finds nothing rather than code in the current folder: a tool is one reviewed file. This is
not a sandbox; a process already running as the same user can still write
to the copy. A project entry shadows a user entry of
the same name, whatever its status. `toolfab run` exits with the tool's
status, 126 when it refuses the tool, or 127 when no tool has the name.

The project is the one the session started in, never the working directory:
after `cd ../other-project`, `toolfab run` still uses this session's project
and never runs the other project's tools. Claude Code gives hooks the project
dir but not Bash commands, so the plugin's SessionStart hook exports
`TOOLFAB_PROJECT_DIR` through `CLAUDE_ENV_FILE` into every Bash command of
the session. The PreToolUse hook refuses a command that runs `toolfab run`
anywhere but at the start of a pipeline segment (no `cd`, `;`, `&&`, `||`,
`!`, assignment, `env` or `eval` before it), through `npx`, with quoting it
cannot read, or with `--project`; `toolfab run`
itself refuses `--project` when `TOOLFAB_PROJECT_DIR` is set. When you run a
tool yourself outside an agent session, pass `--project <dir>` before the name.

## `runs.jsonl` (generated, gitignored)

One JSON object per `toolfab run`, kept next to the registry of the tool's
scope: `{ "ts", "name", "scope", "sha256", "argc", "outcome", "exitCode",
"durationMs" }`, where `outcome` is `ran` or `refused`. Arguments are not
recorded, since they can carry secrets. Bounded to ~2000 lines; `toolfab run`
adds `runs.jsonl` to the `.gitignore` next to it.

## `history.jsonl` (generated, gitignored)

The project logger appends one JSON object per Bash call:
`{ "ts", "cwd", "command", "exitCode" }`. Bounded to ~2000 lines. Mined by
`/toolfab:analyze`. The logger writes a `.gitignore` next to it so it is
never committed.

Usage analysis surfaces watched commands without approved replacements even
when they appear only once. For mining, `watchlist.add` and `watchlist.remove`
in the user and project `config.json` files adjust the shipped patterns. Each
layer removes exact pattern strings before adding its own. Project settings
apply after user settings. The watchlist affects only the analysis report.

**Note:** the log stores full command strings verbatim, which can include
inline secrets (e.g. `curl -H "Authorization: Bearer …"`, `op read …`). It is
local and gitignored, but plaintext — treat `.claude/toolfab/` as sensitive
and don't copy the log elsewhere. Recurring secret-bearing commands are exactly
the kind of thing to replace with a narrow, reviewed script.

**Agents never read the log raw.** The PreToolUse hook denies `Read` (and any
write tool) targeting `history.jsonl` and steers to the redacting reader,
`scripts/toolfab-history.mjs [--grep <regex>] [--limit <N>]`. Command history
belongs to projects. The history in the retired user directory stays guarded.
The reader replaces
secret-like spans (provider token formats informed by
[secrets-patterns-db](https://github.com/mazen160/secrets-patterns-db), plus
auth headers, URL credentials, and secret-named env assignments) with
`[REDACTED]` before printing — and applies `--grep` to the redacted text, so
match/no-match can't be used as an oracle to reconstruct a secret.

## Malformed files

Both the hook and `/toolfab:list` treat an unparseable `registry.json` — in either scope — as absent (fail-open), so a JSON syntax
error silently disarms the redirect and tamper block for that scope only (the
other scope is unaffected). `/toolfab:list` surfaces this per scope — if a
registry won't parse it reports a parse error rather than "no tools
registered" for that scope, so fix the JSON to re-arm the hook.
