---
"toolfab": minor
---

Add `toolfab run <name> [args...]`, the entry point approved tools run through. It finds the tool by its registry name in the session's project, then in the user registry, reads the file once, checks the sha256 of those bytes against the pin and hands the same bytes to the interpreter the registry names, so the tool file is never executed and needs no execute bit. The project comes from `TOOLFAB_PROJECT_DIR`, which the plugin's new SessionStart hook exports for Claude Code, or from `--project`; never from the working directory, so changing directory never selects another project's tools. Each run is logged to `runs.jsonl` next to the registry, without its arguments. `toolfab approve` now pins an `interpreter` field from the reviewed shebang, and a tool approved before this change must be approved again before `toolfab run` will run it.
