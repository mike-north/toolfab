# Release notes

Run `pnpm exec changeset` to describe a package change, then
`pnpm version:packages` to apply the real Changesets plan and changelogs.
Both release gates reserve the 1.x boundary for the owner. Empty changesets
are valid for changes that do not affect a published package.

Publication is an owner-dispatched main-only workflow, separate from local
versioning and CI validation. See the root README for trusted-publisher setup.
