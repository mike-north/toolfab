---
"toolfab": patch
---

`toolfab check` and the hook now agree on hand-edited registry entries. Each entry is read independently, and check explains why an entry with an invalid path is skipped. The hook prints a project tool at `./tools/foo` as `tools/foo`, the path its allowlist rule names, and prints string-valued `args`.
