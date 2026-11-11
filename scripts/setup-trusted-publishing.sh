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
1. Create GitHub environment '$ENVIRONMENT', restrict deployment branches to main,
   and configure the required approval before enabling releases.
2. If the npm package does not exist, bootstrap its first 0.x publication manually.
3. At https://www.npmjs.com/package/$PACKAGE/access add a GitHub Actions trusted publisher:
   owner=$OWNER repository=$REPO workflow=$WORKFLOW environment=$ENVIRONMENT
4. Require two-factor authentication and disallow publishing tokens in npm settings.
5. Review .github/workflows/$WORKFLOW before enabling main releases. A successful
   main run is the only end-to-end proof of OIDC publication.
No long-lived registry secret is required. This script never publishes or changes accounts.
GUIDE
