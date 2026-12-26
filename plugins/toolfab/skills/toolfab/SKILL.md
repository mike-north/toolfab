---
name: toolfab
description: >-
  Use when about to run — or repeatedly running — a broad, hard-to-allowlist escape-hatch
  command (gh api, gh graphql, raw curl/wget to an API, aws/gcloud/kubectl, op read) to
  do something narrow. Instead of hand-assembling a one-off command that forces a manual
  permission prompt, dispatch the tool-curator agent to answer with an existing tool, a
  native CLI command, or a small single-purpose script staged for the user to proofread
  once and allowlist forever. Covers when dispatch is warranted, the authoring standard
  the curator (and the no-subagent fallback) follows, the registry/approval lifecycle,
  and discovering tools already approved for this project. Triggers on gh api pipelines,
  "just this once" broad commands, recurring jq-over-API wrangling, and permission-prompt
  fatigue. Also the entry point when invoked bare, as /toolfab with no arguments, to
  forge a narrow tool for a described need.
---

# toolfab

Broad commands like `gh api`, raw `curl`, `aws`, or `kubectl` are painful to
allowlist: granting them wholesale hands the agent far more power than any one
task needs, so they stay gated and every use costs a manual approval. The
answer is not to widen the allowlist — it is to **forge a narrow tool**. A
small, single-purpose script that does exactly one bounded thing is something
the user can read once, approve, and never be asked about again. The script
*is* the safe, narrow slice of the dangerous command.

## Before running a watched command

1. **Check the SessionStart inventory first.** It is the primary discovery channel.
   It shows inherited approval status only; pins and host permissions are not verified.
   If there is no inventory in context or it says it was truncated, read
   `.claude/toolfab/registry.json` (project)
   and `<user-state-dir>/registry.json` (user/global). If an
   approved tool in either covers what you need, use it — that is why it
   exists. Run `toolfab show <name>` in Claude Code, or `npx toolfab show <name>`
   on other hosts, for its usage, example, scope, status, and invocation. (The PreToolUse hook will block a watched command and name the
   tool if one covers it, but reach for the tool first rather than getting
   redirected.) A project tool shadows a same-named user tool.
2. **If nothing covers it, dispatch the `tool-curator` agent — don't forge
   inline.** When you can dispatch it, do not apply the rubric, hunt for
   safer alternatives, or author a staging draft yourself; that is the
   curator's job. (When you can't dispatch agents, see "If you cannot
   dispatch agents" at the end of this step.) Hand it a
   **capability brief** — the capability you need, never a command design or
   tool sketch — and go back to your own work in a clean context window. If
   you're blocked right now on the result, ask the user to approve the raw
   command once while the curator works in the background. The curator
   answering "use this existing mechanism, invoked like so" is a **success
   outcome**, not a failed forge — many capabilities are already one flag
   away from something that exists and is safe to allowlist.

   Dispatch prompt (~6 lines):

   > Capability/goal: `<what you need to be able to do, in plain terms>`.
   > Raw command you were about to run: `<the exact command>`. Repo/org
   > context: `<repo, org, any scope constraints>`. Expected frequency:
   > `<one-off / recurring — how often you expect to need this>`.
   >
   > Return one of: **use-existing-tool** (name the approved tool and the
   > exact invocation), **no-tool-needed** (the exact command for a safe,
   > appropriately narrow existing mechanism), or **curated** (a staging draft + draft
   > registry entry — extend, refactor, or forge — or a report-only
   > retirement proposal). You never promote to live; `/toolfab:approve`
   > stays a human step.

   **If you cannot dispatch agents** (for example in Codex, or when you are
   yourself a sub-agent), do the curator's job yourself, in this order:
   1. Look for a safer existing mechanism first: an approved tool in either
      registry, or a narrow native command that is fine to allowlist (for
      example `gh pr list --json number,title` for open PR titles; note that
      `gh pr view` does not return inline review comments). If one fits, use it and stop.
   2. Apply the rubric in `references/authoring-checklist.md` to decide
      whether a new tool is warranted.
   3. Write the staging draft and its `draft` registry entry as described in
      "Forging a tool", then follow "Handing a draft to your operator".

