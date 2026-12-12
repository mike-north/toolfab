---
name: toolfab:analyze
description: Mine the Bash history log for broad commands worth turning into purpose-built tools
---

Analyze this project's Bash usage and propose purpose-built toolfab scripts.
You **propose** — do not create scripts, edit the registry, or change
permissions in this command.

The deterministic half is the `toolfab` CLI's job
(docs/toolfab/cli-surface.md): it inventories the history log, clusters and
counts, and identifies commands with approved replacements.

1. **Run the miner:**

   ```
   "${CLAUDE_PLUGIN_ROOT}/scripts/toolfab.mjs" analyze
   ```

   **Relay its markdown verbatim** — cluster tables, approved replacements, and counts. The report shows up to 20 command clusters and up to 20 uncovered candidates. Do not read `history.jsonl` directly or re-derive
   frequencies in prose: the log stores commands verbatim and can contain
   inline secrets, so the hook denies raw reads; the CLI's output is already
   normalized and secret-redacted. (If you need to inspect individual raw
   lines beyond what the miner reports, the redacting reader
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/toolfab-history.mjs" [--grep <regex>] [--limit <N>]`
   is the only sanctioned path.) If the miner reports "not enough signal",
   say so and stop.

2. **Apply the rubric.** For each cluster the CLI surfaced (prioritizing
   frequent or pipeline-heavy commands without a replacement), judge
   against `skills/toolfab/references/authoring-checklist.md` (Compound /
   Missing / Guarded / Permission-scopable). Drop clusters that don't clear
   it.

3. **Propose candidates.** For each surviving cluster, output a concrete
   candidate: suggested `name`, one-line `purpose`, bounded `args`, `scope`,
   the `replaces` prefixes for the observed commands, and a short
   script sketch. Note which existing registry tools (if any) already cover
   it.

End by inviting the user to pick candidates to build. For each pick, dispatch
one `tool-curator` agent, passing that candidate's block (name, purpose,
replacement prefixes, sketch, and the observed commands it was clustered from) as its
capability brief. The curator re-adjudicates from scratch — this command's
clustering never checks native porcelain, so a `no-tool-needed` verdict is
possible and correct even for a candidate that looked solid here. This
command only proposes; the curator (via a staging draft) and the human via
`/toolfab:approve` are what actually change anything.
