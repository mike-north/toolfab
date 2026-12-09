# toolfab

The command-line half of [toolfab](https://github.com/mike-north/toolfab): approve, verify and
revoke the small single-purpose scripts that your coding agent proposes, so that it can run them
without permission prompts.

Most people use it together with the toolfab agent plugin for Claude Code, Codex or Cursor. Start
with the [project README](https://github.com/mike-north/toolfab#readme), which covers installing
the plugin and walks through a first tool.

## Usage

Run it from the root of your project. You need Node.js 24 or later; on an older version it prints a warning and is not supported. Set `TOOLFAB_NO_NODE_WARNING=1` to hide that warning.

```sh
npx toolfab draft <name> --purpose "..." --covers '<regex>'  # start a draft (agent or you)
npx toolfab check "<command>"                              # would the hook redirect it?
npx toolfab approve scripts/agent-tools/<name> --dry-run   # review a staged draft
npx toolfab approve scripts/agent-tools/<name>             # install, pin and allowlist it
npx toolfab verify                                         # check pinned hashes
npx toolfab list                                           # project and personal tools
```

| Command | What it does |
|---|---|
| `toolfab approve <path> [--user] [--dry-run]` | Install a staged draft as a live tool, pin its SHA-256 and add one allowlist rule. Run it yourself, never through an agent. |
| `toolfab revoke <path> [--user] [--dry-run]` | Remove a tool's allowlist rule and script; the registry keeps its history. |
| `toolfab verify [<path>] [--user]` | Check that approved scripts still match their pins. Exits 1 on drift. |
| `toolfab draft <name> [--user] [options]` | Create or update a draft: the registry entry plus a skeleton script in staging. Grants nothing. |
| `toolfab check "<command>"` | Say whether the hook would redirect a command, and to which tool. |
| `toolfab lint <file>` | Basic checks on a draft: syntax, `shellcheck` when installed, missing shebang. |
| `toolfab list` | Project and personal tools with their status and drift. |
| `toolfab analyze` | Suggest tools worth building from the agent's logged command history. |

`toolfab <command> --help` explains each command. The full reference is in
[docs/cli.md](https://github.com/mike-north/toolfab/blob/main/docs/cli.md).

The package is CLI-only and has no importable API.

## License

[MIT](https://github.com/mike-north/toolfab/blob/main/LICENSE)
