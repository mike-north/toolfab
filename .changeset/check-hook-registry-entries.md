---
"toolfab": patch
---

`toolfab check` and the hook now agree on hand-edited registry entries. check reads each entry on its own, as the hook does, so one malformed entry no longer hides every other tool; it skips a tool whose path is not a string and says why; and it reads the project's watchlist config when only the registry file is shared with the user scope. The hook prints a project tool at `./tools/foo` as `tools/foo`, the path its allowlist rule names, so running it no longer prompts, and it no longer prints `args` that are not a string.
