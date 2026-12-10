# Replacement registration

The approved registry entry is the source for command replacement. It holds the
invocation details, the script's integrity pin and the `replaces` prefixes:

```json
{
  "name": "pr-comments",
  "path": "scripts/use-only-toolfab-to-run/pr-comments",
  "purpose": "Read comments on a pull request",
  "args": "<pr-number>",
  "status": "approved",
  "permissionRule": "Bash(toolfab run pr-comments:*)",
  "replaces": ["gh api repos/acme/widgets/pulls/*/comments", "gh pr view"]
}
```

Each prefix is a whitespace-separated sequence of leading argv words.
The first prefix that matches an invocation identifies the tool's replacement.
Extra arguments are permitted. `*` matches within a single nonempty
argv word without whitespace. This also permits path-shaped argument words
such as `repos/*/pulls/*/comments`. Other characters are literal.

The hooks and `toolfab check` use the same argv facts from sh-ast and sh-analysis.
The shell analyzer resolves quoting, escapes, and command positions in wrapper
chains. A prefix can match any resolved position. If a required word cannot be
statically resolved, that invocation cannot establish a match. List separate
executable spellings explicitly when they represent the same operation.
Function bodies contribute command sites when a statically named direct call
on the line can reach them.

The `replaces` matcher lives in the toolfab hook today and is expected to move
to [command-steering’s external rule registration](https://github.com/mike-north/command-steering/issues/16).

## Host policy

| Host surface | Project scope | User scope |
|---|---|---|
| PreToolUse | Project registry | User registry, with project names taking precedence |
| Codex execpolicy | `<project>/.codex/rules/toolfab-project-<name>.rules` | `$CODEX_HOME/rules/toolfab-user-<name>.rules` or `~/.codex/rules/toolfab-user-<name>.rules` |
| Claude Code settings | `<project>/.claude/settings.json` | `~/.claude/settings.json` |

- The PreToolUse hook denies a match on Claude Code, Cursor and Codex. It
  prints `toolfab run <name>` in Claude Code where the run rule applies.
  Cursor and Codex get the tool's path. If the parser fails, the hook returns
  without a replacement decision.
- Codex gets one `prefix_rule` per declaration, with decision `forbidden`
  and a justification naming the tool and its invocation. Native rules
  support literal argv positions and finite lists of alternatives. Asterisks
  are emitted literally so the native rule stays within the declared prefix.
  The hook enforces the full wildcard match. Project rules require a trusted
  configuration layer. When the project root is the home directory, approval
  skips native project rules and the hook handles those prefixes. Restart Codex
  to load changes to native rules.
  [Codex rules reference](https://learn.chatgpt.com/docs/agent-configuration/rules)
- Claude Code gets one `autoMode.soft_deny` prose entry per prefix in its
  grant file. Auto mode can override a soft denial, and its classifier
  ignores `autoMode` in project settings. Project-scoped replacement denials
  are enforced by the hook. For a project rooted at home, approval skips
  soft denials because that settings file belongs to the user scope.
  [Claude Code auto mode reference](https://code.claude.com/docs/en/auto-mode-config#override-the-block-and-allow-rules)

## Limits

- Without a host-supplied project directory, a session started in a project
  subdirectory does not see the parent project's replacements. This is the
  same lookup behavior as before `replaces`.
- When Cursor supplies the project root but its shell is in a subdirectory,
  the hook can match a project replacement and suggest a project-relative
  executable path. That path is runnable from the project root. The former
  `covers` hook gave the same advice.
- If a line fails to parse as Bash, the hook makes no replacement decision
  anywhere on that line. This includes Zsh-only glob qualifiers such as `*.ts(N)`.
- The hook can match `xargs` itself. Checking the command it runs requires
  [sh-analysis to report the xargs command](https://github.com/mike-north/sh-analysis/issues/38).
- The hook can match shell invocations such as `bash -c` and `sh -c`.
  Checking the script they run requires [sh-analysis to report the embedded program operand](https://github.com/mike-north/sh-analysis/issues/32).
- The hook cannot resolve the target of `sudo --non-interactive`, Zsh's
  `noglob`, `stdbuf`, or a command string passed to `env -S`.
  [Wrapper support in sh-analysis](https://github.com/mike-north/sh-analysis/issues/39)
- If a shell function is redefined before it is called, the hook can deny the
  call based on a replacement prefix in an earlier definition.
- When a project tool shadows a personal tool of the same name, the hook uses
  the project tool. The personal tool's native Codex rule can still fire in
  that project.

## Approval and migration

First approval requires at least one replacement prefix. Declare it with
`toolfab draft <name> --replaces "<prefix>"`.
For an approved tool, the new list is stored in `staged.replaces` until
approval. The project admission seal fingerprints the registry including
both lists and the staged script. `toolfab approve --dry-run` shows the
prefixes to be installed.

Approval derives the host policy from the pending list and publishes approval
after the policy and execution grant are installed. It merges its changes into
the Claude settings read immediately before the write. If a first approval
returns an error before publication, it withdraws its Codex policy and removes
the grant and soft denials it added from the current Claude settings. It
removes a settings file it created if the file still contains only the
initial policy. Entries from other approvals survive and the staged script
stays ready for retry.
If a reapproval fails while applying host policy, the previous live script
and its approval remain usable. An approval records the tool's name. To
change an approved name, revoke it under the approved name and re-draft.
Drafts cannot claim a name held by another approval in either scope.
Approval records the Codex rules location before attempting the native write.
The registry's `codexRulesPath` is relative to the project for project
tools and absolute for personal tools. A null value records that the entry
owns no Codex rules file. Cleanup uses the recorded location across tool
renames and changes to `CODEX_HOME`. Missing policy files count as already
removed. An approved peer keeps the artifacts it records, even if it has
also been renamed. Codex ownership follows file identity, including through
symlinks and hard links. Claude ownership follows the exact
`permissionRule` and `softDenyRules` strings. Approval refuses to reuse a
name while another approved entry owns any of its native policy. Reapprove
the owner under its new name or revoke it first.
Revocation also removes the tool's canonical execution grant if approval was
interrupted before recording it.
Other rules in the same settings or rules directory are preserved.

Approved entries without `replaces` remain runnable and contribute no
replacement rules. `toolfab check` identifies those entries and reports any
leftover `covers` data as ignored. Re-draft and approve each tool to add
replacement prefixes.
