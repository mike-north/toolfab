> **Extraction status:** inherited local lifecycle and hooks remain. The founding
> PR/merge/commit-pin/revert lifecycle is not implemented. Future assessment is
> toolprep's responsibility; bash -n/shellcheck are a stopgap. Invocation matching
> belongs to command-steering. See [extraction boundaries](../../docs/toolfab/README.md).

# toolfab

Guides an agent to **forge narrow, single-purpose, user-approvable scripts**
instead of hand-assembling broad escape-hatch commands (`gh api`, `gh graphql`,
raw `curl`/`wget`, `aws`, `gcloud`, `kubectl`, `op read`). Granting an agent one
of those broadly is uncomfortable; granting it a tiny script that does exactly
one bounded thing is easy — the user proofreads it once and allowlists it
forever. The script *is* the safe, narrow slice of the dangerous command.

This is the general-purpose companion to `github-fleet-tools` (which ships
pre-built GitHub tools): toolfab is the machinery for building your own,
per project or globally for yourself, as the need arises.

## Install

The standalone source lives at `mike-north/toolfab`. For local development,
use Node 24 and pnpm from the repository root:

```bash
pnpm install --frozen-lockfile
pnpm build
node plugins/toolfab/scripts/toolfab.mjs --help
```

Host manifests and hooks live in `plugins/toolfab/`. This extraction does not
install the plugin, modify user registries, or publish a package.

## Quick start: one loop, start to finish

1. **An agent reaches for a broad command.** Nothing covers it yet, so the
   PreToolUse hook lets it pass through untouched to the normal permission
   prompt — watched-but-uncovered commands are never blocked, they just cost
   a manual approval like always:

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
   `scripts/agent-tools/gh-pr-comments`. (A `use-existing-tool` or
   `no-tool-needed` verdict is just as valid an outcome — the curator never
   promotes either way; only a `curated` verdict produces a staging draft.)

4. **The user runs `/toolfab:approve scripts/agent-tools/gh-pr-comments`.**
   It previews first, read-only, via `toolfab.mjs approve --dry-run`:

   ```
   Tool: gh-pr-comments
   Path: scripts/agent-tools/gh-pr-comments
   Computed sha256: ebac191573528f9afbe83bab2bb5c13ca0102d0089044d5865c7fcdc0af188bb
   Permission rule: Bash(scripts/agent-tools/gh-pr-comments:*)
   Already in settings.json: no

   DRY RUN — nothing written; re-run without --dry-run to apply.
   ```

   Once the user has read the script and confirms, the bare command writes:

   ```
   Pinned scripts/agent-tools/gh-pr-comments: status=approved, approvedSha256=ebac191573528f9afbe83bab2bb5c13ca0102d0089044d5865c7fcdc0af188bb
   permissionRule set to: Bash(scripts/agent-tools/gh-pr-comments:*)
   Added rule to .claude/settings.json permissions.allow.
   chmod +x applied to scripts/agent-tools/gh-pr-comments.
   ```

5. **From then on it runs with no prompt.** And the raw command is now
   *covered*: the PreToolUse hook denies it and redirects to the tool instead:

   ```
   A purpose-built, pre-approved tool already covers this. Run `scripts/agent-tools/gh-pr-comments <pr-number>`
   (the approved `gh-pr-comments` tool) instead of a one-off command — Read review comments on a PR in this
   repo. It exists precisely so this narrow operation is allowlisted while the broad command stays gated.
   If it genuinely does not fit, tell the user why and ask them to run the raw command.
   ```

6. **Any edit trips the sha256 pin.** The next invocation of the edited
   script is denied until it's re-approved:

   ```
   `gh-pr-comments` (scripts/agent-tools/gh-pr-comments) has changed since it was approved (sha256 mismatch),
   so its prior approval no longer applies. Have the user re-review the new contents and run
   `/toolfab:approve scripts/agent-tools/gh-pr-comments` to re-pin it.
   ```

## Two scopes

- **Project scope** — repo-specific, committed to git, reviewed in PRs. Script
  at `<repo>/scripts/agent-tools/<name>`, registry at
  `<repo>/.claude/toolfab/registry.json`, grant in
  `<repo>/.claude/settings.json`.
