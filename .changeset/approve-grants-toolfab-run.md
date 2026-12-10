---
"toolfab": minor
---

`toolfab approve` now grants `Bash(toolfab run <name>:*)` instead of a rule naming the tool's own path, in both scopes. An approved tool runs as `toolfab run <name>`, which checks its hash first, and the same committed rule works on every clone. approve refuses an entry whose `name` `toolfab run` can't take. `toolfab check` prints `toolfab run <name>` as the command to run. Rules granted by an earlier approve keep working until revoked.
