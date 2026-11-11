# Contributing to toolfab

Thank you for helping. toolfab manages the lifecycle of agent-proposed tools: how a need is
identified, how a tool is drafted and staged, how a human reviews and approves it, and how the
registry records what was approved. [AGENTS.md](AGENTS.md) describes what this repository is and is
not responsible for, and applies to every contributor. Report security vulnerabilities as described
in [SECURITY.md](SECURITY.md), not in a public issue.

Pull requests need an approving maintainer review before merge.

## Propose a change

Open an issue before starting anything non-trivial. Work that belongs to another layer of the
ecosystem (shell parsing, command analysis, readiness assessment, invocation-time steering) goes
to that repository; see the ecosystem map in [AGENTS.md](AGENTS.md).

## Set up

You need Node.js 24 or later (CI uses the version in `.nvmrc`) and pnpm. Run `corepack enable` and
the version pinned in `packageManager` is used.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
pnpm test
```

Run all four steps before pushing. `pnpm build` regenerates committed artifacts (the CLI bundle,
the plugin's generated scripts and hooks); the working tree must be clean afterwards, so commit
whatever it changes. Never edit a generated file by hand: change its source and rebuild.

## Tests

Write the test first, from the intended behavior or the specification, and assert against that
rather than against what the code currently prints. A bug fix includes a regression test that
fails without the fix. Choose the layer that fits the change: unit tests for pure logic,
integration tests where components meet, and CLI-level tests where user-visible output, error
messages or exit codes change.

## Changesets

A change to a published package's behavior, types or shipped files needs a changeset: run
`pnpm exec changeset` and choose `patch` or `minor`. The CLI package ships `dist`, its
`README.md` and its `package.json`, so changes to those need one. Documentation, tooling and CI
changes elsewhere do not.

## Versions stay in 0.x

Every package stays in the 0.x series until the release check is removed. `pnpm check:release`
rejects major changesets and any version outside 0.x, and it has no override.

## Commits and pull requests

- Use plain, outcome-focused commit messages in the imperative mood ("Check proposals with their
  interpreter"), with a body when the reason is not obvious from the diff.
- Keep each commit to one logical change.
- Describe a pull request in terms of the project: what changed, why, and how it was verified.
- Public text (documentation, comments, commit messages, pull request descriptions) describes the
  project, not how it was produced.

## Maintainer notes

Details of the generated hooks, the knip allowlist, the API report and the release workflow are
documented in the [README](README.md) today. They will move here.
