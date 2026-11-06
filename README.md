# toolfab

Agent-proposed tools: the proposal, review, approval and curation lifecycle, and nothing else. Assessment and readiness come from toolprep.

Docs-first: see docs/ once written. Releases stay in the 0.x series until the owner removes the check.


The extracted CLI and plugin are in `packages/toolfab` and `plugins/toolfab`.
Use Node 24 and the pinned pnpm version:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
pnpm test
node plugins/toolfab/scripts/toolfab.mjs --help
```

`check` runs strict TypeScript checks and the minimal extraction lint policy.
The full repository tooling standard is a separate assignment. The committed
plugin CLI must match a fresh build; the test suite checks byte identity.
Generated host adapters are preserved from extraction; the build regenerates
the TypeScript CLI bundle, not host manifests or adapters.

Read [the extraction boundary](docs/toolfab/README.md) before using the inherited
design documents. Local promotion/hash pins and invocation hooks remain
extraction debt. Toolbox PR approval, registry commit pins, revert revocation,
and shell/TypeScript toolbox scaffolding are not delivered here. The inherited
`bash -n`/shellcheck proposal check is a stopgap; future assessment belongs to
toolprep. Toolfab owns submission rules over error-level deterministic findings.