- **User/global scope** — personal, reused across every project, **not**
  committed. Script at `~/.claude/toolfab/tools/<name>`, registry at
  `~/.claude/toolfab/registry.json`, grant in `~/.claude/settings.json`,
  approved via `--user`, invoked by its fully-expanded absolute path. A
  project tool shadows a same-named user tool.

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
- **A PreToolUse hook** — on a watched Bash command it **redirects** to an
  already-approved tool (project or user scope) when one `covers` the command,
  and **hard-blocks** any registered tool that is unapproved or whose contents
  changed since approval (sha256-pinned). Watched-but-uncovered commands pass
  through untouched. Watchlist and `covers` patterns account for wrapper
  binaries too — e.g. `gh(_\w+)?\s+api\b` also matches `gh_dotcom api`, a
  common wrapper that pins `gh` to github.com, so a redirect can't be
  bypassed by invoking through the wrapper's name instead (note the doubled
  backslashes once this lives in JSON: `"gh(_\\w+)?\\s+api\\b"`). See
  `skills/toolfab/references/registry-schema.md`.
- **A PostToolUse hook** — logs Bash usage to a bounded, gitignored
  `history.jsonl` (project-scoped) so usage can be mined for tools worth
  building.
- **Commands** — `/toolfab:analyze` (mine history → propose tool candidates),
  `/toolfab:approve <path>` (proofread-then-allowlist handshake for either
  scope), and `/toolfab:list` (registry status + hash-drift check, both
  scopes). Both `approve` and `list` delegate their privileged, mechanical
  steps — hashing, pinning the registry entry, and granting the permission
  rule — to the deterministic `scripts/toolfab.mjs` CLI (`toolfab approve`) rather than
  doing them freehand.

## Files it uses

Under `<project>/.claude/toolfab/` (see
`skills/toolfab/references/registry-schema.md`):

- `registry.json` — the project's tools and their approval state (commit to
  git).
- `config.json` — optional watchlist overrides (`add`/`remove` patterns).
- `history.jsonl` — the Bash log (generated, gitignored automatically).

Purpose-built project scripts live at `scripts/agent-tools/<name>` and are
approved via `/toolfab:approve`, which runs the bare
`scripts/toolfab.mjs approve <path>` command (add `--dry-run` to preview
first) to pin their sha256 and add `Bash(<path>:*)` to `.claude/settings.json`.

Under `~/.claude/toolfab/` (same registry schema):

- `registry.json` — the user's global tools and their approval state (not
  committed).
- `config.json` — optional watchlist overrides that apply to every project
  (layered under a project's own `config.json`; see
  `skills/toolfab/references/registry-schema.md`).
- `tools/<name>` — the global scripts themselves.

Global scripts are approved via `/toolfab:approve <name>` (which runs
`scripts/toolfab.mjs approve --user`, or `--user --dry-run` to preview) to
pin their sha256 and add `Bash(<absolute-path>:*)` to `~/.claude/settings.json`.

## Escape hatch & posture

Set `CLAUDE_TOOLFAB_HOOK=off` to disable both hooks. The hooks **fail open**
on any internal error — the permission system, not this plugin, is the security
boundary; this is a guidance and redirection layer.

## Harness support

Works on Claude Code, Codex, and Cursor. The hooks accept both the
Bash/`PreToolUse` dialect (Claude, Codex) and the Shell/`preToolUse` dialect
(Cursor), and are built for all three targets via the inherited `aipm` generator from the same source. The extraction preserves
those generated adapters; the standalone build currently rebuilds the CLI only.

## Where this is heading

This README describes inherited local promotion and hash pins. Optional project
attest-it admission is present; real presence guarantees still need the manual
test. The [extracted design references](../../docs/toolfab/README.md) are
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
bash scripts/smoke.sh
```

The CLI itself is `@mike-north/toolfab` (`packages/toolfab/`); the copy at
`scripts/toolfab.mjs` is its committed build — edit the TypeScript source and
run `pnpm --filter @mike-north/toolfab build`, never the bundle directly.

Benchmark the PreToolUse hot path (not wired into CI — perf numbers are
machine-dependent; run it locally when evaluating a change to
`toolfab-gate.sh` or the payload-adapter adoption question for it, see #38):

```bash
bash scripts/bench.sh [iterations]   # default 50 timed runs per case
```

## License

ISC

## API documentation

This plugin exposes agent-facing manifests, skills, hooks and commands, with no
importable TypeScript API. It is exempt from API Extractor and API Documenter.
The separate [CLI package](../../packages/toolfab/README.md) tracks its internal
source modules in an analysis report and generated documentation; it has no public
library entrypoint.
