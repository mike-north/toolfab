---
"toolfab": minor
---

Declare command replacements with repeatable `toolfab draft --replaces` prefixes. On Claude Code, Cursor, and Codex, Toolfab hooks deny matching shell commands and point agents to the approved replacement.

Previously approved tools remain runnable. Run `toolfab verify` for the project registry or `toolfab verify --user` for the personal registry. Verification exits 1 and names approved tools whose legacy `covers` entries still need `replaces`. Re-draft them with `--replaces`, review and approve the staged revisions, then run `toolfab check '<command the tool replaces>'` to confirm each redirect. See the [migration guide](../docs/migrating-from-toolsmith.md#migrate-approved-covers-entries).
