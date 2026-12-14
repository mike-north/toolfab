# Extracted design references

Except for the [approval contract](approval-contract.md), the documents in this directory are historical references carried with the
extracted implementation. They are not current canon, even where their original
text labels itself governing. References to former ecosystem documents are
historical context; those source trees were deliberately not imported. Unavailable source-relative destinations
are retained as code-formatted paths rather than broken navigation links.

Start with today's [product principles](../product-principles.md) and
[complete user/agent journey](../integration-guide.md), both drafts pending
maintainer review. The [ecosystem map](../../AGENTS.md#ecosystem-map) governs ownership.
For available behavior, use the generated [CLI reference](../cli.md); generated
[internal analysis pages](../api/index.md) do not establish supported imports.

Toolfab's founding scope is proposal, review, approval and curation, registry
seals and capability summaries, toolbox scaffolding, and history mining.
A toolbox is a project with its own lint, typecheck, tests and check command,
a default language and an allowed language set. The first usable version must
support shell and TypeScript. A proposal is a committed change set; approval produces per-tool seals, and
sealed versions must be revocable. These are target
contracts, not features delivered by this extraction.

Toolprep supplies assessment findings/readiness at proposal and reassessment,
and capability summaries at process boundaries. Toolfab owns submission rules
over deterministic error-level findings. The inherited `toolfab lint` use of
`bash -n`, optional shellcheck, and text heuristics is a limited stopgap; future
assessment belongs to toolprep, language evaluation to eslint-sh and the
TypeScript ESLint ecosystem. No new checker is specified here.

Command-steering owns invocation matching and the externally registrable rule
schema. Toolfab is an ordinary consumer of that schema. The inherited plugin
still ships invocation hooks, regex watchlists and `covers` matching; this is
extraction debt, not authority to extend matching here.

## Inherited behavior and gaps

- Local staging, promotion to mode 0555 plus optional BSD immutable flags,
  SHA-256 pins and settings.json grants remain the extracted behavior. They do
  not implement change-set approval, per-tool seal verification or seal revocation.
- Optional project attest-it admission and signer pins remain; tests of
  synthetic keys and provider types do not prove actual hardware presence.
  User admission is different from project admission. The historical
  [manual procedure](manual-tests/attest-it-admission-presence.md) remains unrun.
- No toolbox project scaffolding or TypeScript proposal checking is implemented.
  The inherited shell-only claims in [design patterns](design-patterns.md) and
  [runtime spec](runtime-spec.md) do not constrain the founding language model.
- `analyze.normalizeCommand` collapses whitespace, quoted strings, flag values,
  heredoc text, URL tails and numbers with regexes. Its heredoc approximation is
  not syntax-derived; stage counts split raw text on operators/newlines without
  quote awareness. These are inherited parser/analysis approximations. Syntax
  belongs to sh-ast (grammar to its Go fork), observations to sh-analysis.
- `analyze` and `lib/watchlist` also test raw command text with regexes and do
  not implement a canonical external registration contract. The CLI mining
  reader accepts string `covers`, while the hook additionally accepts objects.
- Invocation hooks split command text and strip assignment/quote forms by local
  heuristics, identify candidate paths and wrappers, and implement redirect,
  hash-denial and approve/revoke guards. Write hooks inspect path and permission
  text. These inherited matching/policy behaviors belong to command-steering;
  extraction preserves them without claiming correct shell parsing or a sandbox.
- Registration emission, role grants, signing/runtime SDK, cross-project mining
  and adjudication described in the documents are not all implemented. The
  extracted CLI mines only the current project's history.

## Reference map

- [Architecture](architecture-steer.md), [product framing](product-framing-and-principles.md), [PRFAQ](prfaq.md)
- [CLI](cli-surface.md), [design patterns](design-patterns.md), [runtime](runtime-spec.md), [lint concepts](lint-rule-concepts.md)
- [Local staged/live lifecycle](staged-live-split.md), [attest-it admission](attest-it-admission.md)
- [Registration proposal](registration-emission.md), [steering/adjudication](steering-adjudication.md)
