---
"toolfab": minor
---

Declare command replacements with repeatable `toolfab draft --replaces` prefixes. On Claude Code, Cursor, and Codex, Toolfab hooks deny matching shell commands and point agents to the approved replacement.

Previously approved tools remain runnable. Use `toolfab check` to find tools that need a replacement declaration, then re-draft and approve them.
