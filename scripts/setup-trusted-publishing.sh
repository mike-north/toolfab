#!/usr/bin/env bash
# Manual setup guide for repository administrators. It performs no remote writes or publication.
# GitHub/npm UI setup keeps account and environment approval with the repository administrators.
set -euo pipefail
OWNER="mike-north"
REPO="toolfab"
PACKAGE="@mike-north/toolfab"
WORKFLOW="release.yml"
ENVIRONMENT="npm"
cat <<GUIDE
Setup for $OWNER/$REPO ($PACKAGE):
1. Create GitHub environment '$ENVIRONMENT' and restrict deployment branches to main.
2. npm can only attach a trusted publisher to a package that already exists. Until the
   package has a first version, publish it once by hand from a clean build of the exact
   main commit (pnpm install --frozen-lockfile && pnpm build, then npm publish --access
   public from packages/toolfab), authenticated as a maintainer with two-factor enabled.
3. Register the trusted publisher (requires npm >= 11.5.1 and two-factor authentication):
   npm trust github $PACKAGE --repo $OWNER/$REPO --file $WORKFLOW --env $ENVIRONMENT --allow-publish
   The npm package settings page offers the same fields: owner=$OWNER repository=$REPO
   workflow=$WORKFLOW environment=$ENVIRONMENT.
4. Require two-factor authentication and disallow publishing tokens in the npm package settings.
5. Merge the Version Packages pull request the release workflow opens; the workflow then
   publishes any version that is not yet on npm, pushes a tag and creates a GitHub Release.
   A successful workflow run on main is the only end-to-end proof of OIDC publication.
No long-lived registry secret is required. This script never publishes or changes accounts.
GUIDE
