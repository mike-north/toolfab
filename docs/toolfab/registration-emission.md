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
  "replaces": ["gh api repos/acme/widgets/pulls/*/comments", "gh pr view * --comments"]
}
```

Each prefix is a whitespace-separated sequence of leading argv words.
The first prefix that matches an invocation identifies the tool's replacement.
Extra arguments are permitted. `*` matches within a single nonempty
argv word without whitespace. This also permits path-shaped argument words
such as `repos/*/pulls/*/comments`. A quoted filename like
`"meeting notes.txt"` contains whitespace and does not fill `*`.
Other characters are literal. Choose prefixes no broader than the tool's
behavior, including arguments like `--comments` that identify the operation.

The hooks, `toolfab check` and `toolfab analyze` use the same argv facts from
sh-ast and sh-analysis.
The shell analyzer resolves quoting, escapes, wrapper chains, and interpreter
script operands, including scripts run by `node inspect`. It follows the
command selected by `pnpm exec`, `pnpm dlx`, `npx`, `npm exec`, `yarn exec`,
`yarn dlx`, `bunx`, and `bun x`. Where the runner accepts a registry package
spec, the matcher uses its unscoped name. Each explicit `node --test` file
operand gets its own invocation. Prefixes can name Bash's `time` keyword or
the standalone `time` utility. Expansions can supply runtime text; unquoted
globs are compared as patterns without enumerating files. The comparison
preserves fixed fragments and approximates unknown portions; it can match
more than the shell ultimately expands. For example, the
`repos/*/pulls/*/comments` pattern matches
`repos/acme/widgets/pulls/$PR/comments`. The literal tail `/reviews`
prevents a match for `repos/acme/widgets/pulls/$PR/reviews`.
`git add src/*.ts` matches the unquoted glob `src/*.ts` and the known path
`src/report.ts`. A `docs/*.ts` argument has an incompatible prefix.
The matcher skips environment assignments
before looking for the wrapped command and handles interpreter modes such as
`bash -n` without treating the file operand as an invocation.
Curl and wget keep the loopback exception when every explicit URL operand
identifies `localhost`, a `127/8` address, or `[::1]` in the command text. For example, the
matcher treats `$PORT` as the port in `http://localhost:$PORT/health` without
evaluating it. Option operands such as filenames and header values do not
count as URLs, including attached values like `--output="$TMPDIR/health.json"`.
Function bodies contribute command sites when a statically named direct call
can reach a definition already encountered by the matcher. Subshells
inherit existing definitions and keep changes local to their own execution.
This applies to grouped subshells, substitutions, background commands,
coprocesses, and individual pipeline stages under the Bash defaults.

The `replaces` matcher lives in the toolfab hook today and is expected to move
to [command-steering’s external rule registration](https://github.com/mike-north/command-steering/issues/16).

## Hook enforcement

The PreToolUse hook reads the project and personal registries and denies a
match on Claude Code, Cursor, and Codex. Project entries take precedence
over personal entries of the same name. The hook prints
`toolfab run <name>` in Claude Code where the run rule applies. Cursor and
Codex get the tool's path. If the parser fails, the hook returns without a
replacement decision.

An approved script is excluded from replacement matching when the executable
resolves to the approved file, including by bare name through the host's
`PATH`. The normal pin and host permission checks still apply. History
analysis uses the same exclusion with the recorded working directory.
Interpreter script operands resolve from that working directory. Bash and
sh also search `PATH` for a missing bare script, while Node uses the local
path. The same resolved file participates in replacement matching.

## Limits

- Without a host-supplied project directory, a session started in a project
  subdirectory does not see the parent project's replacements. This is the
  same lookup behavior as before `replaces`.
- When Cursor supplies the project root but its shell is in a subdirectory,
  the hook can match a project replacement and suggest a project-relative
  executable path. That path is runnable from the project root. The former
  `covers` hook gave the same advice.
- Cursor and Codex can give advice without a runnable path for a personal
  tool when the toolfab state directory contains spaces. For example, this
  can happen with `XDG_CONFIG_HOME` set to `$HOME/Configuration Files`.
- For a tool stored at the project root, Cursor and Codex can suggest a
  bare filename such as `branch-report`. From the project root, run it as
  `./branch-report` to identify the project tool.
- If a line fails to parse as Bash, the hook makes no replacement decision
  anywhere on that line. This includes Zsh-only glob qualifiers such as `*.ts(N)`.
- Bash accepts `time -p ! command`, but the bundled parser rejects that
  spelling, so the hook makes no replacement decision for it.
- The matcher recognizes explicit child prefixes of `xargs` and `find -exec`,
  but cannot match input-generated arguments. Launchers outside its wrapper
  and runner tables are not unwrapped.
- The hook can match shell invocations such as `bash -c` and `sh -c`.
  Checking the script they run requires [sh-analysis to report the embedded program operand](https://github.com/mike-north/sh-analysis/issues/32).
- The runner matcher uses explicit command names and registry package specs.
  It does not read installed package metadata to find a differently named
  binary or interpret shell text passed to `npm exec --call` or `npx -c`.
- A direct declaration builtin such as `export -p` can be absent from the
  command facts. The matcher can see the wrapped form `command export -p`.
- The interpreter matcher can treat a script operand after Zsh's
  `-o no_exec` as an invocation even though Zsh only checks its syntax.
- The hook cannot resolve the target of Zsh's `noglob`, `stdbuf`
  (including Homebrew's `gstdbuf`), or a command string passed to `env -S`.
  [Wrapper support in sh-analysis](https://github.com/mike-north/sh-analysis/issues/39)
- The matcher uses one position per parsed runtime word. The shell can
  drop an empty unquoted variable, as in `PR=; gh pr view $PR`, or split
  one into multiple arguments, as in `refs='main feature'; git diff $refs --stat`.
  A glob can also yield multiple arguments. The matcher does not evaluate
  variable assignments or enumerate pathname matches.
- A `cd` inside a command can change which approved script a relative
  path names. The exemption checks the host's initial working directory.
- Launchers that change the working directory, including `env -C`, `pnpm -C`
  and `pnpm --dir`, `npm --prefix`, and `yarn --cwd`, resolve relative scripts
  from that directory. The matcher resolves them from the hook's working directory.
- A direct invocation can redirect to the same tool when the exemption
  cannot recognize its path, such as a Node entry point invoked without
  its extension. `toolfab run <name>` is the supported invocation.
- The approved-file check looks up bare executable names on the host's
  `PATH`. An invocation such as `env PATH=./approved-bin report` can
  resolve to a different file at runtime.
- The download exception uses explicit URL operands and recognized option
  forms. A command with an unknown option or a destination read from
  an input file stays eligible for a replacement. A variable in the port
  position is not evaluated; a literal loopback host still qualifies.
- If a shell function is redefined before it is called, the hook can deny the
  call based on a replacement prefix in an earlier definition.
- The matcher does not evaluate conditions. It can redirect `test -f x && git status`
  even if `test -f x` would skip `git status`.
- Function matching follows the parsed command structure. It reads
  definitions in source order across branches and visits each loop body
  once, so definitions in skipped branches can count and calls on later
  iterations can be missed. Bash evaluation order also matters for
  expansions. For example, Bash can run a command substitution in a
  redirect before invoking a function, while the matcher visits the
  function call first. Determining which commands Bash actually runs
  requires executing the shell.
- When a project tool shadows a personal tool of the same name, the hook uses
  the project tool's prefixes.
- Projects can link their settings to the same central file. If that file
  has no owning project, Toolfab cannot discover another project's link
  from the current project. Approving or revoking in one project can remove
  a grant the other still uses.
- Concurrent revokes of two approvals that share a grant can both retire
  their entries and leave the grant in place. After both commands finish,
  rerun `toolfab revoke --name <approved-name>` for the project entry from
  its project root, or `toolfab revoke --name <approved-name> --user` for
  the personal entry. Either command can remove the leftover grant.
- Grant ownership assumes all hosts sharing a `HOME` use the same
  `XDG_CONFIG_HOME`. Different values can make a personal grant owner
  invisible to a host updating the shared settings file.
- Approval writes through a settings symlink only when its target exists.
  The preview does not check the target, so a dangling link can pass
  `approve --dry-run` and fail when approval applies the settings change.
- `toolfab analyze` counts commands with the same normalized signature in
  one cluster. A replacement for any invocation marks the cluster covered,
  even if another invocation in that cluster has no replacement.

## Approval and migration

First approval requires at least one replacement prefix. Declare it with
`toolfab draft <name> --replaces "<prefix>"`.
Drafts store the proposed list in `staged.replaces`. During a revision,
`replaces` still records the last approved list. The project admission seal
fingerprints the registry and the staged script. `toolfab approve --dry-run`
shows the prefixes ready for approval.

Approval publishes the reviewed prefixes with the tool's pin and name after
the script placement and grant write succeed.
Revocation marks the entry retired so the hook stops using its prefixes.
If a bare revoke argument identifies both a registered tool and a
different path with a live orphan or legacy grant, specify `--name` or
`./<path>` to select one.
The name recorded at approval controls what `toolfab run` accepts and what
the hooks suggest until revocation. To change it, revoke the tool by its recorded live path and
re-draft under the original or edited name. The draft keeps the recorded
live path and prints the approval command for it. Draft and approval
require unique names within the selected registry, excluding quarantined
legacy entries. Project and personal tools can share a name and migrate
independently. Use `--user` for the personal draft, approval, or revocation.
Editing an entry's name to another approved tool's name does not transfer that
name. Resolve the collision and revoke by the original recorded live path
before re-drafting; the other approved entry reserves its name.

Approved entries without `replaces` remain runnable and contribute no
replacement rules. `toolfab verify` and `toolfab check '<command>'` exit 1
when they find an approved legacy `covers` entry with no published
`replaces`. Re-draft and approve each named tool to add replacement prefixes.
