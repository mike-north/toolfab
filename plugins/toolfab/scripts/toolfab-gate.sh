#!/bin/bash
# Forward the original payload so one resolver owns both registry lookup and
# the decision to return silently when there are no tools to check.
[ "${CLAUDE_TOOLFAB_HOOK:-}" = "off" ] && exit 0
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)" || exit 0
command -v node >/dev/null 2>&1 || exit 0
exec node "$dir/toolfab-check.mjs"