## When invoked with no arguments

Bare `/toolfab` (also `/toolfab:toolfab`) is a forge entry point when no
command is pending. Establish the capability need from the conversation; if
none is evident, ask the user to describe it. If there is no need to forge,
give one visible reply, for example: "Nothing to forge: describe a capability
you need, or run `/toolfab:analyze` to find candidates." Never end silently.

For a described need, check both project and user registries as in
"Before running a watched command". If an approved tool covers it, return its name
and exact invocation. Otherwise dispatch `tool-curator` with a capability brief
using that section's flow. The curator may identify an existing narrow
mechanism; if curation is warranted it authors in staging only. If dispatch is
unavailable, follow the no-subagent fallback in that section. The human reviews
and promotes via `/toolfab:approve`; agents never promote or write live paths.

The rubric and authoring standard remain in `references/authoring-checklist.md`
and "Forging a tool" below. To discover candidates, `/toolfab:analyze` returns
redacted results; use the redacting reader to inspect entries, never the raw log.

## Choosing project vs. user (global) scope

Two scopes coexist:

Resolve `<user-state-dir>` using the
[user state location rule](references/registry-schema.md#user-state-directory).

| | Project scope | User/global scope |
|---|---|---|
| Script location | `<project>/scripts/use-only-toolfab-to-run/<name>` | `<user-state-dir>/use-only-toolfab-to-run/<name>` |
| Registry | `<project>/.claude/toolfab/registry.json` | `<user-state-dir>/registry.json` |
| Settings grant | `<project>/.claude/settings.json` | `~/.claude/settings.json` |
| Permission rule | `Bash(toolfab run <name>:*)` | `Bash(toolfab run <name>:*)` |
| Committed to git? | Yes — reviewed in PRs | No — personal, not committed |
| Approve with | `/toolfab:approve <path>` | `/toolfab:approve <name>` (uses `--user` under the hood) |

Default to **project scope** when the tool is specific to this repo (bakes in
this repo/org, only useful here) — it's reviewable in PRs and travels with the
codebase. Use **user/global scope** when the tool is personal and reused
across many projects (e.g. a `gh`/`aws` helper you'd otherwise recreate in
every repo) — it lives once under `<user-state-dir>/use-only-toolfab-to-run/` and is
approved once, for every project you work in.

In Claude Code, a tool approved with the `Bash(toolfab run <name>:*)` rule
runs as **`toolfab run <name> [args]`**, on its own (not after `cd`, `;` or
`&&`). That rule names exactly that command, and `toolfab run` checks the
file's hash against the approved one before running it, from any folder,
using this session's project. On other hosts, and for tools approved before
the run rule existed, the tool runs by its path. Either way, run the exact
command the toolfab redirect or the session inventory prints.

## Forging a tool

Forging is normally the `tool-curator` agent's job, reached by dispatching it
as above; this section is the shared reference both the curator and the
no-subagent fallback follow.

Follow `references/authoring-checklist.md` (the `references/` paths in this
skill are relative to this skill's directory, `skills/toolfab/` in the plugin). In short: one operation, no
arbitrary-API escape hatch, scope baked in (hardcode the repo/org/method),
validate narrow arguments, stable bare name, `--help`, fail closed.

**Always write to staging, never to the live path.** Put the draft at
`.claude/toolfab/staging/<name>` (project) or
`<user-state-dir>/staging/<name>` (user/global) and add a `draft` entry to
the corresponding registry with a `staged` field pointing at it
(`references/registry-schema.md`). Nothing in staging is executable or known
to steering — iterate there freely. The tool's eventual live location
(`scripts/use-only-toolfab-to-run/<name>` / `<user-state-dir>/use-only-toolfab-to-run/<name>`) is where
`/toolfab:approve` will place it; you never write there directly.

Start the draft with the CLI (how to run `toolfab` is under "Handing a draft
to your operator" below):

```sh
npx toolfab draft pr-comments \
  --purpose "Read the review comments on one pull request in acme/widgets" \
  --args "<pr-number>" --scope "repo:acme/widgets (read-only)" \
  --example "npx toolfab run pr-comments 123" \
  --covers 'gh(_\w+)?\s+api\b.*repos/acme/widgets/pulls/\d+/comments'
```

Each new draft requires `--example` in the form `npx toolfab run <name> [args]`,
followed by plain words, single-quoted strings, or double-quoted strings without `$`, backticks, or backslashes. Exclamation marks, control characters, expansions, substitutions, redirections, and operators are not accepted.

It creates the registry if needed, writes the draft entry, and puts a skeleton
script at `.claude/toolfab/staging/pr-comments` (it never overwrites an
existing staged script). Add `--user` for a personal tool. Re-run it with any
flag to change that field; `--covers` may be repeated and replaces the list.
If the command your tool replaces is not on the watchlist (for example
`gh pr list`), add `--watch '<regex>'` too; `toolfab check` tells you.
Pass regexes with single backslashes; the CLI does the JSON escaping. For an
approved tool, `toolfab draft <name>` (with no metadata flags) copies the live
script into staging so you can revise it; an approved tool's purpose, args,
scope, example and covers take effect immediately, so draft refuses to change them.

The entry it writes looks like this; you can also add it by hand to the
`tools` array of `.claude/toolfab/registry.json`, creating the file as
`{"version": 1, "tools": []}` if it does not exist yet:

```json
{
  "name": "pr-comments",
  "path": "scripts/use-only-toolfab-to-run/pr-comments",
  "purpose": "Read the review comments on one pull request in acme/widgets",
  "args": "<pr-number>",
  "scope": "repo:acme/widgets (read-only)",
  "covers": ["gh(_\\w+)?\\s+api\\b.*repos/acme/widgets/pulls/\\d+/comments"],
  "status": "draft",
  "staged": { "path": ".claude/toolfab/staging/pr-comments", "note": "new tool", "since": "2026-01-01T00:00:00Z" }
}
```

A draft script in that shape:

```bash
#!/usr/bin/env bash
# pr-comments: read the review comments on one pull request in acme/widgets.
set -euo pipefail

usage() { echo "usage: pr-comments <pr-number>" >&2; }
if [[ "${1:-}" == "--help" ]]; then usage; exit 0; fi
if [[ $# -ne 1 || ! "$1" =~ ^[1-9][0-9]*$ ]]; then usage; exit 2; fi

gh api --method GET --paginate "repos/acme/widgets/pulls/$1/comments" \
  --jq '.[] | {user: .user.login, path, line, body}'
```

The repository is fixed, the one argument is validated, the call is read-only
and every page is returned.

`path` is the live location, `staged.path` the draft. `staged.since` is when
you wrote the draft (ISO 8601, UTC). Replace `acme/widgets`, the endpoint and
the names with the real ones for your task; don't copy the example blindly. Use `"args": ""` for a
tool that takes no arguments. `covers` patterns only take effect for commands
on the watchlist (`references/watchlist-defaults.json`: `gh api`,
`gh graphql`, `curl`, `wget`, `aws`, `gcloud`, `kubectl`, `op read`); to
redirect another command, such as `gh pr list`, the project adds a pattern to
`.claude/toolfab/config.json` under `watchlist.add`
(`references/registry-schema.md`).

## Handing a draft to your operator

Before you ask for approval, run these from the project root and fix anything
they report. `toolfab` here is the toolfab CLI, which you can run two ways;
both are the same program and print the same results:

- `npx toolfab` (the npm package; needs Node.js 22.18 or later and network
  access the first time), or
- `node <plugin-root>/scripts/toolfab.mjs`, the copy inside this plugin.
  `<plugin-root>` is the directory that contains this skill's `skills/`
  folder; hooks and commands see it as `${CLAUDE_PLUGIN_ROOT}`, but your shell
  may not have that variable set.

`toolfab --version` prints the CLI version. The plugin is versioned
separately, so the two numbers differ; that is expected.

1. `toolfab lint .claude/toolfab/staging/<name>`: must end with `PASS.` or
   `PASS (shellcheck not run).`
2. `toolfab approve scripts/use-only-toolfab-to-run/<name> --dry-run`: must report
   `DRY RUN — nothing written`, and shows the current staged draft or diff. Its
   closing hint to re-run without `--dry-run` is for the operator, not you.
3. `toolfab list`: the tool appears as a pending draft.
4. `toolfab check "<a command the tool replaces>"`: must say `Watched: yes`
   and list your tool under `Covered by`, with a result saying it will
   redirect once approved. If it says `Watched: no`, add a watchlist pattern
   with `toolfab draft <name> --example 'npx toolfab run <name> --help' --watch '<regex>'` (it writes `watchlist.add`
   in `.claude/toolfab/config.json`) and run `check` again. Mention the new
   watchlist pattern to the operator; it belongs in the commit.

Never run `toolfab approve` without `--dry-run`; the hook denies it, and it is
the operator's decision. Then send the operator a short message with: what the
tool does and what it is limited to, the draft's path, and the exact commands
to run in their own terminal from the project root:

```sh
npx toolfab approve scripts/use-only-toolfab-to-run/<name> --dry-run   # read it first
npx toolfab approve scripts/use-only-toolfab-to-run/<name>             # then approve
```

For a personal tool use `npx toolfab approve <name> --user` instead.

A message in this shape works:

> I drafted `pr-comments`, a tool that reads the review comments on one pull
> request in acme/widgets (read-only, GET only, takes a PR number). It would
> replace `gh api repos/acme/widgets/pulls/<n>/comments`, so I won't need
> broad `gh api` access. Draft: `.claude/toolfab/staging/pr-comments`.
> `toolfab lint` passes. To review and approve it, run from the project root:
> `npx toolfab approve scripts/use-only-toolfab-to-run/pr-comments --dry-run`, then
> `npx toolfab approve scripts/use-only-toolfab-to-run/pr-comments`, and
> `npx toolfab verify` to confirm, then commit `scripts/use-only-toolfab-to-run/`,
> `.claude/toolfab/registry.json` and `.claude/settings.json`. (The CLI needs
> Node.js 22.18 or later.)

If `toolfab lint` says a check was not run (for example `PASS (shellcheck not
run).`), say so in the message. Drafts in `.claude/toolfab/staging/` don't need
to be committed; approval removes them. Don't gitignore `.claude/toolfab/`:
`registry.json` and `config.json` belong in the repository.

You can smoke-test the draft before handing it over by running it with
`bash .claude/toolfab/staging/<name>` and a stub of the command it wraps
first on `PATH`, so that it makes no real calls.

## The staged/live split and the approval lifecycle

Every tool exists in one of three states — staged (draft, inert, agent-
writable), live (registered, `0555` + immutable-flagged, agent-unwritable),
or retired. See
[`docs/toolfab/staged-live-split.md`](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/staged-live-split.md)
for the full design, including the write-denial mechanism's honest limits.

`draft` (staged) → user proofreads the exact staged contents →
`/toolfab:approve <path>` → the deterministic `scripts/toolfab.mjs` CLI
tool **promotes** the staged draft to live as an atomic apply manifest: place
the bytes → set `0555` + the BSD immutable flag (`uchg`, where available) →
recompute the sha256 from the bytes actually placed (never trusted from the
staging draft) → pin it as `approvedSha256` → flip `status` to `approved` →
grant exactly one `Bash(toolfab run <name>:*)` rule in `.claude/settings.json` → clear the
entry's `staged` field → remove the staging file. For a user/global tool, the
same command runs `toolfab approve --user`, reading/writing
`<user-state-dir>/registry.json` and `~/.claude/settings.json` instead, and
grants the same `Bash(toolfab run <name>:*)` rule there. From then on, in
Claude Code, `toolfab run <name>` runs the tool without a prompt; elsewhere,
use the command the redirect or session inventory prints.
The agent never freehands the hash computation, the registry pin, or the
permission grant — `/toolfab:approve` runs the deterministic tool with
`--dry-run` first (no writes), showing a diff against current live for a
revision or the full text for a new tool. The user reviews it before anything
is written, then runs the bare command (no flag) to promote only after explicit
confirmation. Apply rereads staging and is not bound to the preview; changes
between the two commands may be promoted without being shown.

**Revising an already-approved tool never touches live.** Author the revision
into the same staging location and repeat the approval handshake — the
previous live version keeps serving every invocation while the revision is
pending, so there is no lockout waiting on re-approval. Any drift between a
live file's bytes and its pinned hash (which should only ever happen via
promotion) blocks the tool until it is re-approved. **Never** add the
permission rule yourself, write directly to a live path, or ask the user to
widen the allowlist — `/toolfab:approve` is the only sanctioned path into
live, because it couples the allowlist grant to a specific reviewed,
content-addressed script version, in either scope.

**Retiring a tool that's no longer wanted** is `toolfab revoke <path>` (via
the `/toolfab:approve` command's revoke ceremony) — the symmetric inverse
of promotion. It removes the permission rule first unless another approved entry
in a consulted registry uses it, then de-registers and marks the entry `retired`,
then removes the live file. Same
human-confirmed ceremony as promotion; same fail-closed, idempotent
apply-manifest discipline. The registry entry is kept, not deleted — a
retired tool's history stays auditable.

## Discovering what to build

The PostToolUse hook logs Bash usage to `.claude/toolfab/history.jsonl`. Run
`/toolfab:analyze` to mine it: it clusters repeated or pipeline-heavy watched
commands and proposes concrete tool candidates (name, purpose, `covers`
patterns, a script sketch) against the rubric. It *proposes* — it never creates
or approves anything silently. `/toolfab:list` shows both the project and
user registries and flags any approved tool whose file drifted from its
pinned hash.

## How the hooks behave (so redirects aren't surprising)

- **PreToolUse** denies a watched command only when an **approved** tool's
  `covers` pattern matches it, whether that tool is project- or user-scoped;
  watched-but-uncovered commands pass through to the normal permission flow.
  It also denies running any registered tool that is unapproved or whose
  contents changed since approval. If a project and a user tool share a
  `name`, the project tool governs.
- **PostToolUse** appends a compact log line per Bash call (gitignored, bounded).
- Both honor `CLAUDE_TOOLFAB_HOOK=off` as a full escape hatch, and fail open
  on any internal error — the permission system, not this plugin, is the
  security boundary.

## References

- [Concept](https://github.com/mike-north/toolfab/blob/main/docs/concept.md) — the inherited approach to narrow tools.
- [Architecture](https://github.com/mike-north/toolfab/blob/main/docs/architecture.md) — the extracted lifecycle, hooks, and limits.

- `references/authoring-checklist.md` — the rubric and the script authoring standard.
- `references/registry-schema.md` — `registry.json` (including the staging namespace and `staged` fields), `config.json`, `history.jsonl` schemas, and the recommended harness deny-rule set.
- `references/watchlist-defaults.json` — shipped watched-command patterns and rationale.
- [`docs/toolfab/staged-live-split.md`](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/staged-live-split.md) — the staged/live split design: write-denial mechanism and its honest limits, the promotion apply manifest, rollout.
