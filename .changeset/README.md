# Release notes

Run `pnpm exec changeset` to describe a package change, then
`pnpm version:packages` to apply the real Changesets plan and changelogs.
Both release gates keep every package in the 0.x series. Empty changesets
are valid for changes that do not affect a published package.

Publication is a manually dispatched, main-only workflow, separate from local
versioning and CI validation. See the root README for trusted-publisher setup.
