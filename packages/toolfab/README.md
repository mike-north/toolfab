> **Extraction status:** inherited local lifecycle and hooks remain. The founding
> PR/merge/commit-pin/revert lifecycle is not implemented. Future assessment is
> toolprep's responsibility; bash -n/shellcheck are a stopgap. Invocation matching
> belongs to command-steering. See [extraction boundaries](../../docs/toolfab/README.md).

# @mike-north/toolfab

Deterministic lifecycle CLI for [toolfab](https://github.com/mike-north/toolfab/tree/main/plugins/toolfab)
purpose-built agent tools — the CLI backbone specified by
[`docs/toolfab/cli-surface.md`](../../docs/toolfab/cli-surface.md).

```
toolfab approve <path> [--user] [--dry-run]   Promote a staged draft to live (human-run commit)
toolfab verify [<path>] [--user]              Read-only integrity check of live hash pins
toolfab lint <file>                           Proposal gate: lint a staged draft
toolfab list                                  Registry inventory + drift, both scopes (markdown)
toolfab analyze                               Mine .claude/toolfab/history.jsonl (markdown)
```

`new`/`modify` are deliberately **not** verbs — authoring a tool draft is
agent file-editing against the toolfab skill's skeleton; the only privileged
step in the lifecycle is `approve`, whose commit run is performed by a human
in their own terminal after reading the `--dry-run` review surface.

## Two distribution shapes, one bundle

- **npm**: `npm i -g @mike-north/toolfab` → the `toolfab` bin
  (`dist/toolfab.mjs`, built on `prepack`).
- **plugin**: the identical bundle is committed at
  `plugins/toolfab/scripts/toolfab.mjs` so a marketplace install of the
  toolfab plugin runs with zero build step and no `node_modules`. A test
  (`tests/dist-sync.test.ts`) keeps the committed copy byte-identical to a
  fresh build from `src/`.

After editing `src/`, run:

```bash
pnpm --filter @mike-north/toolfab build
```

The PreToolUse hook hot path (`toolfab-gate.sh` → `toolfab-check.mjs`) is
deliberately **not** part of this package — it stays a thin shell prefilter +
lean node brain inside the plugin so every Bash call in every project pays
near-zero overhead (see the latency notes in `toolfab-gate.sh`).

## API analysis

This package distributes a CLI only, with no public import entrypoint. Existing
source modules are tracked as internal analysis surfaces in the [analysis report](api-report/toolfab.api.md)
and [generated pages](../../docs/api/toolfab.md). These reports do not make modules
supported package exports. Run `pnpm build:docs` from the repository root after an
intentional signature change, first accepting the report with
`node scripts/check-api.ts --local`. Commit both the report and generated pages.
`pnpm check:api` verifies them without rewriting the reviewed baselines.
