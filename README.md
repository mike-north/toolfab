# toolfab

[![npm](https://img.shields.io/npm/v/toolfab)](https://www.npmjs.com/package/toolfab)

Give your coding agent small, single-purpose scripts that you review once, instead of broad
commands that you have to approve every time.

Agents often need something narrow, such as "read the review comments on PR 42", but reach for a
broad command to do it: `gh api`, raw `curl`, `aws`, `kubectl`. You don't want to allowlist those
wholesale, so every use costs you a permission prompt. With toolfab the agent proposes a short
script that does exactly that one thing. You read it, approve it in your terminal, and from then
on the agent runs it without asking. If the script changes after you approve it, toolfab blocks it
until you look again.

toolfab works with **Claude Code**, **Codex** and **Cursor**. It is early software in the 0.x
series; see [Status](#status). To lint your shell scripts against a policy (allowed commands,
network wrappers, no secrets on the command line), see
[Linting shell scripts against a policy](#linting-shell-scripts-against-a-policy).

## How it works

1. **Your agent needs something narrow** and would otherwise run a broad command.
2. **It drafts a tool**: a small script in `.claude/toolfab/staging/`, plus an entry in
   `.claude/toolfab/registry.json` describing what the tool does and what it is limited to.
   Drafts are inert: nothing runs them and nothing grants them.
3. **You review and approve it** in your own terminal. `toolfab approve --dry-run` shows you the
   exact script and the permission it will get; `toolfab approve` installs it at
   `scripts/use-only-toolfab-to-run/<name>`, pins its SHA-256 and adds one allowlist rule for it.
   Agents are not allowed to run this step.
4. **The agent uses it** without prompts. Each new session starts with a list of approved tools,
   and if the agent reaches for the broad command anyway, toolfab points it at the tool.
5. **If the approved script changes**, its hash no longer matches and toolfab blocks it until
   you approve the new version.

## Install

You need Node.js 22.18 or later. On an older Node.js the CLI prints a warning and still runs, but that is not tested or supported.

**1. Install the agent plugin**, which gives your agent the toolfab skill, the slash commands and
the hooks.

Claude Code:

```text
/plugin marketplace add mike-north/toolfab
/plugin install toolfab@toolfab
```

Codex:

```sh
codex plugin marketplace add mike-north/toolfab
codex plugin add toolfab@toolfab
```

Cursor: add this repository as a plugin marketplace with
`agent plugin marketplace add https://github.com/mike-north/toolfab`, then install `toolfab`
from it.

Check that it worked: in a new agent session, `/toolfab:list` answers with your (empty) list of
tools. In Claude Code you can also run `claude plugin list` in a terminal.

**2. Use the CLI for the human steps.** The plugin carries its own copy of the CLI, but the
easiest way to run it yourself is from npm. It is the same program (the CLI and the plugin are
versioned separately, so their version numbers differ):

```sh
npx toolfab --help
```

Run it from the root of your project: toolfab looks for `.claude/toolfab/` in the current
directory. You can also install it with `npm install --global toolfab` or as a dev dependency.

There is nothing else to set up. The agent creates `.claude/toolfab/` when it drafts the first
tool.

## Your first tool

Say your agent keeps reading pull request review comments with `gh api`. Here is the whole loop.
Run every command from the root of your project.

**1. The agent drafts the tool.** In your agent session, run `/toolfab` and describe the need
("read the review comments on a PR in this repo"), or let the agent bring it up when it hits the
broad command. The agent writes two files and tells you what to run next:

- `.claude/toolfab/staging/pr-comments`: the draft script.
- `.claude/toolfab/registry.json`: a `draft` entry for it, like this one.

```json
{
  "version": 1,
  "tools": [
    {
      "name": "pr-comments",
      "path": "scripts/use-only-toolfab-to-run/pr-comments",
      "purpose": "Read the review comments on one pull request in acme/widgets",
      "args": "<pr-number>",
      "scope": "repo:acme/widgets (read-only)",
      "status": "draft",
      "staged": {
        "path": ".claude/toolfab/staging/pr-comments",
        "replaces": ["gh api repos/acme/widgets/pulls/*/comments"],
        "note": "new tool: read PR review comments",
        "since": "2026-01-15T09:30:00Z"
      }
    }
  ]
}
```

To draft a tool yourself, let the CLI write both files and fill in the entry:

```sh
npx toolfab draft pr-comments \
  --purpose "Read the review comments on one pull request in acme/widgets" \
  --args "<pr-number>" --scope "repo:acme/widgets (read-only)" \
  --replaces 'gh api repos/acme/widgets/pulls/*/comments'
```

It creates the registry if needed, adds the `draft` entry and writes a skeleton script to
`.claude/toolfab/staging/pr-comments` for you to fill in. Give each new draft at least one `--replaces` prefix and repeat the
flag for additional prefixes.
`path` is where the approved tool will live; `staged.path` is the draft. The
[plugin skill](plugins/toolfab/skills/toolfab/SKILL.md#forging-a-tool) has a complete example
draft script.

**2. Check the replacement prefix.**

```sh
npx toolfab check "gh api repos/acme/widgets/pulls/42/comments"
```

The output names the matching prefix and tool. A draft match previews the redirect after approval.

**3. Check and review the draft**, in your own terminal:

```sh
npx toolfab lint .claude/toolfab/staging/pr-comments           # ends with PASS
npx toolfab approve scripts/use-only-toolfab-to-run/pr-comments --dry-run  # shows exactly what will be installed
```

`lint` ends with `PASS.`, or `PASS (shellcheck not run).` when shellcheck is not installed.
`approve` takes the tool's **live path** (the `path` in the registry), not the staging path.

**4. Approve it**, if you are happy with what the dry run showed:

```sh
npx toolfab approve scripts/use-only-toolfab-to-run/pr-comments
npx toolfab verify                                   # OK       pr-comments ...
```

Approving writes the script to `scripts/use-only-toolfab-to-run/pr-comments` (mode `0555`, plus the immutable
flag on macOS and BSD; on Linux only the mode applies), records its SHA-256
in the registry, marks it `approved`, and adds `Bash(toolfab run pr-comments:*)` to
`.claude/settings.json`. Agents are not allowed to run this step. Before approval, `verify` and
`list` show the tool as `draft`.

**5. Keep the project registration together.** Track `scripts/use-only-toolfab-to-run/`,
`.claude/toolfab/registry.json`, and `.claude/settings.json`. The plugin hook enforces replacement
prefixes from the registry. Approval removes the staged script.
Toolfab ignores the local Bash history log in Git.

**6. The agent uses it.** From the next session on, the agent starts with a list of approved tools
like this one:

```text
Toolfab inherited approved registry entries (status only; pins and permissions not verified):
pr-comments [project] — Read the review comments on one pull request in acme/widgets; run: toolfab run pr-comments <pr-number>
```

and, in Claude Code, runs `toolfab run pr-comments 42` without a prompt, from any folder (other hosts
run the tool by the path the inventory prints). `toolfab run` checks the
script's SHA-256 against the approved one before running it. The plugin puts its own `toolfab` at the
end of `PATH`, so this works without a global install; a global install is found first. If it
reaches for `gh api repos/acme/widgets/pulls/42/comments` instead, toolfab stops the command and
names the tool.

To see what the agent will see without starting a session, feed the plugin's hooks a sample
event from the project root (`<plugin-root>` is the directory your agent host installed the
plugin into, the one containing `scripts/` and `skills/`):

```sh
echo '{"hook_event_name":"SessionStart"}' | node <plugin-root>/scripts/toolfab-inventory.mjs
echo '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"gh api repos/acme/widgets/pulls/42/comments"}}' \
  | bash <plugin-root>/scripts/toolfab-gate.sh
```

The first prints the inventory; the second prints a `deny` decision naming the tool when the
command matches an approved replacement prefix.

To change a tool later, re-draft it and approve the staged revision.

## Command replacement

An approved tool's `replaces` list defines the leading argv words that trigger a redirect.
The hook matches parsed shell invocations, including separate commands in pipelines and
lists. Extra trailing arguments still match. `*` matches within a single nonempty word
without whitespace, including inside paths such as `repos/*/pulls/*/comments`.
A quoted argument like `"meeting notes.txt"` does not match `*`. For a
runtime word, expansions can supply unknown text and unquoted globs are
compared as patterns without enumerating files.
The command word and the declared word must allow a common value.
Use `toolfab check "<command>"` to confirm a match.

On Claude Code, Cursor, and Codex, the hook denies matching shell commands and
points agents to the approved tool. Claude Code uses `toolfab run <name>` for
approvals that grant that invocation. Cursor and Codex get the tool's path.
See the [registration reference](docs/toolfab/registration-emission.md) for matching limits.

Previously approved entries without `replaces` remain runnable and replace no commands.
If present, leftover `covers` data is ignored. Add the new declaration with
`toolfab draft`, then approve the staged revision. For the PR-comments example:

```sh
toolfab draft pr-comments --replaces 'gh api repos/acme/widgets/pulls/*/comments'
```

The prefix matches `gh api repos/acme/widgets/pulls/42/comments --paginate`.
It does not match `gh api --paginate repos/acme/widgets/pulls/42/comments`
because the option appears between prefix words. Declare a separate prefix
for each argument order you want to redirect.

## Project tools and personal tools

| | Project tool | Personal tool |
|---|---|---|
| Script | `scripts/use-only-toolfab-to-run/<name>` | `<user-state-dir>/use-only-toolfab-to-run/<name>` |
| Registry | `.claude/toolfab/registry.json` | `<user-state-dir>/registry.json` |
| Allowlist rule | `.claude/settings.json` | `~/.claude/settings.json` |
| Committed to git | Yes | No |
| Approve with | `npx toolfab approve scripts/use-only-toolfab-to-run/<name>` | `npx toolfab approve <name> --user` |

Use a project tool when it is specific to the repository. Use a personal tool for a helper you
want in every project. Names are unique within each registry. If both have the
same name, the project entry takes precedence in that project.

The CLI and plugin hooks share one user state directory (`<user-state-dir>`). If
`XDG_CONFIG_HOME` is an absolute path, toolfab uses its `toolfab` subdirectory.
On Windows, overrides must include an absolute drive path or a UNC share.
The next choice on Windows is `%APPDATA%\toolfab` when it meets that rule.
Otherwise toolfab uses `~/.config/toolfab`. This directory holds personal
registries, configuration, drafts, live scripts, and run files. Command
history is project-scoped.
On native Windows, absolute tool paths always contain characters that need quoting, so
hosts that show direct paths name the tool instead.

If `toolfab check` finds `registry.json` in
`~/.claude/toolfab/`, it prints the active user state directory. Files left
in the old directory act as project files when you work from home. Move
personal files out of that directory, then use
`toolfab draft <name> --user --replaces '<prefix>'` and
`toolfab approve <name> --user` to approve personal tools in the user state
directory.

## Commands

The CLI, run by you:

| Command | What it does |
|---|---|
| `toolfab approve <path> --dry-run` | Show what approving would install, and the permission it would grant |
| `toolfab approve <path>` | Install a staged draft, pin its hash and allowlist it (human only) |
| `toolfab revoke <name-or-path> [--user] [--dry-run]` | Retire the entry and remove its script. Remove its `toolfab run` grant unless another approved entry still uses it (human only) |
| `toolfab verify [<path>]` | Check that approved scripts still match their pinned hashes |
| `toolfab draft <name> [options]` | Create or update a draft: registry entry plus a skeleton script in staging |
| `toolfab check "<command>"` | Say whether the hook would redirect a command, and to which tool |
| `toolfab lint <file>` | Basic checks on a draft: syntax, `shellcheck` when installed, missing shebang |
| `toolfab list` | Show project and personal tools, their status and any drift |
| `toolfab analyze` | Suggest tools worth building from the agent's logged command history |

Add `--user` to `draft`, `approve`, `revoke` and `verify` for personal tools. Agents may run
every command here except the commit runs of `approve` and `revoke`. If an
argument could name two different entries, use `--name <name>` to select
the registered name or `./<path>` to select the file. See the
[CLI reference](docs/cli.md).

In your agent session: `/toolfab` drafts a tool for a need you describe, `/toolfab:approve`
previews an approval and gives you the command to run, `/toolfab:list` shows the inventory and
`/toolfab:analyze` suggests candidates. The [plugin README](plugins/toolfab/README.md) describes
the skill, the `tool-curator` agent and the hooks.

To turn the hooks off for a session, set `CLAUDE_TOOLFAB_HOOK=off`. The hooks guide the agent;
your agent host's permission system is still what enforces access.

## Linting shell scripts against a policy

`toolfab lint` is a basic check, not a policy. To enforce rules such as "scripts may only run
these commands", "network calls go through our wrapper" or "no secrets on the command line", use
[eslint-sh](https://github.com/mike-north/eslint-sh), which lints shell scripts with ESLint and
works without toolfab:

```sh
npm install --save-dev eslint eslint-sh
```

Its `agent-authored` preset is designed for scripts that agents write and people review, and its
[policy recipe](https://github.com/mike-north/eslint-sh/blob/main/packages/eslint-plugin/docs/policy-recipe.md)
maps common policy statements to a complete configuration.

## Status

toolfab is in the 0.x series, and its interfaces can change between minor versions.

What works today is described above: drafting in staging, approval in your terminal with hash
pins and an allowlist rule, verification, revocation, redirects from declared replacement prefixes, and
history mining.

Planned:

- Approval as the merge of a pull request on a toolbox repository, instead of a local command.
- Scaffolded toolbox projects for shell and TypeScript tools.
- Reach assessment of drafts (what a tool executes, reads, writes and reaches over the network)
  from [toolprep](https://github.com/mike-north/toolprep), replacing today's basic `lint`.

## Documentation

- [CLI reference](docs/cli.md)
- [Plugin README](plugins/toolfab/README.md): the skill, agent, commands and hooks
- [Migrating from Toolsmith](docs/migrating-from-toolsmith.md)
- [Contributing](CONTRIBUTING.md), including how to build from source and where the design
  documents live
- [Security policy](SECURITY.md)

## License

[MIT](LICENSE)
