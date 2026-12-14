# Product principles

Toolfab helps agents turn recurring capability needs into tools that a human can
review, approve, discover and retire. Useful success means an agent finishes its
authorized work with a suitable existing capability, or gives the human a small,
understandable proposal when a new capability is needed.

These principles and the [integration guide](integration-guide.md) describe the
founding target. They are drafts awaiting maintainer review; their presence does not
imply acceptance. The [ecosystem map](../AGENTS.md#ecosystem-map) is authoritative
for ownership. The extracted implementation is available for local examination,
but it does not yet implement this complete journey.

## The human judges

The author explains; the human decides whether to approve. The target approval
contract is not yet implemented: a committed change set contains pending versions
of one or more tools, and one approval lands the set together and produces an
attest-it seal for each version. Approval may happen in a terminal or pull request;
a merge counts only if it produces the seals. Terminal approval is the first
planned surface. In the target terminal experience, the user runs
`toolfab approve` on the change set, sees its tools and review findings, and
gives one presence touch (YubiKey or Touch ID). Vaultkeeper signs with the
user's pinned key and attest-it mints one seal per tool. One touch authorizes
the whole set; every tool needs its own valid seal to run. This experience is
not implemented. Several new tools may share a change set; a single new tool is
its smallest form. The review diff and findings, signed digests and sealed files
must describe one immutable snapshot, and any change requires fresh approval.
No version from the set may run until the whole set is published. Signed evidence
must establish set membership and completed publication, not editable registry
metadata. Run must execute the verified content; additional executable inputs
remain an open boundary in the seal contract. The [seal contract](toolfab/approval-contract.md) defines
the run conditions, trust boundary and open decisions.

Toolfab owns submission rules over findings, including blocking submission on
error-level deterministic findings. Findings inform the human; toolprep owns
model-based review and emits SARIF for the approve step. Toolfab never sends tool
text to an outside provider. A readiness record is neither approval nor host
permission. A timeout or absent reviewer is never approval.

A quiet reassessment reports unchanged semantic reach; it does not authorize new
bytes. A pending fix sits beside the published sealed version, which remains
usable until the new version is approved. Approval shows the diff against the
published version, and a sealed version must be revocable.

## Find the smallest useful answer

An agent starts by discovering existing registry tools and native commands. A
native command can be the best answer; creating more tools is not a success
metric. Curation may select reuse, extension, consolidation, a new tool or
retirement. A partial match must state the remaining gap instead of claiming to
cover the whole task.

Measure whether agents discover suitable tools, avoid duplicate proposals,
recover from feedback and reduce repeated human interruptions. Measure review
burden and whether reach changes are understandable. Command-history mining
supplies candidates for curation, not automatic reasons to create or approve a
tool. History selection, disclosure and retention need an explicit contract.

## Make author feedback and review useful

A toolbox is a project with a default language, an allowed language set, lint,
typecheck and tests. The first usable version supports both shell and TypeScript.
The project's own check command gives author feedback; agents should not need a
separate hidden review ceremony to discover a deterministic error.

Feedback names the affected file, rule, severity, provenance and next action.
Toolprep supplies assessment findings and readiness: capability summary, coverage
achieved, exceptions needed and host grants required for unattended use. Review
must expose missing coverage and uncertainty. A clean report with limited
coverage is limited evidence, not proof of safety.

Reviewers need the proposed change, intended outcomes and tests, findings and
readiness together. If a check fails, the agent corrects the proposal or explains
the unresolved issue. If approval is pending, denied or interrupted, the agent
leaves the proposal reviewable, reports the hold and continues independent
work where authorized. A timeout or absent reviewer is never approval.

## Keep responsibilities narrow

Toolfab owns lifecycle, curation, staging, the toolbox scaffold, the registry and
submission rules. It calls toolprep for assessment, readiness, fingerprints and
drift; it does not compute those itself or implement a checker. Reach policy,
exceptions, coverage and evaluator integration belong to toolprep. Shell and
TypeScript language evaluation belong to their language evaluators as assigned
by the map.

Tool-to-tool calls compose registry capability summaries at process boundaries.
They do not invite toolfab to analyze across languages or infer a callee's reach.
Missing or stale assessment evidence must stay visible to the consumer.

Toolfab registers ordinary rule instances using command-steering's external
format. Command-steering owns the matcher, engine and invocation-time behavior.
Discovery advice must identify a real alternative and its coverage without
implying that an installed tool has a host grant. Neither layer is a sandbox;
tool approval does not automatically grant execution, network or credential
access in a host.

## Separate intent from demonstrated behavior

The [CLI reference](cli.md) records extracted local staging, promotion, hash pins,
verification and current-project history mining. Its shell check using `bash -n`
and optional shellcheck is a stopgap awaiting toolprep. Extracted invocation
hooks and textual matching are debt, not the external steering integration.
Local promotion and optional project attest-it admission do not implement the
user-level per-tool seal contract or seal verification at run time. Automated signature checks do not demonstrate
physical human presence or live host acceptance.

The package is CLI-only. [Internal analysis pages](api/index.md) document source
modules for implementation review; they do not establish supported package
imports. [Historical design references](toolfab/README.md) preserve earlier ideas
without overriding the map or these target distinctions.

Package publication is separate from approving a tool in a toolbox. Releases
stay 0.x until the release check is removed. Publication follows a
Version Packages pull request merged to main and remains unverified here. Private GitHub source supports npm OIDC
authentication but not npm provenance generation; preserved Git history,
attest-it evidence and npm publication are separate evidence paths. See the
[repository setup and release notes](../README.md).

## Tradeoffs

- Prefer reuse and consolidation to registry growth, while preserving a clear
  owner and purpose for each tool.
- Prefer a small, explicit review to silent adoption. A byte-only change can be
  quiet in reach reporting and still require approval of the revision.
- Prefer honest coverage gaps to invented certainty. A consumer can hold work
  for missing evidence without moving assessment into toolfab.
- Prefer explicit host grants and useful stop-and-report behavior to promises of
  uninterrupted autonomy. Review and host permission are distinct decisions.
- Make breaking design corrections cleanly before the first usable version;
  introduce no compatibility shims. Preserve historical references as history,
  not competing product contracts.
