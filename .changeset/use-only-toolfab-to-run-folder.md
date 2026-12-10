---
"toolfab": minor
---

`toolfab draft` now places a new project tool under `scripts/use-only-toolfab-to-run/<name>`, so an agent that lists the folder learns how its tools run. Tools already under `scripts/agent-tools/` keep their path. In Claude Code, the plugin's hook refuses running a tool approved with the `toolfab run <name>` rule by its file path or through `bash`, `sh`, `source`, `.` or `node`, and points to `toolfab run <name>` instead.
