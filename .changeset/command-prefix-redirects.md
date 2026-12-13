---
"toolfab": minor
---

Redirect shell invocations to approved tools using their `replaces` prefixes. `toolfab check` and `toolfab analyze` use the same matching rules. `toolfab draft --covers` and `--watch` have been removed in favor of `--replaces`. `toolfab check` and `toolfab verify` fail with exit 1 for approvals that only have `covers`.
