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

Design documents: [product principles](docs/product-principles.md) and the
[user and agent journey](docs/integration-guide.md) describe where toolfab is heading (drafts).
[`docs/toolfab/`](docs/toolfab/README.md) holds design notes carried over from toolfab's
predecessor, kept for reference.

## Set up

You need Node.js 22.18 or later (CI uses the version in `.nvmrc`) and pnpm. Run `corepack enable` and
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

### What the checks cover

`pnpm check` runs strict type-aware lint, type checks over all maintained source, hooks, scripts,
tests and helpers, the API report and generated documentation drift checks, syncpack, knip, and
both 0.x release gates. `pnpm test` also exercises invalid programs, real Changesets planning, and
packed and generated distribution. `scratch` and `.tmp` are disposable evidence, never maintained
inputs.

### Generated plugin artifacts

The committed plugin CLI (`plugins/toolfab/scripts/toolfab.mjs`) and hook executables must match
fresh builds; the test suite checks byte identity. Hook JavaScript is generated from
`plugins/toolfab/src`. Shell wrappers and host adapter paths are installed contracts and stay as
they are.

- The non-SessionStart hook definitions originate in `plugins/toolfab/hooks/claude.yaml` and the
  marketplace generator, which `pnpm build` does not rerun. They are preserved from extraction.
- `scripts/build-session-hooks.ts` supplies the SessionStart wiring for all three hosts, because
  the installed marketplace generator does not accept that event. `pnpm build` runs it after
  bundling the hooks; run the local build again after regenerating marketplace hooks.
- The SessionStart inventory is bounded to 8192 output bytes including warnings and host framing.
  It reports inherited registry status without checking pins or host permissions.

### knip

knip treats the command and library modules of the CLI as analysis entrypoints, because the
generator consumes their exports; its unused-file and dependency checks remain enabled. The
`shellcheck`, `chflags` and `shasum` binaries in its `ignoreBinaries` list are optional external
commands that the CLI calls, not missing npm dependencies.

### API report and generated documentation

The CLI package exports no library. API Extractor tracks the signatures of its internal source
modules in `packages/toolfab/api-report`, and API Documenter generates the pages under
[`docs/api`](docs/api/index.md). These reports do not make any module a supported export; the
analysis entry exists only in generated declarations.

- `pnpm check:api-report` verifies the reviewed report; `node scripts/check-api.ts --local`
  updates it. CI fails when the committed report does not match the source, so commit the
  updated report with any signature change.
- The API Extractor rules are strict, and every finding is an error:
  - every exported declaration in `packages/*/src` carries a release tag (`@public`, `@beta`,
    `@alpha` or `@internal`);
  - an `@internal` export's name starts with `_` (so `_readRegistry`, not `readRegistry`);
  - an export never references a declaration with a less visible release tag;
  - every type an export references is itself exported (no forgotten exports).
- ESLint runs `@api-extractor-tools/eslint-plugin` over the same sources, so most of these
  findings show up in the editor before `pnpm check:api` runs.
- `pnpm build:docs` regenerates the documentation, and `pnpm check:docs` verifies it.

### Releases

CI validates every pushed branch and pull request. Releases run from `release.yml` on every push
to `main`, in three jobs. Pending changesets produce a "Version Packages" pull request; merging it
publishes the unpublished public packages to npm, pushes one git tag per package and creates a
GitHub Release for each. While no changeset is pending and every public version is already on npm,
the workflow does nothing.

Only the publishing job runs in the GitHub `npm` environment and receives the OIDC token. It runs
`pnpm release`: build, check, test, the 0.x gates, a clean-tree check, then `changeset publish`.
The Version Packages pull request comes from `pnpm version-packages`, which versions, refreshes the
lockfile, rebuilds the plugin's bundled CLI and the generated docs, and advances the plugin version
so the plugin gate passes. Changesets' `access` setting and the package's `publishConfig` both use
public access, as in the sibling repositories.

- Use `pnpm exec changeset` for release notes. `pnpm version-packages` runs the versioning steps
  locally and needs a `GITHUB_TOKEN` for the changelog generator.
- The Changesets packages are pinned together, and every current and projected version, including
  private packages, must stay 0.x.
- The lockfile refresh in `pnpm version-packages` runs after Changesets rewrites exact workspace
  dependency ranges; it permits a lockfile update and runs no package lifecycle scripts. The next
  CI install still uses the frozen lockfile.

### npm trusted publishing

Trusted publishing is configured for the `toolfab` package with the exact repository, workflow file
(`release.yml`) and environment (`npm`); renaming the file or the environment breaks publication.
`scripts/setup-trusted-publishing.sh` prints the steps without making any remote change: create the
`npm` environment restricted to `main`, then register the publisher with
`npm trust github toolfab --repo mike-north/toolfab --file release.yml --env npm --allow-publish`.
No long-lived registry secret is used. OIDC publication is unverified until a workflow run on `main`
publishes.

This GitHub repository is private. npm trusted publishing authenticates through OIDC, but npm
provenance generation is not supported for private repositories, even when the npm package is
public, so the workflow requests no npm attestation. The workflow publishes through `pnpm publish`
(Changesets runs it), and pnpm performs the OIDC token exchange itself, so the npm 11.5.1 minimum
that npm's own trusted publishing needs does not apply to CI, which runs Node.js 22 and its
bundled npm 10. Registering the trusted publisher with `npm trust` from your machine does need npm
11.5.1 or later. See the
[npm trusted publishing documentation](https://docs.npmjs.com/trusted-publishers/).
