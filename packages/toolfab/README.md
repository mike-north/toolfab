# toolfab

The command-line half of [toolfab](https://github.com/mike-north/toolfab): approve, verify and
revoke the small single-purpose scripts that your coding agent proposes, so that it can run them
without permission prompts.

Most people use it together with the toolfab agent plugin for Claude Code, Codex or Cursor. Start
with the [project README](https://github.com/mike-north/toolfab#readme), which covers installing
the plugin and walks through a first tool.

## Usage

Run it from the root of your project. You need Node.js 22.18 or later; on an older version it prints a warning and is not supported.

```sh
npx toolfab draft <name> --purpose "..." --replaces '<prefix>'  # start a draft (agent or you)
npx toolfab check "<command>"                              # would the hook redirect it?
npx toolfab approve scripts/use-only-toolfab-to-run/<name> --dry-run   # review a staged draft
npx toolfab approve scripts/use-only-toolfab-to-run/<name>             # install, pin and allowlist it
npx toolfab verify                                         # check pinned hashes
npx toolfab list                                           # project and personal tools
```

| Command | What it does |
|---|---|
| `toolfab approve <path> [--user] [--dry-run]` | Install a staged draft as a live tool, pin its SHA-256 and add one allowlist rule. Run it yourself, never through an agent. |
| `toolfab revoke <name-or-path> [--user] [--dry-run]` | Retire a tool and remove its script while keeping its registry history. Keep its allowlist rule while another approval uses the same grant. |
| `toolfab verify [<path>] [--user]` | Check approved scripts against their pins. Exits 1 on drift or when an older approval still needs a `replaces` declaration. |
| `toolfab draft <name> [--user] [options]` | Create or update a draft: the registry entry plus a skeleton script in staging. Grants nothing. |
| `toolfab check "<command>"` | Say whether the hook would redirect a command, and to which tool. |
| `toolfab lint <file>` | Basic checks on a draft: syntax, `shellcheck` when installed, missing shebang. |
| `toolfab list` | Project and personal tools with their status and drift. |
| `toolfab analyze` | Suggest tools worth building from the agent's logged command history. |

`toolfab <command> --help` explains each command. The full reference is in
[docs/cli.md](https://github.com/mike-north/toolfab/blob/main/docs/cli.md).

For an approval with only the legacy `covers` field, `toolfab verify` exits 1
and reports that legacy covers is ignored, even if the script matches its pin. Use `toolfab draft <name> --replaces
'<prefix>'`, then preview and approve the revision.

The package is CLI-only and has no importable API.

## License

[MIT](https://github.com/mike-north/toolfab/blob/main/LICENSE)
