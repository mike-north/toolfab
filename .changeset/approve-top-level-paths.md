---
"toolfab": patch
---

`toolfab approve` refuses a project tool at the project root (a path such as `foo` or `./foo`). Its rule would be `Bash(foo:*)`, which also allows any `foo` on PATH to run without a prompt. Move the tool into a directory such as `scripts/agent-tools/` and update its registry path. `revoke` and `verify` still accept such paths, so older grants can be removed.
