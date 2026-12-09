---
"toolfab": patch
---

`toolfab check` now agrees with the hook when a registry path was edited by hand. It ignores a personal tool the hook ignores (for example a bare `foo` instead of `tools/foo`) and says why, counts a personal `./tools/foo` the way the hook does, and prints the same runnable path the hook prints.
