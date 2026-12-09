---
"toolfab": patch
---

`toolfab approve`, `revoke` and `verify` now find a registry entry whose path was edited by hand into another spelling of the same path, such as `./scripts/agent-tools/foo` or a personal tool's `./tools/foo`. Before, `approve ./tools/foo`, which the hook suggests after a hash mismatch, failed with "no registry entry found". approve rewrites the entry's path to the normalized form its allowlist rule names, and refuses when two entries spell the same path. A personal entry written as a bare `foo`, which the hook ignores, is not matched, and a top-level `./foo` entry is still only found as written, so approve never grants `Bash(foo:*)`, which would also allow any `foo` on PATH.
