# toolfab

Agent-proposed tools: the proposal, review, approval and curation lifecycle, and nothing else. Assessment and readiness come from toolprep.

Read the [product principles](docs/product-principles.md), then the complete
[user/agent journey](docs/integration-guide.md). They describe the founding
target and await Mike's personal review; they do not claim implemented lifecycle
features or owner acceptance. The [ecosystem map](AGENTS.md#ecosystem-map) governs
ownership. Releases stay in the 0.x series until the owner removes the check.


The extracted CLI and plugin are in `packages/toolfab` and `plugins/toolfab`.
Use Node.js 24 or later and the pinned pnpm version:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
pnpm test
node plugins/toolfab/scripts/toolfab.mjs --help
```

The committed plugin CLI and hook executables must match fresh builds; the test
suite checks byte identity. Generated host adapters are preserved from extraction;
the build regenerates TypeScript CLI/hooks and the SessionStart manifest contributions; other host adapter definitions remain preserved.

Read [the extraction boundary](docs/toolfab/README.md) before using the inherited
design documents. Local promotion/hash pins and invocation hooks remain
extraction debt. Toolbox PR approval, registry commit pins, revert revocation,
and shell/TypeScript toolbox scaffolding are not delivered here. The inherited
`bash -n`/shellcheck proposal check is a stopgap; future assessment belongs to
toolprep. Toolfab owns submission rules over error-level deterministic findings.

The package is CLI-only: see [CLI reference](docs/cli.md). Internal modules
are not a programmatic library. API Extractor tracks internal source-module
signatures in `packages/toolfab/api-report`; API Documenter generates
[internal analysis pages](docs/api/index.md). These reports do not make modules
supported package exports. The analysis entry exists only in generated declarations.
Knip models command/lib modules as analysis entrypoints because this generator
consumes their exports; ordinary unused-file/dependency checks remain enabled.

`pnpm check` runs strict type-aware lint, type checks over all maintained source,
hooks, scripts, tests and helpers, API/docs drift checks, syncpack, knip and both
0.x release gates. `pnpm test` also exercises invalid programs, real Changesets
planning and packed/generated distribution. Generated hook JavaScript comes from
`plugins/toolfab/src`; shell wrappers and host adapter paths remain installed
contracts. `scratch` and `.tmp` are disposable evidence, never maintained inputs.
The optional `shellcheck`, BSD `chflags` and system `shasum` binaries in knip's
allowlist are inherited external commands, not missing npm dependencies.

Use `pnpm exec changeset` for release notes. Changesets CLI and planner dependencies are
pinned together; all current and projected versions, including private packages, must stay 0.x.
`pnpm build:docs` updates generated documentation; `pnpm check:api-report` verifies
reviewed API reports (`node scripts/check-api.ts --local` updates them).

CI validates every pushed branch and PR. Releases run from `release.yml` on every push to
main, in three jobs. Pending changesets produce a "Version Packages" pull request; merging it
publishes the unpublished public packages to npm, pushes one git tag per package and creates a
GitHub Release for each.

Only the publishing job runs in the GitHub `npm` environment and receives the OIDC token. It
runs `pnpm release`: build, check, test, the 0.x gates, a clean-tree check, then
`changeset publish`. The Version Packages pull request comes from `pnpm version-packages`, which
versions, refreshes the lockfile, rebuilds the plugin's bundled CLI and the generated docs, and
advances the plugin version so the plugin gate passes. Changesets access and package
publishConfig both intentionally use public access for the scoped CLI package.

Registering the trusted publisher takes the exact repository, workflow file and environment.
`scripts/setup-trusted-publishing.sh` prints the steps without remote writes, including the
one-time first publication npm requires before it accepts a trusted publisher. No long-lived
registry secret is used. OIDC publication remains unverified until a main workflow run publishes.

This GitHub repository is private. npm trusted publishing authenticates through
OIDC, while npm provenance generation is unsupported for private repositories,
even when the npm package is public. This workflow requests no npm attestation.
Trusted publishing requires npm >=11.5.1 and Node >=22.14.0; the workspace uses
Node 24. See [npm trusted publishing documentation](https://docs.npmjs.com/trusted-publishers/).

The installed hook bundles and SessionStart manifest contributions are generated
by `pnpm build`. The inherited non-SessionStart hook definitions originate in
`plugins/toolfab/hooks/claude.yaml` and the marketplace generator; the local
`scripts/build-session-hooks.ts` supplies SessionStart wiring because the
installed marketplace generator does not accept that event. Run the local build
after regenerating marketplace hooks. The inventory is bounded to 8192 output
bytes including warnings and host framing, and reports inherited registry status
without checking pins or host permissions.
