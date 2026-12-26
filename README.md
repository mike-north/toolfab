# toolfab

[![npm](https://img.shields.io/npm/v/toolfab)](https://www.npmjs.com/package/toolfab)

toolfab manages small, single-purpose tools for coding agents. The current local
promotion and hash-pin workflow is inherited behavior; it does not implement the
[approval and seal contract](docs/toolfab/approval-contract.md).

Agents often need something narrow, such as "read the review comments on PR 42", but reach for a
broad command to do it: `gh api`, raw `curl`, `aws`, `kubectl`. You don't want to allowlist those
wholesale, so every use costs you a permission prompt. With toolfab the agent proposes a short
script that does exactly that one thing. You read it, approve it in your terminal, and from then
on supported host flows the agent can run it under configured permissions. The current
run command checks its pinned hash, but it does not verify a per-tool seal.

toolfab works with **Claude Code**, **Codex** and **Cursor**. It is early software in the 0.x
series; see [Status](#status). To lint your shell scripts against a policy (allowed commands,
network wrappers, no secrets on the command line), see
[Linting shell scripts against a policy](#linting-shell-scripts-against-a-policy).

## How it works

This describes the extracted implementation, not the target seal contract. Its
hash pins and hooks prevent some accidental changes; they do not establish an
unforgeable approval or guarantee that previewed bytes are promoted. The target
requires an immutable reviewed snapshot and per-tool seals before execution.

1. **Your agent needs something narrow** and would otherwise run a broad command.
2. **It drafts a tool**: a small script in `.claude/toolfab/staging/`, plus an entry in
   `.claude/toolfab/registry.json` describing what the tool does and what it is limited to.
   Drafts are inert: nothing runs them and nothing grants them.
3. **You review and approve it** in your own terminal. `toolfab approve --dry-run` shows you the
   current staged script or diff and the permission it would get; `toolfab approve` installs it at
   `scripts/use-only-toolfab-to-run/<name>`, pins its SHA-256 and adds one allowlist rule for it.
   Hooks provide a best-effort guard for this step.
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

## Quick start in a local repository

From a new empty directory, initialize Git and inspect the empty inventory. No remote is needed.

```sh
git init
npx toolfab list
npx toolfab draft hello --purpose "Print a greeting" --args "<name>" --example "npx toolfab run hello world"
npx toolfab list
```

Replace `.claude/toolfab/staging/hello` with the tool's script, for example:

```bash
#!/usr/bin/env bash
printf '%s\n' "Hello $1"
```

Review and approve the draft, then inspect its approved status and integrity:

```sh
npx toolfab approve scripts/use-only-toolfab-to-run/hello --dry-run
npx toolfab approve scripts/use-only-toolfab-to-run/hello
npx toolfab list
```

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
      "covers": ["gh(_\\w+)?\\s+api\\b.*repos/acme/widgets/pulls/\\d+/comments"],
      "status": "draft",
      "staged": {
        "path": ".claude/toolfab/staging/pr-comments",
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
  --example "npx toolfab run pr-comments 123" \
  --covers 'gh(_\w+)?\s+api\b.*repos/acme/widgets/pulls/\d+/comments'
```

It creates the registry if needed, adds the `draft` entry and writes a skeleton script to
`.claude/toolfab/staging/pr-comments` for you to fill in; re-run it to change any field. Pass the
`--covers` regex with single backslashes, as above: the CLI writes the JSON escaping for you.
`path` is where the approved tool will live; `staged.path` is the draft. The
[plugin skill](plugins/toolfab/skills/toolfab/SKILL.md#forging-a-tool) has a complete example
draft script.

**2. Make sure the broad command is watched.** toolfab only redirects commands on its watchlist.
`gh api` is watched by default, so this example needs nothing more. If your tool replaces a
command that is not watched by default, such as `gh pr list`, add a pattern for it with
`--watch` on that tool's draft (it goes into `.claude/toolfab/config.json`; see
[Pointing the agent at a tool](#pointing-the-agent-at-a-tool)):

```sh
npx toolfab draft sample --example 'npx toolfab run sample --help' --watch '(^|[|&;( ])gh(_\w+)?\s+pr\s+list\b'
```

Check that a command the tool replaces will be redirected:

```sh
npx toolfab check "gh api repos/acme/widgets/pulls/42/comments"
```

It prints which watchlist pattern watches the command, which tool's `covers` match it, and the
result. For a draft it says the command will be redirected once the tool is approved.

**3. Check and review the draft**, in your own terminal:

```sh
npx toolfab lint .claude/toolfab/staging/pr-comments           # ends with PASS
npx toolfab approve scripts/use-only-toolfab-to-run/pr-comments --dry-run  # previews the staged draft and permission
```

`lint` ends with `PASS.`, or `PASS (shellcheck not run).` when shellcheck is not installed.
`approve` takes the tool's **live path** (the `path` in the registry), not the staging path.

**4. Approve it**, after reviewing the dry run:

```sh
npx toolfab approve scripts/use-only-toolfab-to-run/pr-comments
npx toolfab verify                                   # OK       pr-comments ...
```

Approving writes the script to `scripts/use-only-toolfab-to-run/pr-comments` (mode `0555`, plus the immutable
flag on macOS and BSD; on Linux only the mode applies), records its SHA-256
in the registry, marks it `approved`, and adds `Bash(toolfab run pr-comments:*)` to
`.claude/settings.json`. The hook provides a best-effort guard, not proof of human approval. The apply
command rereads the staged file and does not bind it to the preview; changes
between the two commands may be promoted without having been shown. Before approval, `verify` and
`list` show the tool as `draft`.

**5. Commit** `scripts/use-only-toolfab-to-run/`, `.claude/toolfab/registry.json`, `.claude/settings.json`
and, if you have one, `.claude/toolfab/config.json`, so the tool and its approval travel with the
repository and show up in code review. Drafts in `.claude/toolfab/staging/` don't need to be
committed; approving removes them. The command log the agent's history mining reads,
`.claude/toolfab/history.jsonl`, is gitignored automatically.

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

To run it yourself in a terminal, outside an agent session, name the project:

```sh
npx toolfab run --project . pr-comments 42
```

To see what the agent will see without starting a session, feed the plugin's hooks a sample
event from the project root (`<plugin-root>` is the directory your agent host installed the
plugin into, the one containing `scripts/` and `skills/`):

```sh
echo '{"hook_event_name":"SessionStart"}' | node <plugin-root>/scripts/toolfab-inventory.mjs
echo '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"gh api repos/acme/widgets/pulls/42/comments"}}' \
  | bash <plugin-root>/scripts/toolfab-gate.sh
```

The first prints the inventory; the second prints a `deny` decision naming the tool when the
command is watched and covered, and nothing when it would be let through.

To change a tool later, the agent drafts a new version in staging and you approve it the same way;
`--dry-run` then shows a diff. To remove one, run `npx toolfab revoke scripts/use-only-toolfab-to-run/<name>`.

## Pointing the agent at a tool

The `covers` patterns in a registry entry are regular expressions for the broad commands the
tool replaces. When the agent runs a command that matches both a **watched** pattern and an
approved tool's `covers`, toolfab stops the command and tells the agent which tool to use.

`covers` only has an effect on watched commands. The default watchlist covers `gh api`,
`gh graphql`, `curl` and `wget` to non-local hosts, `aws`, `gcloud`, `kubectl` and `op read`. To
watch something else, such as `gh pr list`, run
`npx toolfab draft sample --example 'npx toolfab run sample --help' --watch '(^|[|&;( ])gh(_\w+)?\s+pr\s+list\b'`, or add it in
`.claude/toolfab/config.json` yourself:

```json
{ "watchlist": { "add": ["(^|[|&;( ])gh(_\\w+)?\\s+pr\\s+list\\b"] } }
```

and give the tool a matching `covers` pattern, such as
`"gh(_\\w+)?\\s+pr\\s+list\\b.*acme/widgets"`. The `(_\\w+)?` part also catches wrapper
commands such as `gh_dotcom`. Patterns are JSON strings, so every regex backslash is doubled.

A `covers` pattern is matched against the whole command line, so write it to match the commands
you want redirected. The pattern above only matches commands that name `acme/widgets`; a bare
`gh pr list` run inside the repository would not be redirected. To catch both, use
`"gh(_\\w+)?\\s+pr\\s+list\\b"`, but only if every `gh pr list` in this repository is one the
tool can answer. A `covers` entry can be a plain string, as here, or an object
`{"pattern": "...", "matcherVersion": "1.0.0"}`; both mean the same today. Leave `args` empty (`""`) for a
tool that takes no arguments.

## Project tools and personal tools

| | Project tool | Personal tool |
|---|---|---|
| Script | `scripts/use-only-toolfab-to-run/<name>` | `<user-state-dir>/use-only-toolfab-to-run/<name>` |
| Registry | `.claude/toolfab/registry.json` | `<user-state-dir>/registry.json` |
| Allowlist rule | `.claude/settings.json` | `~/.claude/settings.json` |
| Committed to git | Yes | No |
| Approve with | `npx toolfab approve scripts/use-only-toolfab-to-run/<name>` | `npx toolfab approve <name> --user` |

Use a project tool when it is specific to the repository. Use a personal tool for a helper you
want in every project.

The CLI and plugin hooks share one user state directory (`<user-state-dir>`). If
`XDG_CONFIG_HOME` is an absolute path, toolfab uses its `toolfab` subdirectory.
On Windows, overrides must include an absolute drive path or a UNC share.
The next choice on Windows is `%APPDATA%\toolfab` when it meets that rule.
Otherwise toolfab uses `~/.config/toolfab`. This directory holds personal
registries, configuration, drafts, live scripts, and run files. Command
history is project-scoped.
On native Windows, absolute tool paths always contain characters that need quoting, so
hosts that show direct paths name the tool instead.

If `toolfab check` finds `registry.json` or `config.json` in
`~/.claude/toolfab/`, it prints the active user state directory. Files left
in the old directory act as project files when you work from home. Move
personal files out of that directory, then use `toolfab draft <name> --user --example "npx toolfab run <name> --help"`
and `toolfab approve <name> --user` to approve personal tools in the user
state directory.

## Commands

The CLI, run by you:

| Command | What it does |
|---|---|
| `toolfab approve <path> --dry-run` | Show what approving would install, and the permission it would grant |
| `toolfab approve <path>` | Install a staged draft, pin its hash and allowlist it (human only) |
| `toolfab revoke <path> [--dry-run]` | Remove the allowlist rule and the script, keeping the registry history (human only) |
| `toolfab verify [<path>]` | Check that approved scripts still match their pinned hashes |
| `toolfab show <name> [--json]` | Show invocation details for one tool |
| `toolfab draft <name> [options]` | Create or update a draft: registry entry plus a skeleton script in staging |
| `toolfab check "<command>"` | Say whether the hook would redirect a command, and to which tool |
| `toolfab lint <file>` | Basic checks on a draft: syntax, `shellcheck` when installed, missing shebang |
| `toolfab list [--json]` | Show project and personal tools, draft drift, unregistered files when known, and paths not inspected |
| `toolfab analyze` | Suggest tools worth building from the agent's logged command history |

Add `--user` to `draft`, `approve`, `revoke` and `verify` for personal tools. Agents may run
every command here except the commit runs of `approve` and `revoke`. See the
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
pins and an allowlist rule, verification, revocation, redirects from watched commands, and
history mining.

Planned:

- Change-set approval producing a seal per tool, with terminal review first and a later
  pull request surface. A merge is approval only when it produces seals.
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
