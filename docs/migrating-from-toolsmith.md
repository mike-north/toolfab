# Migrating from Toolsmith

toolfab replaced the Toolsmith plugin under a new name. It is a hard rename: neither the hooks nor
the CLI read any Toolsmith location, and there is no `migrate` command, alias or fallback. If you
have Toolsmith installed, follow this one-time procedure to move your approved tools across without
re-approving them. If you never installed Toolsmith, skip this page.

## What changes

| | Toolsmith | toolfab |
|---|---|---|
| User registry, config, live tools, staging, history | `~/.claude/toolsmith/` | `~/.claude/toolfab/` |
| Project registry, config, staging, history | `<repo>/.claude/toolsmith/` | `<repo>/.claude/toolfab/` |
| User grant | `Bash(<home>/.claude/toolsmith/tools/<name>:*)` | `Bash(<home>/.claude/toolfab/tools/<name>:*)` |
| Hook switch | `CLAUDE_TOOLSMITH_HOOK=off` | `CLAUDE_TOOLFAB_HOOK=off` |
| Commands | `/toolsmith:*` | `/toolfab:*` |

The registry format is unchanged. Every field keeps its meaning, user tool `path` values stay
`tools/<name>`, and `approvedSha256` pins stay valid when the script bytes are copied unchanged.
Only the absolute prefix of user-scope `permissionRule` values changes. Project live tools under
`scripts/agent-tools/` and their grants do not move.

Until the state moves, `toolfab verify --user` reports `no registry found` and `toolfab list` shows
no user tools: toolfab neither pins nor redirects your existing tools. Toolsmith in turn ignores
`.claude/toolfab/`. The order below keeps every tool usable while both sit side by side.

Do each step in order. Each has a check and a way back. Do steps 2 and 3 in the same sitting.

## 1. Install the toolfab plugin

```text
/plugin marketplace add mike-north/toolfab
/plugin install toolfab@toolfab
```

If you manage `enabledPlugins` or `extraKnownMarketplaces` in a settings template or another
managed source, add `toolfab@toolfab` there too, or the next sync disables it.

- **Check:** a new session offers `/toolfab:list`.
- **Way back:** `/plugin uninstall toolfab@toolfab`, and revert any template change.

## 2. Copy user state

Copy; do not move. The old directory stays as it is until step 7.

- `tools/` and `staging/`, with `cp -p` so each script keeps its mode and file flags. Approved tools
  are read-only and, on macOS, carry the `uchg` flag; `cp -p` preserves both, and a plain `cp`
  would not.
- `config.json`.
- `registry.json`, with only the `permissionRule` prefix rewritten from `…/.claude/toolsmith/tools/`
  to `…/.claude/toolfab/tools/`. Abort if any rule has a different prefix.
- **Not** `history.jsonl`. It holds the verbatim commands your agents ran and can contain secrets;
  toolfab starts a fresh history instead. Decide separately what to do with the old file (step 7).
- Not backups or other leftovers in the old directory.

A worked example, assuming `jq` is available. Save it as a script and run it with `bash`, rather than pasting it into an interactive shell, because it sets `errexit` and exits on error:

```sh
set -euo pipefail
old="$HOME/.claude/toolsmith"
new="$HOME/.claude/toolfab"
old_prefix="Bash($HOME/.claude/toolsmith/tools/"
new_prefix="Bash($HOME/.claude/toolfab/tools/"

[ -f "$old/registry.json" ] || { echo "no registry at $old" >&2; exit 1; }
[ -e "$new" ] && { echo "$new already exists; refusing to overwrite" >&2; exit 1; }

# Rewrite only the permissionRule prefix; any other prefix aborts before anything is written.
new_registry="$(jq --arg o "$old_prefix" --arg n "$new_prefix" '
  .tools |= map(
    if . != null and (.permissionRule | type) == "string" then
      if (.permissionRule | startswith($o))
      then .permissionRule = $n + (.permissionRule | ltrimstr($o))
      else error("unexpected permissionRule: \(.permissionRule)") end
    else . end)' "$old/registry.json")"

# Build in a temporary directory, then rename it into place.
tmp="$(mktemp -d "$HOME/.claude/.toolfab-migrate.XXXXXX")"
mkdir "$tmp/tools" "$tmp/staging"
if compgen -G "$old/tools/*" >/dev/null; then cp -p "$old"/tools/* "$tmp/tools/"; fi
if compgen -G "$old/staging/*" >/dev/null; then cp -p "$old"/staging/* "$tmp/staging/"; fi
if [ -f "$old/config.json" ]; then cp -p "$old/config.json" "$tmp/config.json"; fi
printf '%s\n' "$new_registry" > "$tmp/registry.json"
mv "$tmp" "$new"
```

