# Integration guide

Toolfab's intended journey starts with an agent needing a capability and ends
with a maintained toolbox of human-approved tools. This guide follows that
journey for the agent author, the human reviewer and the operator of the agent's
host. Read the [product principles](product-principles.md) first; the
[ecosystem map](../AGENTS.md#ecosystem-map) governs ownership.

This is the founding target, a draft not yet accepted as a design, and not a
statement of implemented features. Examples below illustrate proposed
feedback and review surfaces; they are not captured product output or settled
schemas. No new toolfab command syntax is specified. Open decisions and missing
host evidence are collected in [Not yet settled](#not-yet-settled).

## Understand what is available today

| Surface | Current evidence and boundary |
| --- | --- |
| Extracted CLI | Local staged/live promotion, SHA-256 integrity pins, list/verify, shell-check stopgap and current-project history mining. List reports registered tools, draft drift, unregistered files when known and paths not inspected, in Markdown or JSON. See the generated [CLI reference](cli.md). |
| Extracted plugin | Preserved invocation hooks, local settings grants and textual matching. These are inherited debt, not command-steering's external registration integration. |
| Internal source analysis | [Generated member pages](api/index.md) support implementation review. The package exports no programmatic library; these pages are not supported imports. |
| Founding lifecycle | Toolbox scaffold, shell and TypeScript feedback, change-set approval and per-tool seals, toolprep readiness/drift and seal revocation are target contracts, not delivered by local promotion. |
| Host acceptance | Local checks do not prove live hook delivery, hardware presence, unattended permissions or installation on each agent surface. |

For local examination of this repository, use Node.js 22.18 or later and its pinned pnpm version:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
pnpm test
node plugins/toolfab/scripts/toolfab.mjs --help
```

These are existing developer commands, not toolbox installation instructions.
The current `approve`/`revoke` commands describe the extracted local ceremony;
they do not implement the target per-tool seal contract. Optional project-scope
attest-it admission gates promotion only when the gate, suite and signer-pin file
are detected; otherwise it is skipped. User-scope admission is not implemented. `run` checks status and a SHA-256 pin, not a seal. No live
physical presence proof is claimed. The [extraction boundary](toolfab/README.md) explains the
gaps and frames the older design documents.

There is no verified published npm/install route in this guide. Package release
is separate from tool approval: it follows a Version Packages pull request merged to main, stays 0.x until
the release check is removed, and remains unpublished here. This private GitHub source
can use npm OIDC authentication but cannot generate npm provenance attestations.
Preserved Git history and attest-it evidence do not establish npm publication.
See [repository release setup](../README.md).

## 1. Start with the need and discover alternatives

Suppose an agent repeatedly reads issue labels from one project to produce a
report that joins labels to a local dataset by stable label ID. Stable IDs are
an illustrative requirement of this report, not a toolfab product contract.
It first states the desired result and checks the registry and native commands.
If a native command already supplies those fields, it uses that command under
ordinary host permissions. If an approved registry tool fits, it checks the
sealed version, capability summary, required grants and limits.
Installation or a familiar name alone is insufficient evidence of approval.

Illustrative discovery feedback:

```text
Need: report current-project labels with stable IDs for joining, read-only.
Existing tool: issue-summary at sealed version A; includes label names and status.
Gap: A omits stable label IDs; names alone cannot supply the required join key.
Native alternatives checked: none supplies the complete joined report.
Curation: propose a small extension to issue-summary to include stable label IDs,
rather than duplicate its project reporting in a new tool.
Until that revision is sealed, keep A for covered name/status reports after checking
host grants; the ID-based join remains on hold. Organization-wide work is outside
this example.
```

If the gap is real, curation chooses among extending an existing tool,
consolidating overlapping tools, creating a new one or retiring an obsolete one.
The agent explains why reuse or a native command does not cover the intended
outcome. A partial match remains partial. Naming, discovery interfaces and the
way these decisions are recorded remain open (R1).

## 2. Prepare a toolbox project

The operator selects a toolbox repository, its reviewers and the hosts where
approved tools will be used. Toolfab's target scaffold creates a project with a
default language and an allowed language set, plus lint, typecheck and tests.
The first usable version must support shell and TypeScript; a chosen default
does not eliminate the other language's support.

The scaffold's own check command is the author's feedback loop. It must expose
assessment findings from toolprep alongside the project's validation, with
coverage gaps visible. Toolfab does not add its own shell or TypeScript evaluator.
The extracted `bash -n`/optional shellcheck gate is a stopgap, not delivery of
that feedback contract.

Before installation, the operator needs documented runtime requirements,
repository access, review roles, registry location, toolprep configuration,
credential handling and host integration steps. The setup commands and storage
contracts are not settled; no scaffold command is promised here (R2). No live
agent surface has been accepted for this journey (H1).

## 3. Author and iterate locally

The agent creates a proposal branch on the toolbox repository, stages the
issue-summary extension and writes tests first from the intended result. For
this example, tests should cover a successful read with stable label IDs used as
join keys, preservation of existing name/status reporting, an empty result and
failed authentication without fabricating data. Tests should also express the
intended read-only boundary. Durable comments explain the tool's purpose and limits.

The agent runs the toolbox project's own check command. Toolfab calls toolprep
for findings and the readiness record; toolprep owns reach policy, exceptions,
coverage and evaluator integration. Its process analysis covers the entrypoint
and its in-language imports. Findings keep locations and provenance for the
author's local iteration and the reviewer's SARIF view.

Illustrative author feedback, with descriptive rather than settled rule IDs:

```text
tools/issue-summary.ts:24 — network policy — error — deterministic
The request reaches api.other.example, outside the configured network allowlist.
Next action: remove the unintended request, or explain the required reach and
request a policy decision through toolprep's exception mechanism.
Submission: blocked by toolfab's rule over deterministic error findings.
Coverage: one configured statement cannot be expressed by this preset;
review the toolprep coverage report before drawing conclusions.
```

The agent fixes the proposal and reruns the same check. An exception, if needed,
is keyed by artifact and rule with a required reason in toolprep's policy
surface; it is not a hidden toolfab bypass. The exception/review presentation
and exact assessment binding still need an interface contract (R3).

A clean deterministic result does not imply complete coverage. Model-backed
findings remain labeled, and human attestations remain distinct evidence.
Neither an unexplained clean report nor a model answer alone approves the tool.

## 4. Prepare a reviewable change set

Toolfab's submit rule blocks submission when error-level deterministic findings
remain. Toolprep reports findings; it does not decide whether to submit. The
committed change set contains pending versions of one or more tools, including
several new tools; one new tool is the smallest set. One approval lands all
versions together. Terminal review is the first planned surface; a pull request
can be a later review surface.

The review includes the intended outcome, alternatives considered, source diff,
test/check evidence, SARIF findings and the toolprep readiness record attached
to the approval. The human should be able to see what is proposed and what the
host would need to grant without reconstructing it from a script.

Illustrative review summary:

```text
Proposal: extend issue-summary with stable label IDs for the report
Alternatives considered: approved A covers names/status but omits the join key;
no native alternative supplies the complete joined report. Extend the existing
tool instead of creating a duplicate.
Intended behavior: include stable IDs for joining, preserve name/status reporting
and never modify issues. Keep A for covered work until the revision is sealed.
Readiness from toolprep:
  Execute: the declared runtime and reported callees.
  Network: api.github.com.
  Read: project configuration; credential source identified for host review.
  Write: report file within the declared output directory.
  Credentials: read-only issue token required; no credential value in the review.
  Coverage/exceptions: attached report, with uncovered statements visible.
Evidence: toolbox check and intended-outcome tests attached for the candidate.
Review action: request changes, decline, or approve the change set.
```

This example does not assert that these capabilities or coverage were measured
for an actual tool. The real summary must come from toolprep, not an agent's
inference or toolfab's own checker. The reviewed candidate, readiness and seals
must bind to the same snapshot; the exchange details remain open (R3, R4).

The reviewer requests a change if, for example, a credential path is broader
than the stated purpose. The agent revises on the proposal branch, updates tests
and obtains fresh assessment. Review must make stale evidence recognizable.

## 5. Wait for the human, then record approval

In the target terminal experience, the user runs `toolfab approve` on the change
set and sees its tools, the diff against each published version and toolprep
SARIF, including model-based findings. The user gives one presence touch
(YubiKey or Touch ID). Vaultkeeper signs with the user's pinned key; attest-it
mints one seal per tool version, and all versions land together. One touch
authorizes the whole change set, and no tool runs without its own valid seal.
This experience is not implemented. The diffs and findings shown, signed digests
and sealed files must refer to the same immutable snapshot; any change fails
approval and requires a new review and approval. Rebase and conflict resolution
have the same consequence. No version in the change set may run before the
whole set is published. Signed evidence must prove membership and completed
publication; editable registry metadata cannot establish either. A run must
execute the verified content.
A merge is approval only if it produces those seals. Terminal approval is
planned first; pull request approval is later. A passing check, an open PR or a timer
is not approval. While review is pending, the previous sealed version remains
available; the pending version cannot run.

For the later pull request surface, pre-merge approval is a short-lived EdDSA
JWS over the entire patch and base commit, with expiry. The durable per-tool
seal is separate, minted over resulting files after merge, may reference the
pre-merge approval and never expires. The pre-merge approval must be unexpired
when the durable seal is issued. The issuer and expiry recovery remain open. Neither surface is implemented as this
contract today. See the [seal contract](toolfab/approval-contract.md).

The user pins the trusted signer public key and approval policy outside the
repository. Project-level tools and their policy location are deferred. Approval
and host permission are separate: the operator must establish the required
host grants. Notification and recovery after interrupted approval remain open.

## 6. Discover and use the approved tool autonomously

With a valid, matching, unrevoked seal and the required host grants, the agent
can use the tool for its documented purpose. Toolfab registers ordinary instances in
command-steering's external rule format so matching command shapes can suggest
the tool. Command-steering owns matching, delivery and invocation-time behavior;
toolfab neither defines a second matcher nor intercepts the invocation itself.

Illustrative advice delivered through that integration:

```text
After the extension is sealed, approved issue-summary includes stable label IDs
for this read-only report. See its registry entry, sealed version and required
host grants.
Organization-wide reporting remains outside its documented coverage.
```

This is an example of desired advice, not verified host output or runnable
command syntax. Exact registrations and live delivery need provider contracts
and per-surface evidence (R5, H1). Steering does not grant permissions or provide
a sandbox.

If this tool calls another registered tool, assessment composes the callee's
registry capability summary at that process boundary. Each process's
in-language imports remain its own assessment unit. Toolfab does not invent a
cross-language evaluator. Missing or stale callee summaries need visible
handling before the consumer relies on them (R3).

## 7. Reassess, revise and upgrade

Consumers trigger reassessment, for example on update, session start, CI or an
operator request. Toolfab calls toolprep against its recorded baseline; toolprep
does not supply a watcher or schedule jobs. The operator must know which
consumer triggers are configured, what evidence is fresh and what happens when
assessment is unavailable (R6).

Illustrative drift feedback:

```text
Candidate revision B compared with sealed version A:
Network reach adds uploads.example; credential reach adds a second token path.
Toolprep reports changed capabilities. Human review is needed.
Version A remains sealed and available; B has not been adopted.
```

A candidate that only changes formatting may produce quiet reassessment because
its semantic reach is unchanged. That is assessment evidence, not authority to
adopt unreviewed bytes. Revisions still require a committed change set, fresh
findings and readiness, human approval and a new seal. Host grants are reviewed when
needed; a new network host is not automatically allowed.

Upgrading toolfab or its integrations is a separate operator task. The release
must document version compatibility, preserved configuration, host trust review,
rollback and repeatable installation checks. This guide supplies no verified
upgrade command, compatibility layer or automatic migration (R7, H1).

## 8. Revoke, retire and curate over time

A sealed version must be revocable, so toolfab refuses it thereafter. The
propagation mechanism, in-flight invocations, dependent tools and offline hosts
need settled recovery behavior (R8). Revocation does not undo prior effects.
Retirement is a curation decision; replacements follow their own approval
handshake. The extracted local `revoke` command does not implement this seal
revocation contract.

Command-history mining can reveal recurring gaps, repeated redirects or unused
alternatives. Today the extracted miner reads current-project history. Broader
history collection, privacy, retention and candidate ranking are open (R1).
Mining proposes candidates; it never approves or publishes them.

To leave a toolbox or uninstall an integration, the operator needs an inventory
of active pins, dependents, grants and registrations, a documented disable/remove
path for each host and a decision about retained history. Those lifecycle
controls need design and live verification (R7, R8, H1). Do not delete shared
host configuration or infer that removing a package revokes tools everywhere.

## Journey steps that imply MVP scope

- Discovery of registry tools and native alternatives, with clear coverage and
  curation outcomes: reuse, extend, consolidate, create or retire.
- A toolbox scaffold supporting shell and TypeScript, a default and allowed set,
  lint/typecheck/tests and the project's own check command for feedback.
- A committed change set, toolprep findings/readiness attached to approval,
  and toolfab's submit rule blocking deterministic error findings.
- Human approval producing per-tool seals and readiness-derived capability
  summaries, with host grants explicitly separate.
- Discoverable autonomous use and ordinary command-steering registrations,
  validated on each claimed host surface.
- Consumer-triggered reassessment and meaningful drift reporting, without
  treating quiet reach changes as authority to adopt a revision.
- Revisions repeating review, seal revocation, recovery from interruption,
  upgrade/exit procedures and continuing curation through history candidates.

These are requirements implied by the target journey, not a delivery checklist
already completed. Implementation scope follows maintainer review of these documents.

## Not yet settled

| Item | Decision or evidence needed |
| --- | --- |
| R1 — Discovery and curation | Accept registry search/identity and alternative-selection behavior, plus history consent, redaction, retention and candidate presentation. Demonstrate reuse and partial coverage without duplicate proposals or secret disclosure. |
| R2 — Setup and scaffold | Accept runtime/platform requirements, toolbox location/roles, default and allowed languages, generated project layout and check command. Demonstrate shell and TypeScript projects from setup through feedback. |
| R3 — Assessment interface | Agree with toolprep on candidate identity, policy/exceptions, finding provenance, coverage/readiness exchange, freshness and callee-summary composition. Demonstrate errors, gaps, unavailable assessment and stale imported summaries without inventing results. |
| R4 — Review and registry | Accept evidence binding, allowed submit transitions, seal issuance, synchronization and retry/recovery rules. Demonstrate interrupted submission, rejection, changed candidates and pending approval without accidental adoption. |
| R5 — Steering registration | Agree on ordinary external rule registration, covered shapes, scope, update/removal and conflict behavior with command-steering. Demonstrate useful advice without local matcher semantics or implied host permission. |
| R6 — Reassessment | Select consumer triggers, baseline storage, drift delivery and unavailable/stale-evidence behavior. Demonstrate both added reach and quiet byte changes, preserving the sealed version until human review. |
| R7 — Distribution and upgrades | Accept installation, runtime/version compatibility, trust review, rollback and uninstall instructions for toolfab and integrations. Validate packaged upgrades without promising an unpublished install route or a compatibility shim. |
| R8 — Revocation and retirement | Accept revocation propagation, active/offline host behavior, dependent-tool handling, grant/registration cleanup and retained audit history. Demonstrate interruption recovery and withdrawal on each claimed surface. |
| H1 — Live host evidence | Record host/version/scope and observe installation, grants, model-visible discovery, approved use, failure, upgrade and withdrawal on each claimed CLI, desktop or IDE surface. Local tests and synthetic signing evidence do not settle this. |

The principles and complete journey await maintainer review. Independent review
and local documentation checks can inform that review; neither substitutes for
it or authorizes feature work, merge or publication.
