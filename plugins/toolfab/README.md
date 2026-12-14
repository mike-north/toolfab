# toolfab

Guides an agent to **forge narrow, single-purpose, user-approvable scripts**
instead of hand-assembling broad escape-hatch commands (`gh api`, `gh graphql`,
raw `curl`/`wget`, `aws`, `gcloud`, `kubectl`, `op read`). Granting an agent one
of those broadly is uncomfortable; granting it a tiny script that does exactly
one bounded thing is easy — the user can review it and allowlist it for reuse. Its actual scope depends
on its implementation.

Build tools per project, or once for yourself across all your projects. The
[project README](https://github.com/mike-north/toolfab#readme) is the best
place to start; this page describes what the plugin adds to your agent.

## Install

Install the plugin from the `toolfab` marketplace in `mike-north/toolfab`.

In Claude Code:

```text
/plugin marketplace add mike-north/toolfab
/plugin install toolfab@toolfab
```

In Codex:

```sh
codex plugin marketplace add mike-north/toolfab
codex plugin add toolfab@toolfab
```

Cursor installs from the same marketplace; see the
[repository README](https://github.com/mike-north/toolfab#install). If you are moving
from the previous plugin, follow the
[migration guide](https://github.com/mike-north/toolfab/blob/main/docs/migrating-from-toolsmith.md).

### Running the CLI yourself

The approval step is yours to run, in your own terminal, from the root of your project:

```sh
npx toolfab approve scripts/use-only-toolfab-to-run/<name> --dry-run   # preview the current staged draft
npx toolfab approve scripts/use-only-toolfab-to-run/<name>             # install, pin and allowlist it
```

`npx toolfab` runs the [npm package](https://www.npmjs.com/package/toolfab), which is the same
CLI the plugin carries at `scripts/toolfab.mjs`. Inside the agent session,
`/toolfab:approve` prints the exact command for you, using the plugin's own copy
(`<absolute-plugin-root>/scripts/toolfab.mjs`, where `<absolute-plugin-root>` is the directory
your agent host installed the plugin into). Either works.

## Quick start: one loop, start to finish

1. **An agent reaches for a broad command.** Nothing covers it yet, so the
   PreToolUse hook lets it pass through untouched to the normal permission
   flow. A watched command without a covering tool is not redirected by
   this matching rule:

   ```bash
   $ gh api repos/mike-north/ai-plugins/pulls/7/comments | jq '.[] | {user: .user.login, body}'
   ```

2. **The pattern recurs**, so the agent dispatches the `tool-curator` agent
   with a capability brief (what it needs, the raw command, repo context, how
   often) instead of hand-forging inline, and keeps working while the
   curator answers. `/toolfab:analyze` can also mine the logged history and
   propose candidates to dispatch the curator on.

3. **The curator returns a verdict.** Here it's `curated`: nothing existing
   covers this cleanly, and there's no native porcelain shortcut, so it
   forges the draft at `.claude/toolfab/staging/gh-pr-comments` — never the
   live path directly — and a matching `draft` entry in
   `.claude/toolfab/registry.json` recording the eventual live path
   `scripts/use-only-toolfab-to-run/gh-pr-comments`. (A `use-existing-tool` or
   `no-tool-needed` verdict is just as valid an outcome — the curator never
   promotes either way; only a `curated` verdict produces a staging draft.)

4. **The user reviews the draft.** `/toolfab:approve` first runs the CLI
   with `--dry-run`, showing the full staged text for a new tool or a diff
   against live for a revision, along with the proposed grant and staged hash.
   The committing invocation rereads the staged draft: an earlier preview
   does not bind later changes. After reviewing the current draft and grant,
   the human can run the committing command in their own terminal. It places
   the bytes, hashes the placed file, updates the registry, and grants the
   path. Mode `0555` and the BSD immutable flag where available add protection.

5. **The grant can allow subsequent invocations without a prompt.** And the raw command is now
   *covered*: the PreToolUse hook denies it and redirects to the tool instead:

   ```
   A purpose-built, pre-approved tool already covers this. Run `toolfab run gh-pr-comments <pr-number>`
   (the approved `gh-pr-comments` tool) instead of a one-off command — Read review comments on a PR in this
   repo. It exists precisely so this narrow operation is allowlisted while the broad command stays gated.
   If it genuinely does not fit, tell the user why and ask them to run the raw command.
   ```

   (That is Claude Code. Other hosts are shown the tool's path instead.) The
   tool's file sits in a `use-only-toolfab-to-run/` folder, and in Claude Code the
   hook also refuses running it by path or through `bash`, `sh`, `source`,
   `.` or `node`, steering back to `toolfab run`.

6. **A changed script no longer matches its sha256 pin.** When the hook runs
   and recognizes the invocation, it can deny the changed script until re-approval:

   ```
   `gh-pr-comments` (scripts/use-only-toolfab-to-run/gh-pr-comments) has changed since it was approved (sha256 mismatch),
   so its prior approval no longer applies. Have the user re-review the new contents and run
   `/toolfab:approve scripts/use-only-toolfab-to-run/gh-pr-comments` to re-pin it.
   ```

For the rationale and implementation details, see [concept](docs/concept.md) and
[architecture](docs/architecture.md).

## Building from source

To work on the plugin itself, use Node.js 22.18 or later and pnpm from the repository root:

```bash
pnpm install --frozen-lockfile
pnpm build
node plugins/toolfab/scripts/toolfab.mjs --help
```

Building and testing locally does not install the plugin or modify user registries.

## Two scopes

- **Project scope** — repo-specific, committed to git, reviewed in PRs. Script
  at `<repo>/scripts/use-only-toolfab-to-run/<name>`, registry at
  `<repo>/.claude/toolfab/registry.json`, grant in
  `<repo>/.claude/settings.json`.
- **User/global scope** — personal, reused across every project, **not**
  committed. Script at `<user-state-dir>/use-only-toolfab-to-run/<name>`, registry at
  `<user-state-dir>/registry.json`, grant in `~/.claude/settings.json`,
  approved via `--user`. A project tool shadows a same-named user tool.

`<user-state-dir>` is shared across supported hosts. Toolfab
uses `$XDG_CONFIG_HOME/toolfab` when `XDG_CONFIG_HOME` is absolute. On Windows,
the next choice is `%APPDATA%\toolfab`. Windows overrides require an
absolute drive path or a UNC share. Otherwise
it uses `~/.config/toolfab`. Use the same environment settings in each host.

Either way, in Claude Code an approved tool runs as `toolfab run <name> [args]`,
which checks its hash before running it (other hosts, and tools approved
before the run rule, use the path the redirect or session inventory prints). The SessionStart hook adds the plugin's own
`bin/toolfab` to the end of `PATH`, so this works without a global install;
a global install is found first, so keep it current (`toolfab run` needs a
toolfab release that has the `run` verb).

## SessionStart inventory

SessionStart supplies a primary discovery inventory of inherited registry
status. It does not verify pins or host permissions. If the inventory says it was
truncated, inspect the project and user registries for the remaining entries.
Project names shadow matching user names. Approved entries with matching pins and
run guidance appear first, followed by other entries with run guidance, then the
remaining entries. Within each group, project entries precede user entries and
registry order is preserved. Duplicate, shadowed and malformed entries are
marked, and no command is suggested for them. Entries whose identities cannot be
resolved also withhold commands for potentially conflicting entries.

The 8192-byte output cap includes warnings and, for Cursor, JSON framing and
escaping. Displayed fields are cleaned to one line and limited to names: 120 code points,
purposes: 240 code points, argument summaries: 160 code points, and tool paths: 500 code points.
Eligible entries include a command to run: the tool's path (absolute for a user tool) and its
argument summary, if it has one. Warning paths
are first cleaned and limited to 100000 code points; paths longer than 500 code points
retain the first 240 code points and last 257 code points, separated by `...`.
Warnings precede entries. Before adding each entry, the inventory reserves room for
the truncation marker; if the entry and marker would exceed the cap, that entry and
all remaining entries are omitted whole and the marker is appended.

## What it ships

- **A skill** (`toolfab`) — when to dispatch the `tool-curator` agent
  instead of forging inline, how it authors a tool narrowly (one operation,
  no arbitrary-API escape hatch, scope baked in), choosing project vs. user
  scope, the registry/approval lifecycle, and discovering tools already
  approved here.
- **A sub-agent** (`tool-curator`, opus) — given a capability brief, answers
  with an existing approved tool, a native CLI porcelain command, or a
  curated staging draft (extend/refactor/forge, or a report-only retirement
  proposal). It never promotes to live — `/toolfab:approve` stays human.
- **A Bash PreToolUse hook** — on a watched Bash command it **redirects** to an
  already-approved tool (project or user scope) when one `covers` the command,
  and checks recognized invocations of registered tools for approval and hash drift. Watched-but-uncovered commands pass
  through untouched. Watchlist and `covers` patterns account for wrapper
  binaries too — e.g. `gh(_\w+)?\s+api\b` also matches `gh_dotcom api`, a
  common wrapper that pins `gh` to github.com (note the doubled
  backslashes once this lives in JSON: `"gh(_\\w+)?\\s+api\\b"`). See
  `skills/toolfab/references/registry-schema.md`.
- **A write/read PreToolUse hook** — inspects live-tool writes, targeted
  settings self-grants, and raw history reads. Its scope is the supported host
  tool calls, not every way a file can be accessed.
- **A PostToolUse hook** — logs Bash usage to a bounded, gitignored
  `history.jsonl` (project-scoped) so usage can be mined for tools worth
  building.
- **Commands** — `/toolfab:analyze`, `/toolfab:approve`, and `/toolfab:list`
  guide the agent through mining, review, and inventory. The CLI has six verbs:
  `approve` previews or promotes, `revoke` previews or retires, `verify` checks
  pins, `lint` checks a draft with the inherited shell stopgap, `list` reports
  inventory and drift, and `analyze` mines project history. Human-run `revoke`
  removes the grant unless another approved entry in a consulted registry uses it, then retires
  the entry and removes the live file. Both
  approve and revoke provide a `--dry-run` preview.

## Files it uses

Under `<project>/.claude/toolfab/` (see
`skills/toolfab/references/registry-schema.md`):

- `registry.json` — the project's tools and their approval state (commit to
  git).
- `config.json` — optional watchlist overrides (`add`/`remove` patterns).
- `history.jsonl` — the Bash log (generated, gitignored automatically).

Purpose-built project scripts live at `scripts/use-only-toolfab-to-run/<name>`. The
`/toolfab:approve` command runs only the `--dry-run` preview, using
`<absolute-plugin-root>/scripts/toolfab.mjs approve <path> --dry-run`. It gives
the expanded committing command to the human to run in their own terminal:
`<absolute-plugin-root>/scripts/toolfab.mjs approve <path>`. That committing
run pins the sha256 and adds `Bash(toolfab run <name>:*)` to `.claude/settings.json`.

Under `<user-state-dir>/` (same registry schema):

- `registry.json` — the user's global tools and their approval state (not
  committed).
- `config.json` — optional watchlist overrides that apply to every project
  (layered under a project's own `config.json`; see
  `skills/toolfab/references/registry-schema.md`).
- `use-only-toolfab-to-run/<name>` — the global scripts themselves.
- `staging/` — pending drafts and revisions.
- `runs.jsonl` — user-tool run outcomes, and `run/` — private execution copies.

Global scripts are approved via `/toolfab:approve <name>`, which runs only the `--dry-run`
preview, using `<absolute-plugin-root>/scripts/toolfab.mjs approve <name> --user --dry-run`.
It gives the expanded committing command to the human to run in their own terminal:
`<absolute-plugin-root>/scripts/toolfab.mjs approve <name> --user`. That
committing run pins the sha256 and adds `Bash(toolfab run <name>:*)` to
`~/.claude/settings.json`.

## Escape hatch & posture

Set `CLAUDE_TOOLFAB_HOOK=off` to disable all three hooks. The hooks **fail open**
on any internal error — the permission system, not this plugin, is the security
boundary; this is a guidance and redirection layer.

## Harness support

Works on Claude Code, Codex, and Cursor. The hooks accept both the
Bash/`PreToolUse` dialect (Claude, Codex) and the Shell/`preToolUse` dialect
(Cursor), and are built for all three targets via the inherited `aipm` generator from the same source. The extraction preserves
those generated adapters; the standalone build currently rebuilds the CLI only.

## Where this is heading

This page describes the inherited behavior that ships today. Invocation hooks, watchlist and
`covers` matching, staged/live promotion and attest-it are extraction debt that later versions
replace, not governing principles. The
[product principles](https://github.com/mike-north/toolfab/blob/main/docs/product-principles.md)
and [integration guide](https://github.com/mike-north/toolfab/blob/main/docs/integration-guide.md)
describe the direction and are drafts; the
[ecosystem map](https://github.com/mike-north/toolfab/blob/main/AGENTS.md#ecosystem-map) says
which project owns what.


This README describes inherited local promotion and hash pins. Optional project
attest-it admission is present; real presence guarantees still need the manual
test. The [extracted design references](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/README.md) are
historical and do not govern the founding toolbox-project model. PR/merge
approval, registry commit pins, revert revocation, shell and TypeScript toolbox
scaffolding, toolprep assessment and external command-steering registration
remain target contracts.

## Development

Regression tests are vitest suites at the repo root — `pnpm test` runs them
all (`tests/toolfab-hooks.test.ts` for the hook trio,
`packages/toolfab/tests/` for the `toolfab` CLI). A thin bash smoke test
exercises the real hook wiring end to end:

```bash
bash plugins/toolfab/scripts/smoke.sh
```

The CLI itself is `toolfab` (`packages/toolfab/`); the copy at
`scripts/toolfab.mjs` is its committed build — edit the TypeScript source and
run `pnpm --filter toolfab build`, never the bundle directly.

Benchmark the PreToolUse hot path (not wired into CI — perf numbers are
machine-dependent; run it locally when evaluating a change to
`toolfab-gate.sh` or the payload-adapter adoption question for it, see #38):

```bash
bash plugins/toolfab/scripts/bench.sh [iterations]   # default 50 timed runs per case
```

## License

MIT

## API documentation

This plugin exposes agent-facing manifests, skills, hooks and commands, with no
importable TypeScript API. It is exempt from API Extractor and API Documenter.
The separate [CLI package](https://github.com/mike-north/toolfab/blob/main/packages/toolfab/README.md) tracks its internal
source modules in an analysis report and generated documentation; it has no public
library entrypoint.
