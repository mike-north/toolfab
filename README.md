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
   `scripts/agent-tools/<name>`, pins its SHA-256 and adds one allowlist rule for it.
   Agents are not allowed to run this step.
4. **The agent uses it** without prompts. Each new session starts with a list of approved tools,
   and if the agent reaches for the broad command anyway, toolfab points it at the tool.
5. **If the approved script changes**, its hash no longer matches and toolfab blocks it until
   you approve the new version.

## Install

You need Node.js 24 or later; earlier versions are not tested.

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
tools.

**2. Use the CLI for the human steps.** The plugin carries its own copy of the CLI, but the
easiest way to run it yourself is from npm. It is the same program (the CLI is versioned 0.1.x;
the plugin has its own 0.9.x version):

```sh
npx toolfab --help
```

Run it from the root of your project: toolfab looks for `.claude/toolfab/` in the current
directory. You can also install it with `npm install --global toolfab` or as a dev dependency.

There is nothing else to set up. toolfab creates `.claude/toolfab/` the first time a tool is
drafted.

## Your first tool

Say your agent keeps reading pull request review comments with `gh api`. In your agent session,
run `/toolfab` and describe the need ("read the review comments on a PR in this repo"), or let the
agent bring it up when it hits the broad command. The agent drafts the tool and tells you what to
run next.

You'll then have two new files:

- `.claude/toolfab/staging/pr-comments`: the draft script.
- `.claude/toolfab/registry.json`: a `draft` entry for it, like this one.

```json
{
  "version": 1,
  "tools": [
    {
      "name": "pr-comments",
      "path": "scripts/agent-tools/pr-comments",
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

If the tool replaces a command that is not watched by default, such as `gh pr list`, add that
command to the watchlist first; see [Pointing the agent at a tool](#pointing-the-agent-at-a-tool).

Review it and approve it, from the project root, in your own terminal:

```sh
npx toolfab lint .claude/toolfab/staging/pr-comments           # basic checks on the draft
npx toolfab approve scripts/agent-tools/pr-comments --dry-run  # read exactly what will be installed
npx toolfab approve scripts/agent-tools/pr-comments            # install, pin and allowlist it
npx toolfab verify                                             # OK  pr-comments ...
```

`staged.note` and `staged.since` (when the draft was written) are optional. If you write a draft
by hand, the README's example and the skill's are the same shape.

Note that `approve` takes the tool's **live path** (the `path` in the registry), not the staging
path. Approving:

- writes the script to `scripts/agent-tools/pr-comments`, read-only;
- records its SHA-256 in the registry and marks it `approved`;
- adds `Bash(scripts/agent-tools/pr-comments:*)` to `.claude/settings.json`.

Commit `scripts/agent-tools/`, `.claude/toolfab/registry.json`, `.claude/settings.json` and, if
you have one, `.claude/toolfab/config.json`, so the tool and its approval travel with the
repository and show up in code review. Drafts in `.claude/toolfab/staging/` don't need to be
committed; approving removes them.

From the next session on, the agent starts with a list of approved tools like this one:

```text
Toolfab inherited approved registry entries (status only; pins and permissions not verified):
pr-comments [project] — Read the review comments on one pull request in acme/widgets; run: scripts/agent-tools/pr-comments <pr-number>
```

and runs `scripts/agent-tools/pr-comments 42` from the project root without a prompt.

To change a tool later, the agent drafts a new version in staging and you approve it the same way;
`--dry-run` then shows a diff. To remove one, run `npx toolfab revoke scripts/agent-tools/<name>`.

## Pointing the agent at a tool

The `covers` patterns in a registry entry are regular expressions for the broad commands the
tool replaces. When the agent runs a command that matches both a **watched** pattern and an
approved tool's `covers`, toolfab stops the command and tells the agent which tool to use.

`covers` only has an effect on watched commands. The default watchlist covers `gh api`,
`gh graphql`, `curl` and `wget` to non-local hosts, `aws`, `gcloud`, `kubectl` and `op read`. To
watch something else, such as `gh pr list`, add it in `.claude/toolfab/config.json`:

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
| Script | `scripts/agent-tools/<name>` | `~/.claude/toolfab/tools/<name>` |
| Registry | `.claude/toolfab/registry.json` | `~/.claude/toolfab/registry.json` |
| Allowlist rule | `.claude/settings.json` | `~/.claude/settings.json` |
| Committed to git | Yes | No |
| Approve with | `npx toolfab approve scripts/agent-tools/<name>` | `npx toolfab approve <name> --user` |

Use a project tool when it is specific to the repository. Use a personal tool for a helper you
want in every project.

## Commands

The CLI, run by you:

| Command | What it does |
|---|---|
| `toolfab approve <path> --dry-run` | Show what approving would install, and the permission it would grant |
| `toolfab approve <path>` | Install a staged draft, pin its hash and allowlist it (human only) |
| `toolfab revoke <path> [--dry-run]` | Remove the allowlist rule and the script, keeping the registry history (human only) |
| `toolfab verify [<path>]` | Check that approved scripts still match their pinned hashes |
| `toolfab lint <file>` | Basic checks on a draft: syntax, `shellcheck` when installed, missing shebang |
| `toolfab list` | Show project and personal tools, their status and any drift |
| `toolfab analyze` | Suggest tools worth building from the agent's logged command history |

Add `--user` to `approve`, `revoke` and `verify` for personal tools. See the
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
[eslint-sh](https://github.com/mike-north/eslint-sh), which lints shell scripts with ESLint. Its
`agent-authored` preset is designed for scripts that agents write and people review, and its
[policy recipe](https://github.com/mike-north/eslint-sh/blob/main/packages/eslint-plugin/docs/policy-recipe.md)
maps common policy statements to configuration.

## Status

toolfab is in the 0.x series, and its interfaces can change between minor versions.

What works today is described above: drafting in staging, approval in your terminal with hash
pins and an allowlist rule, verification, revocation, redirects from watched commands, and
history mining.

Planned:

- Approval as the merge of a pull request on a toolbox repository, instead of a local command.
- Scaffolded toolbox projects for shell and TypeScript tools.
- Reach assessment of drafts (what a tool executes, reads, writes and reaches over the network)
  from [toolprep](https://github.com/mike-north/toolprep), replacing today's basic `lint`.

The plugin and the CLI are versioned separately: the plugin is 0.9.x and the npm CLI is 0.1.x. The
plugin carries the CLI build it was released with.

## Documentation

- [CLI reference](docs/cli.md)
- [Plugin README](plugins/toolfab/README.md): the skill, agent, commands and hooks
- [Migrating from Toolsmith](docs/migrating-from-toolsmith.md)
- [Product principles](docs/product-principles.md) and [user and agent journey](docs/integration-guide.md):
  where toolfab is heading (drafts)
- [Contributing](CONTRIBUTING.md), including how to build from source
- [Security policy](SECURITY.md)

toolfab is one part of a small set of projects for agent-written tools; the
[ecosystem map](AGENTS.md#ecosystem-map) describes how they fit together.

## License

[MIT](LICENSE)
