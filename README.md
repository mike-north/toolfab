# toolfab

toolfab manages the lifecycle of tools that agents propose for their own use: how a need is
identified, how a tool is drafted and staged, how a human reviews and approves it, and how the
registry records what was approved. It also carries the agent guidance around that lifecycle, the
skills and instructions by which an agent notices a need, authors a narrow tool and curates its
toolbox.

Instead of granting an agent a broad escape hatch such as `gh api`, raw `curl`, `aws` or
`kubectl`, you let it propose a small script that does one bounded thing. You review that script
once and approve it, and from then on the agent can use it without further prompts.

toolfab does only that. It does not assess tools or decide whether they are ready for unattended
use: assessment and readiness come from toolprep. The design has toolfab call toolprep for results
and a readiness record at proposal time and again to learn that an approved tool has drifted. What
toolfab owns is the submission rules over those results; for example, a proposal with error-level
deterministic results cannot be submitted.
Parsing and analyzing shell belong to sh-ast and sh-analysis, and matching or steering commands as
an agent runs them belongs to command-steering. The [ecosystem map](AGENTS.md#ecosystem-map) states
which layer owns what.

## Status

toolfab is pre-release: no release has been published to npm yet (a placeholder version exists under the name), and releases stay in
the 0.x series. What exists today is the implementation extracted from an earlier plugin, and the
target design is only partly built.

**Works today**

This is the inherited behavior of the extracted implementation: local promotion, hash pins and
invocation hooks. It is not the target design, which replaces local promotion with pull request
approval.

- Staging a drafted tool, previewing it with `--dry-run`, and a human-run promotion that pins the
  script's SHA-256 in a registry and adds a permission grant.
- Verification of those pins, revocation, and registry inventory with drift reporting.
- Mining a project's logged command history for tools worth building.
- A draft check that is a stopgap: `bash -n`, optional shellcheck and text heuristics for shell, and
  syntax parsing for Node scripts.
- Hooks that redirect watched commands to a tool that already covers them, deny a tool whose
  contents changed since approval, and list approved tools when a session starts.

**Target design, not yet built**

- Approval as the merge of a pull request on a toolbox repository, registry pins as commits, and
  revocation as a revert.
- Scaffolding of shell and TypeScript toolbox projects.
- Assessment and readiness records from toolprep, replacing the stopgap check.
- Registering steering rules with command-steering instead of the plugin's own regex matching.

The [product principles](docs/product-principles.md) and the
[user and agent journey](docs/integration-guide.md) describe the target and are drafts under
maintainer review. [Extracted design references](docs/toolfab/README.md) explains how to read the
inherited design documents, which are historical.

## The CLI

The `toolfab` command carries the deterministic steps of the lifecycle:

```text
toolfab approve <path> [--user] [--dry-run]   Promote a staged draft to live
toolfab revoke <path> [--user] [--dry-run]    Retire a live tool
toolfab verify [<path>] [--user]              Check live pins
toolfab lint <file>                           Check a staged draft
toolfab list                                  Show the registry and drift, in both scopes
toolfab analyze                               Mine command history for candidates
```

Committing an approval or a revocation is a human act, run in your own terminal after reading the
`--dry-run` output. Agents may only preview, verify, lint, list and analyze. The package is
CLI-only and exports no library; see the [CLI reference](docs/cli.md).

Until the package is published, run the committed build from a checkout:

```sh
node plugins/toolfab/scripts/toolfab.mjs --help
```

## The agent plugin

[`plugins/toolfab`](plugins/toolfab/README.md) is the agent-facing side: a skill, a `tool-curator`
agent that drafts tools from a capability brief, the `/toolfab:analyze`, `/toolfab:approve` and
`/toolfab:list` commands, and the hooks described above. Its README walks through one loop from a
broad command to an approved tool.

It targets Claude Code, Codex and Cursor, each with its own manifest and hook configuration in the
plugin directory. The Claude Code and Cursor manifests include the skill, the commands, the
`tool-curator` agent and the hooks. The Codex manifest includes the skill, the commands and the
hooks, but no agent.

## Install the plugin

The repository is its own plugin marketplace, named `toolfab`, listing the one plugin `toolfab`.

**Claude Code**

```text
/plugin marketplace add mike-north/toolfab
/plugin install toolfab@toolfab
```

**Codex**

```sh
codex plugin marketplace add mike-north/toolfab
codex plugin add toolfab@toolfab
```

**Cursor** reads `.cursor-plugin/marketplace.json` from the same repository. Add the repository as a
plugin marketplace with `agent plugin marketplace add <git URL of this repository>`, then install
`toolfab` from it.

The plugin version comes from the plugin's own manifest; the marketplace entries carry no version.
If you are moving from the Toolsmith plugin, follow [Migrating from Toolsmith](docs/migrating-from-toolsmith.md).

## Build and check

You need Node.js 24 or later and pnpm; `corepack enable` selects the pinned pnpm version.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
pnpm test
```

## Documentation

- [CLI reference](docs/cli.md)
- [Product principles](docs/product-principles.md)
- [User and agent journey](docs/integration-guide.md)
- [Migrating from Toolsmith](docs/migrating-from-toolsmith.md)
- [Extracted design references](docs/toolfab/README.md)
- [Plugin README](plugins/toolfab/README.md)
- [Contributing](CONTRIBUTING.md), including notes for maintainers
- [Security policy](SECURITY.md)
- [License](LICENSE)
