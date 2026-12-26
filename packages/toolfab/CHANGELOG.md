# toolfab

## 0.4.0

### Minor Changes

- [#63](https://github.com/mike-north/toolfab/pull/63) [`1ca5a54`](https://github.com/mike-north/toolfab/commit/1ca5a54fdd572faff929214d9677076683512b91) Thanks [@mike-north-bot](https://github.com/mike-north-bot)! - Provide a versioned JSON inventory.

- [#56](https://github.com/mike-north/toolfab/pull/56) [`969fa43`](https://github.com/mike-north/toolfab/commit/969fa43b25d6995cc52329340ad89396c4801190) Thanks [@mike-north](https://github.com/mike-north)! - Record optional command replacement prefixes with staged drafts and publish them on approval. Preserve approved names, resolve lifecycle targets safely, retain shared grants, and report legacy declarations and bounded usage candidates.

- [#64](https://github.com/mike-north/toolfab/pull/64) [`28703d6`](https://github.com/mike-north/toolfab/commit/28703d6894fc71ca34fe35f58513fa134623a770) Thanks [@mike-north-bot](https://github.com/mike-north-bot)! - Show invocation details for a registered tool and require an example for new drafts.

### Patch Changes

- [#59](https://github.com/mike-north/toolfab/pull/59) [`ce78f94`](https://github.com/mike-north/toolfab/commit/ce78f94a7b5e4d012e42f9b226615ea6205c8f79) Thanks [@mike-north-bot](https://github.com/mike-north-bot)! - Clarify that approval rereads the staged file after the preview.

- [#68](https://github.com/mike-north/toolfab/pull/68) [`0c08b79`](https://github.com/mike-north/toolfab/commit/0c08b79f5ee64f183bd26b9ea8c70a45953258ba) Thanks [@mike-north](https://github.com/mike-north)! - Name the project in the run commands `toolfab list` prints in a plain terminal, where they failed without `--project`.

- [#66](https://github.com/mike-north/toolfab/pull/66) [`e22e4fe`](https://github.com/mike-north/toolfab/commit/e22e4fe66541a247364d725e9733e9ec0831497e) Thanks [@mike-north-bot](https://github.com/mike-north-bot)! - Align inventory with registry selection and show pending draft state.

- [#62](https://github.com/mike-north/toolfab/pull/62) [`1fafe7d`](https://github.com/mike-north/toolfab/commit/1fafe7de733be98c6ff622c13d858a4b8bd364bc) Thanks [@mike-north-bot](https://github.com/mike-north-bot)! - List unregistered files in tool directories.

- [#58](https://github.com/mike-north/toolfab/pull/58) [`0ef139b`](https://github.com/mike-north/toolfab/commit/0ef139b7b8a71a41292b9b721fb7cd7e94224121) Thanks [@mike-north](https://github.com/mike-north)! - Show how to create a tool when the project inventory is empty.

- [#67](https://github.com/mike-north/toolfab/pull/67) [`74b9398`](https://github.com/mike-north/toolfab/commit/74b9398ca6290b061d5ec141885fadd75a672beb) Thanks [@mike-north](https://github.com/mike-north)! - Show `toolfab run <name>` in agent sessions, where the plugin's hook refuses the `npx` form.

- [#64](https://github.com/mike-north/toolfab/pull/64) [`dbbe810`](https://github.com/mike-north/toolfab/commit/dbbe81032b4b6240d11f9c30b6ccce08643d71b4) Thanks [@mike-north-bot](https://github.com/mike-north-bot)! - Keep displayed tool commands runnable for project paths and examples.

- [#65](https://github.com/mike-north/toolfab/pull/65) [`b465894`](https://github.com/mike-north/toolfab/commit/b4658946e5bf99c5bb04f571431c8b04cbc25c7e) Thanks [@mike-north](https://github.com/mike-north)! - Keep list inventories available for special files, inaccessible settings directories, and filenames containing invalid UTF-8. Preserve registered paths with relative project roots and Windows path separators, preserve path bytes in JSON, and report read errors. Render large registries without exceeding the argument limit. Preserve registry inspection errors and use the inspected registry snapshot for selection.

## 0.3.0

### Minor Changes

- [#51](https://github.com/mike-north/toolfab/pull/51) [`ee4acb7`](https://github.com/mike-north/toolfab/commit/ee4acb71b154515b5cd4da423ce6d9e96536717e) Thanks [@mike-north](https://github.com/mike-north)! - `toolfab approve` now grants `Bash(toolfab run <name>:*)` instead of a rule naming the tool's own path, in both scopes. An approved tool runs as `toolfab run <name>`, which checks its hash first, and the same committed rule works on every clone. approve refuses an entry whose `name` `toolfab run` can't take, or that another entry in the same registry shares. In Claude Code, `toolfab check` prints `toolfab run <name>` as the command to run for such a tool. A tool approved by an earlier version keeps its path rule and is still shown by path; approving a revision moves it to the new rule and removes the old one.

- [#54](https://github.com/mike-north/toolfab/pull/54) [`bf574a4`](https://github.com/mike-north/toolfab/commit/bf574a4b2c09a5897d080517f792dc737e9b39ca) Thanks [@mike-north](https://github.com/mike-north)! - Store personal toolfab state in a shared user directory across supported hosts.
  Toolfab uses an absolute `XDG_CONFIG_HOME` first, then an absolute `APPDATA`
  on Windows, and otherwise `~/.config`. It stores state in the `toolfab`
  subdirectory and installs approved personal scripts under `use-only-toolfab-to-run/`.
  Re-draft and approve personal tools from the previous location with `--user`.

- [#48](https://github.com/mike-north/toolfab/pull/48) [`4719a57`](https://github.com/mike-north/toolfab/commit/4719a57e52aa7a487a27308cbf926ef0346813a7) Thanks [@mike-north](https://github.com/mike-north)! - Add `toolfab run <name> [args...]`, the entry point approved tools run through. It finds the tool by its registry name in the session's project, then in the user registry, reads the file once, checks the sha256 of those bytes against the pin, and runs the interpreter the registry names on a read-only private copy of the same bytes, so the tool file is never executed, needs no execute bit, and cannot load code from the current folder by a relative path. The project comes from `TOOLFAB_PROJECT_DIR`, which the plugin's new SessionStart hook exports for Claude Code, or from `--project` outside an agent session; never from the working directory, so changing directory never selects another project's tools. Each run is logged to `runs.jsonl` next to the registry, without its arguments. `toolfab approve` now pins an `interpreter` field from the reviewed shebang, and a tool approved before this change must be approved again before `toolfab run` will run it.

- [#52](https://github.com/mike-north/toolfab/pull/52) [`56ac584`](https://github.com/mike-north/toolfab/commit/56ac584ab4280a258e125c46c6a05f43d5cf2b8a) Thanks [@mike-north](https://github.com/mike-north)! - `toolfab draft` now places a new project tool under `scripts/use-only-toolfab-to-run/<name>`, so an agent that lists the folder learns how its tools run. Tools already under `scripts/agent-tools/` keep their path. In Claude Code, the plugin's hook refuses running a tool approved with the `toolfab run <name>` rule by its file path or through `bash`, `sh`, `source`, `.` or `node`, and points to `toolfab run <name>` instead.

### Patch Changes

- [#45](https://github.com/mike-north/toolfab/pull/45) [`40e70b8`](https://github.com/mike-north/toolfab/commit/40e70b8c63f42edc993bf10c79eaf227988a3dbf) Thanks [@mike-north](https://github.com/mike-north)! - `toolfab approve`, `revoke` and `verify` now find a registry entry whose path was edited by hand into another spelling of the same path, such as `./scripts/agent-tools/foo` or a personal tool's `./tools/foo`. Before, `approve ./tools/foo`, which the hook suggests after a hash mismatch, failed with "no registry entry found". approve rewrites the entry's path to the normalized form its allowlist rule names, and refuses when two entries spell the same path. A personal entry written as a bare `foo`, which the hook ignores, is not matched, and a top-level `./foo` entry is still only found as written, so approve never grants `Bash(foo:*)`, which would also allow any `foo` on PATH.

- [#40](https://github.com/mike-north/toolfab/pull/40) [`639e65f`](https://github.com/mike-north/toolfab/commit/639e65fcb60e15b70155fb4635ccdd2aca70f171) Thanks [@mike-north](https://github.com/mike-north)! - `toolfab check` now agrees with the hook when a registry path was edited by hand. It ignores a personal tool the hook ignores (for example a bare `foo` instead of `tools/foo`) and says why, counts a personal `./tools/foo` the way the hook does, and prints the same runnable path the hook prints.

- [#44](https://github.com/mike-north/toolfab/pull/44) [`b48fd97`](https://github.com/mike-north/toolfab/commit/b48fd97cf94abfbe42ec3ec7a5f31da95a7ebfea) Thanks [@mike-north](https://github.com/mike-north)! - `toolfab check` and the hook now agree on hand-edited registry entries. check reads each entry on its own, as the hook does, so one malformed entry no longer hides every other tool; it skips a tool whose path is not a string and says why; and it reads the project's watchlist config when only the registry file is shared with the user scope. The hook prints a project tool at `./tools/foo` as `tools/foo`, the path its allowlist rule names, so running it no longer prompts, and it no longer prints `args` that are not a string.

- [#41](https://github.com/mike-north/toolfab/pull/41) [`d5f7e4c`](https://github.com/mike-north/toolfab/commit/d5f7e4c29615fbbfb27669c7306f734b10e4c1cc) Thanks [@mike-north](https://github.com/mike-north)! - Support Node.js 22.18 and later. `engines` was `>=24`, so on Node 22 every command printed an "unsupported Node.js" warning; it now runs there without one. Node 22 is supported until its end of life.

## 0.2.0

### Minor Changes

- [#35](https://github.com/mike-north/toolfab/pull/35) [`68a3cd1`](https://github.com/mike-north/toolfab/commit/68a3cd1bcc3abc76753ce3540b8458b4461fe747) Thanks [@mike-north](https://github.com/mike-north)! - Add `toolfab draft <name>`, which creates or updates a draft's registry entry and writes a skeleton script to staging, and `toolfab check "<command>"`, which says whether the hook would redirect a command and to which tool.

### Patch Changes

- [#35](https://github.com/mike-north/toolfab/pull/35) [`648d0dc`](https://github.com/mike-north/toolfab/commit/648d0dc4978918eeab61fcb18e7ddc932b69c2d0) Thanks [@mike-north](https://github.com/mike-north)! - Warn on stderr when the CLI runs on a Node.js version older than 24, the supported minimum.

- [#35](https://github.com/mike-north/toolfab/pull/35) [`5aa8211`](https://github.com/mike-north/toolfab/commit/5aa82118494e88295fc7009b467cc9f496f3a9df) Thanks [@mike-north](https://github.com/mike-north)! - Explain in `toolfab lint` output what the check covers and what it does not, mark a pass as limited when shellcheck or `bash -n` could not run, and name installers for shellcheck on Linux as well as macOS.

- [#35](https://github.com/mike-north/toolfab/pull/35) [`76c73d8`](https://github.com/mike-north/toolfab/commit/76c73d83778746a2ec57afe39582ae6a720a7fd2) Thanks [@mike-north](https://github.com/mike-north)! - Rewrite the package README for people installing the CLI, with working links.

## 0.1.1

### Patch Changes

- [#25](https://github.com/mike-north/toolfab/pull/25) [`bb78343`](https://github.com/mike-north/toolfab/commit/bb783432711a1ee096d64b227b6536287a3d6638) Thanks [@mike-north](https://github.com/mike-north)! - Node.js 24 or later is supported.

- [#31](https://github.com/mike-north/toolfab/pull/31) [`5f46bee`](https://github.com/mike-north/toolfab/commit/5f46bee6602488bfae1434c1ba30202f9caeae16) Thanks [@mike-north](https://github.com/mike-north)! - The package is published as `toolfab`.

- [#23](https://github.com/mike-north/toolfab/pull/23) [`45dde8c`](https://github.com/mike-north/toolfab/commit/45dde8c9f2b98f6876dc458f9965c8212f0a632b) Thanks [@mike-north](https://github.com/mike-north)! - Check proposed Node scripts with Node syntax parsing and reject unsupported interpreters before approval.
