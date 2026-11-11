# Release notes

Run `pnpm exec changeset` to describe a package change. When changesets are pending on main,
the release workflow opens a "Version Packages" pull request that applies the real Changesets
plan and changelogs (`pnpm version-packages` runs the same steps locally and needs a
`GITHUB_TOKEN` for the changelog generator). Both release gates keep every package in the 0.x
series. Empty changesets are valid for changes that do not affect a published package.

Publication is the release workflow's job on main, separate from CI validation. See
[CONTRIBUTING.md](../CONTRIBUTING.md) for trusted-publisher setup.
