> **Inherited behavior:** This document describes the extracted predecessor implementation as it
> ships today. Invocation hooks, watchlist/`covers` matching, staged/live promotion, and attest-it
> are extraction debt, not governing principles. The [product principles](https://github.com/mike-north/toolfab/blob/main/docs/product-principles.md)
> and [integration guide](https://github.com/mike-north/toolfab/blob/main/docs/integration-guide.md) describe direction and are drafts pending
> maintainer review; the [ecosystem map](https://github.com/mike-north/toolfab/blob/main/AGENTS.md#ecosystem-map) governs ownership.

# Architecture: the extracted plugin

The [concept](concept.md) explains why the plugin offers narrow scripts. This page describes the
current local machinery. The [historical extraction notes](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/README.md) record
its limits and distinguish it from the target model.

## Components and hooks

The [Claude hook manifest](../hooks/claude.json) wires three hooks. The Bash pre-tool gate uses
[`toolfab-gate.sh`](../scripts/toolfab-gate.sh) and
[`toolfab-check.ts`](../src/toolfab-check.ts). It checks recognized committing `approve` and
`revoke` command shapes, registered tool status and hash, and watched commands covered by an
approved tool. A watched command without a covering tool continues to the normal permission flow.
Matching uses inherited command-text heuristics; it is not complete shell parsing.

The [write gate](../scripts/toolfab-write-gate.sh) and
[checker](../src/toolfab-write-check.ts) inspect editing and reading tool payloads for live paths,
self-grants, and raw history reads. The [logger](../scripts/toolfab-log.sh) records bounded project
Bash history for `analyze`. The shared [payload adapter](../hooks/payload-adapter) serves other
hook paths. The Bash gate delegates lookup to the same resolver that reads the registries.
`CLAUDE_TOOLFAB_HOOK=off` disables the hooks,
and internal hook errors fail open. Hook delivery depends on the host; these controls are not a
sandbox, and disabling or bypassing a hook also bypasses its checks.

## Local lifecycle

A draft has a registry entry and a staged file under `.claude/toolfab/staging/` (or the user
scope equivalent). It is not an approved live executable. A pending revision can coexist with the
previous live bytes. The CLI's `approve --dry-run` shows the staged text for a new tool or a diff
for a revision. The human reviews the current draft; the committing invocation reads it again, so
a previous preview does not cryptographically bind changed bytes.

The committing `approve` places the staged bytes, sets mode `0555` and, where available, a BSD
immutable flag, hashes the bytes actually placed, updates the registry pin and status, and adds a
settings grant before clearing staging. `revoke` removes the grant unless another approved entry
in a consulted registry uses it, retires the entry, and removes the live file. These are local operations. A registry entry is retained for a retired tool.

Project scope uses `scripts/use-only-toolfab-to-run/` (older tools: `scripts/agent-tools/`), `.claude/toolfab/registry.json`, and
`.claude/settings.json`; user scope uses `<user-state-dir>/use-only-toolfab-to-run/`, its adjacent registry, and
`~/.claude/settings.json`. Project entries shadow user entries of the same name. The hook's hash
check depends on hook execution and registry state; file mode and optional flags also have host and
permission limits. See the [staged/live design](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/staged-live-split.md) for
historical detail, subject to the extraction notes above.

The apply operations are designed to be repeatable: validation rejects invalid inputs before
placement, placement uses an atomic rename, and a rerun can converge after interruption. An
interruption may leave partial state; a hash mismatch can be detected only when the relevant hook
runs and recognizes the invocation. These limits matter when assessing the three layers: file mode
and optional flags constrain writes on supported hosts; the write hook inspects supported editing
calls; and the invocation hook checks registered pins. None covers every access path.

## Admission and CLI

Project `approve --setup` can scaffold optional attest-it admission and a signer pin. The admission
check is selected only if the recognized gate and suite and signer-pin file are
detected; otherwise promotion skips admission, even after setup. When selected, it
verifies a seal and signer against relevant project content. Synthetic-key and provider tests
do not prove physical presence; the [manual presence procedure](https://github.com/mike-north/toolfab/blob/main/docs/toolfab/manual-tests/attest-it-admission-presence.md)
remains unrun. User scope does not implement the project attest-it admission gate; its
local pin and settings workflow remains.

The [CLI source](https://github.com/mike-north/toolfab/tree/main/packages/toolfab/src/) implements `approve`, `revoke`, `verify`, `lint`,
`list`, and `analyze`; the [committed bundle](../scripts/toolfab.mjs) is built from it. `lint` is a
limited shell assessment stopgap, not the future toolprep assessment. The
[registry schema](../skills/toolfab/references/registry-schema.md) and
[watchlist defaults](../skills/toolfab/references/watchlist-defaults.json) describe the inherited
formats. For setup and the standalone build, see the [README](../README.md).

The future proposal branch and PR, merge approval, registry commit pin, and revert revocation are
not implemented by this local lifecycle.
