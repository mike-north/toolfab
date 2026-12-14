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
- Approved tools under `scripts/agent-tools/` can keep their live paths. Follow the
  replacement migration below to restore any redirects registered with `covers`.
- Leave `.claude/toolsmith/history.jsonl` out of version control, and delete it when no longer
  needed. While Toolsmith is still installed, its logger can recreate it.
- Until a repository's registry moves, toolfab does not pin or redirect its tools, and Toolsmith
  ignores `.claude/toolfab/`.

- **Way back:** `git mv` the files back.

## Migrate approved `covers` entries

Use this step for migrated registries and for existing toolfab registries
that still contain `covers`. Run `toolfab verify` in each affected project
and `toolfab verify --user` for personal tools. Verification exits 1 and
names any approved tool that still needs `replaces`. The tool can run
while you update it, but its old `covers` rules do not redirect commands.
Verification keeps its normal integrity status (such as `OK`) on standard
output and prints a `Legacy covers is ignored` error on standard error; it
does not print a `MIGRATE` status. A nonempty legacy `covers` field with no
published `replaces` triggers this error, even if a revision is staged.
`toolfab check '<command>'` also exits 1 when either registry contains such
an approval.

Watchlist settings no longer control redirects. Existing `watchlist.add` and
`watchlist.remove` settings still affect history analysis; retain them only
if useful for that report. They cannot substitute for a `replaces` prefix.

For each named tool, use `toolfab draft <name> --replaces '<prefix>'` to
stage the leading argv words of a command it replaces. Repeat `--replaces`
as needed. Add `--user` for a personal tool. The draft copies the current
live script into staging if there is no pending script. Review it with the
approval preview printed by `draft`, then run that approval without
`--dry-run` to publish the prefixes.

## Verify the result

Run the same verification command for each migrated registry and confirm
it exits 0. `toolfab list` shows the project and personal tools. For each
prefix, run `toolfab check '<command the tool replaces>'` and confirm it
reports a redirect to the intended approved tool. Quote the raw command
as one argument. The check exits 1 if an approved `covers` entry in either
registry still needs a published `replaces` declaration.