If the script fails after creating its temporary directory, remove the leftover
`~/.claude/.toolfab-migrate.*` directory before running it again. If flagged (`uchg`) tools were
already copied into it, run `chflags -R nouchg` on it first (macOS), because it cannot be removed
otherwise. The script never writes to the old directory, so nothing else needs undoing.

- **Check:**
  - `toolfab verify --user` exits 0 with every previously approved tool `OK` (drafts are reported as
    drafts).
  - The registries differ only in `permissionRule`:
    `diff <(jq -S 'del(.tools[].permissionRule)' ~/.claude/toolsmith/registry.json) <(jq -S 'del(.tools[].permissionRule)' ~/.claude/toolfab/registry.json)` prints nothing.
  - On macOS, `ls -lO ~/.claude/toolfab/tools` still shows `uchg` on approved tools.
- **Way back:** nothing in the old directory was touched. Remove the new one:
  `chflags -R nouchg ~/.claude/toolfab` (macOS), then delete `~/.claude/toolfab`.
- **Until step 3:** a covered raw command is now denied with a message naming the new tool path,
  which is not granted yet. Keep this window short. Do not approve or revoke any user tool until
  step 6 is done, or the two registries diverge.

## 3. Add the new grants, keeping the old ones

In the `permissions.allow` list of `~/.claude/settings.json` (or whichever file manages it), add one
rule per approved tool, exactly the rewritten `permissionRule` values from the new registry. Leave
the Toolsmith rules in place for now. Grant only after step 2: a rule for a path that does not exist
yet would let anything that later lands there run without a prompt.

- **Check:** every approved tool's rule is present.
  `comm -3 <(jq -r '.tools[] | select(.status=="approved") | .permissionRule' ~/.claude/toolfab/registry.json | sort) <(jq -r '.permissions.allow[]' ~/.claude/settings.json | grep -F '/.claude/toolfab/tools/' | sort)`
  prints nothing, and an approved tool runs without a permission prompt in a fresh session.
- **Way back:** remove the added rules.

## 4. Update anything that names the old paths

Search your hooks, agent definitions, rules, memory files and scripts for `.claude/toolsmith` and
`/toolsmith:`, and point them at `~/.claude/toolfab/tools/<name>` and `/toolfab:*`. Agent
definitions that allowlist a tool path in their frontmatter are functional, not just wording. Add
`**/.claude/toolfab/history.jsonl` to your global gitignore next to the Toolsmith entry.

- **Check:** `rg -n -F '.claude/toolsmith' <the places you maintain>` finds nothing.
- **Way back:** revert the edits.

## 5. Remove Toolsmith

Run `/plugin uninstall toolsmith@<marketplace it came from>`. If a managed settings source lists it
in `enabledPlugins`, remove it there in the same sitting so it is not re-added.

- **Check:** a new session has no `/toolsmith:*` commands, and `toolfab verify --user` is still all
  `OK`.
- **Way back:** reinstall Toolsmith from where you got it, and restore its `enabledPlugins` entry.
  Keep a copy of its plugin cache directory beforehand if it is no longer published.

## 6. Remove the old grants

Delete the `…/.claude/toolsmith/tools/…` rules from `permissions.allow`.

- **Check:** `grep -c '/.claude/toolsmith/tools/' ~/.claude/settings.json` prints `0`, and the tools
  you use still run without a prompt.
- **Way back:** re-add the rules. Anything still calling an old path now gets a permission prompt;
  fix it as in step 4.

## 7. Retire the old directory

Rename rather than delete, so a caller still on the old path fails loudly instead of quietly running
an old copy:

```sh
mv ~/.claude/toolsmith ~/.claude/toolsmith.retired
```

A directory holding `uchg` files can be renamed, but its files cannot be removed until you run
`chflags -R nouchg` on it. Delete it when nothing needs it. Its `history.jsonl` still holds verbatim
commands; delete it deliberately rather than leaving it behind.

- **Check:** `ls ~/.claude/toolsmith` fails, and `toolfab verify --user` and `toolfab list` still
  report your tools.
- **Way back:** `mv ~/.claude/toolsmith.retired ~/.claude/toolsmith`.

## Project repositories

Do this per repository that has a `.claude/toolsmith/` directory.

```sh
mkdir -p .claude/toolfab
git mv .claude/toolsmith/registry.json .claude/toolfab/registry.json
git mv .claude/toolsmith/config.json .claude/toolfab/config.json   # if present
```

- Move staged drafts under `.claude/toolfab/staging/` and update each draft's `staged.path` in the
  registry to match. Project staging must live under `.claude/toolfab/staging/`.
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

## What toolfab no longer guards

Once Toolsmith is removed, nothing guards the old locations. The hooks protect only
`~/.claude/toolfab/` and `<repo>/.claude/toolfab/`: they do not pin, redirect or redact anything
under `.claude/toolsmith/`, and the old `history.jsonl` is unprotected wherever it remains. A
renamed old directory is inert, not guarded.
