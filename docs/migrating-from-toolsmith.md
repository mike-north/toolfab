# Migrating from Toolsmith

Toolfab replaced Toolsmith under a new name. The CLI and hooks use their own
state directories. Follow these steps if you have a Toolsmith installation.

## What changes

| | Toolsmith | toolfab |
|---|---|---|
| User state directory | `~/.claude/toolsmith/` | [User state directory](../README.md#project-tools-and-personal-tools) |
| Project registry, config, staging, history | `<repo>/.claude/toolsmith/` | `<repo>/.claude/toolfab/` |
| Hook switch | `CLAUDE_TOOLSMITH_HOOK=off` | `CLAUDE_TOOLFAB_HOOK=off` |
| Commands | `/toolsmith:*` | `/toolfab:*` |

## 1. Install the toolfab plugin

```text
/plugin marketplace add mike-north/toolfab
/plugin install toolfab@toolfab
```

If you manage `enabledPlugins` or `extraKnownMarketplaces` in a settings template or another
managed source, add `toolfab@toolfab` there too, or the next sync disables it.

- **Check:** a new session offers `/toolfab:list`.
- **Way back:** `/plugin uninstall toolfab@toolfab`, and revert any template change.

## 2. Re-draft and approve personal tools

For each personal tool you still use, run
`toolfab draft <name> --user --replaces '<prefix>'` with the leading argv
words of a command the tool replaces. Repeat `--replaces` for additional
prefixes. Put the script in the staging file printed by the command. Preview it with
`toolfab approve <name> --user --dry-run` and install it with
`toolfab approve <name> --user`. Use the same steps for tools from an
earlier toolfab installation at `~/.claude/toolfab/`.

Update any invocation that names the old location. Use `toolfab list` to find
the new path for each tool. Old history files contain verbatim commands and
should be handled as sensitive local data.

## 3. Remove the old plugin and grants

Uninstall Toolsmith and remove it from any managed plugin settings. Once the
new tools are working, remove the permission rules for the old paths from
your host settings. Keep an archive of the old files if you still need them.

## Project repositories

Do this per repository that has a `.claude/toolsmith/` directory.

```sh
mkdir -p .claude/toolfab
git mv .claude/toolsmith/registry.json .claude/toolfab/registry.json
```

- Move staged drafts under `.claude/toolfab/staging/` and update each draft's `staged.path` in the
  registry to match. Project staging must live under `.claude/toolfab/staging/`.
- For each pending draft, run `toolfab draft <name> --replaces '<prefix>'`
  with the leading argv words the tool replaces. This adds the prefix to
  the existing draft. Preview with `toolfab approve <live-path> --dry-run`
  and apply with `toolfab approve <live-path>`. Use the live path printed by
  `draft` for both commands.
- Live tools under `scripts/agent-tools/` and their project grants do not change.
- Leave `.claude/toolsmith/history.jsonl` out of version control, and delete it when no longer
  needed. While Toolsmith is still installed, its logger can recreate it.
- Until a repository's registry moves, toolfab does not pin or redirect its tools, and Toolsmith
  ignores `.claude/toolfab/`.

- **Check:** `toolfab verify` in the repository reports every approved tool `OK`, and `toolfab list`
  shows them.
- **Way back:** `git mv` the files back.

## Verify the result

```sh
toolfab verify --user                      # every approved tool OK, exit 0
toolfab list                               # user and project tools are listed
toolfab approve <draft> --user --dry-run   # pending drafts preview cleanly; nothing is written
```
