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

The agent authors and explains; the human decides whether to approve. A proposal
is a branch and pull request on a toolbox repository. Approval is the human's
merge, the registry pin is a commit, and revocation is a revert. Findings inform
the decision; a readiness record is not an approval or host permission.

Toolfab owns submission rules over findings, including blocking submission on
error-level deterministic findings. Passing that rule only makes a proposal
eligible for review. Model-backed findings and human attestations retain their
provenance rather than becoming indistinguishable from deterministic evidence.
No evaluator silently becomes the judge.

A quiet reassessment means that toolprep observed unchanged semantic reach. It
does not authorize new bytes. The registry stays pinned to the human-approved
commit until a revision completes the proposal and merge handshake.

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
Local promotion and attest-it admission do not implement toolbox GitHub approval,
commit pins or revert revocation. Automated signature checks do not demonstrate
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
