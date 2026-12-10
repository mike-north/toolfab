---
"toolfab": minor
---

`toolfab approve` now grants `Bash(toolfab run <name>:*)` instead of a rule naming the tool's own path, in both scopes. An approved tool runs as `toolfab run <name>`, which checks its hash first, and the same committed rule works on every clone. approve refuses an entry whose `name` `toolfab run` can't take, or that another entry in the same registry shares. In Claude Code, `toolfab check` prints `toolfab run <name>` as the command to run for such a tool. A tool approved by an earlier version keeps its path rule and is still shown by path; approving a revision moves it to the new rule and removes the old one.
