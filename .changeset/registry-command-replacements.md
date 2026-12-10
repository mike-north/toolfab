---
"toolfab": minor
---

Declare command replacements with repeatable `toolfab draft --replaces` prefixes. Toolfab matches parsed shell arguments and points matching commands to the approved tool. Approval and revocation install and remove the corresponding Codex rules and Claude Code soft denials.

Previously approved tools remain runnable. Use `toolfab check` to find tools that need a replacement declaration, then re-draft and approve them.
