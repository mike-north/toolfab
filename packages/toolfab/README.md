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
npx toolfab draft <name> --purpose "..." --covers '<regex>' --example "npx toolfab run <name> --help"  # start a draft
npx toolfab check "<command>"                              # would the hook redirect it?
npx toolfab approve scripts/use-only-toolfab-to-run/<name> --dry-run   # review a staged draft
npx toolfab approve scripts/use-only-toolfab-to-run/<name>             # install, pin and allowlist it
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
| `toolfab list [--json]` | Project and personal tools with their status and drift, as a table or JSON. |
| `toolfab analyze` | Suggest tools worth building from the agent's logged command history. |

`toolfab <command> --help` explains each command. The full reference is in
[docs/cli.md](https://github.com/mike-north/toolfab/blob/main/docs/cli.md).

## JSON inventory

`npx toolfab list --json` writes one JSON document to stdout. The integer
`schemaVersion` is `1`. Consumers should check it before reading the fields;
a breaking change will use a new version. The document has a `scopes` array,
in project then user order when both are available. Each scope has:

- `scope`: `project` or `user`. Scope-level `malformed` is true when an entry
  has a non-string name, path, or status.
- `registry`: `path` and `status`, where status is `present`, `absent`,
  `error` (unreadable or malformed), or `shared` (the project registry is
  reported as user scope because both paths identify the same registry).
- `tools`: registry entries, each with string `name`, `scope`, `path`, `status`,
  `integrity`, `purpose`, `usage`, and `toolScope`. `run` is the command prefix
  or null when the name cannot be selected safely. The prefix does not include
  arguments and may not be a complete invocation. `shadowed` identifies a user tool hidden by a
  same-named project entry. `duplicate` marks every entry with a repeated name in
  its scope; `malformed` marks entries with non-string required fields.
  `identityUncertain` marks entries when an identity is unresolved, or a user
  entry depends on an unreadable project registry. `malformedMatch` marks entries with a same-named malformed
  entry. Both withhold run guidance. Integrity is `OK`,
  `DRIFTED`, `MISSING`, `UNINSPECTED`, `RENAMED`, `draft`, or `retired`. Missing or non-string
  descriptive metadata is an empty string. User paths have surrounding
  whitespace removed.
- `drafts`: pending entries with `name`, `note`, `since`, and `state`;
  state is `pending`, `live-drifted-too`, `staged-missing`, or `new`.
- `files`: discovered files not claimed by the registry, and `uninspected`:
  objects with `path` and `reason`. Project paths are relative to the project;
  user paths are absolute. When `registrationKnown` is false, the files may
  be registered: the registry could not be read or is shared with user scope.
  Paths containing invalid UTF-8 use replacement characters for display.
  For such `files` entries, `fileEncodings` records the zero-based index and
  `pathBytesBase64` with the exact path bytes. An `uninspected` entry with an
  invalid path carries its own `pathBytesBase64`. The bytes describe the
  project-relative or user-absolute path, matching the corresponding `path`.

`npx toolfab show <name> --json` writes `{ "schemaVersion": 1, "tool": ... }`.
A usable `example` is a complete invocation, and `run` repeats it; otherwise
`run` is null and `exampleIssue` explains why no invocation is shown. In an agent
session, where the plugin sets `TOOLFAB_PROJECT_DIR`, show and list print
`toolfab run <name>`, the only form the plugin's hook and the tool's permission
rule accept. In a plain terminal they print `npx toolfab run --project <dir> <name>`
for a project tool and `npx toolfab run <name>` for a personal one. Without `--json`,
show renders the fields as a table. Unknown names exit 127 and point to list;
ambiguous or malformed identities exit 1. List selects the project from
`CLAUDE_PROJECT_DIR`, then `CURSOR_PROJECT_DIR`, then the current directory.
Show uses the same selection as run: the first absolute path in
`TOOLFAB_PROJECT_DIR`, `CLAUDE_PROJECT_DIR`, and `CURSOR_PROJECT_DIR`, or
the personal registry when none is set. If no personal tool is found and no
host variable is set, show checks the current project and includes `--project`
in its example. If list shows a different tool, show states that run selects
a different tool. A usable example is printed in a
copyable code block. New drafts require `--example`
in the form `npx toolfab run <name> [args]`. Each argument must be a plain word,
a single-quoted string, or a double-quoted string without `$`, backticks, or
backslashes. Plain words may contain letters, numbers, `_`, `.`, `/`, `,`, `:`,
`=`, `@`, `%`, `+`, and `-`. Exclamation marks, control characters, expansions, substitutions,
redirections, and operators are not accepted. Existing entries without a usable
example remain readable and show their usage.

The list exit status matches the table: 1 for registry errors or DRIFTED, MISSING,
or RENAMED entries, and 0 otherwise. The session-start inventory uses these
same observations with host-specific invocation guidance.

The package is CLI-only and has no importable API.

## License

[MIT](https://github.com/mike-north/toolfab/blob/main/LICENSE)
