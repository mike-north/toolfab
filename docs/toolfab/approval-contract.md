# Tool approval and seals

This is the target contract for user-level tools. It is not implemented. Terminal
approval is the first planned surface; project-level tools and where their
approval policy lives are deferred.

A change set is a committed proposal containing pending versions of one or more
tools, including several new tools. A single new tool is the smallest change set.
One human approval lands the entire set at once and mints a separate durable attest-it seal for each tool version. The
target terminal experience is: the user runs `toolfab approve` on the change
set, sees its tools and review findings, then gives one presence touch (YubiKey
or Touch ID). Vaultkeeper signs with the user's pinned key and attest-it mints
one seal per tool. One touch authorizes the whole change set; no tool runs
without its own valid seal. This experience is not implemented. The human can
approve in a terminal or, later, on a pull request. A merge counts as
approval only if it produces the seals. A pending fix lives beside the published
sealed version, which remains usable until the replacement is approved. Approval
shows the diff against the published version and toolprep's SARIF, including any
model-based review. Toolfab never sends tool text to an outside provider.

The displayed diffs and findings, signed digests and sealed files must all refer
to the same immutable snapshot of the entire change set. The content shown to
the approver must be exactly the content sealed, including the full text of a
new tool and the changes against the published version for a revision. If any
part changes, approval fails and review and approval must be repeated. No version
from the set may run until the entire set is published; a partial or interrupted
publication does not make any of its new versions runnable. Signed evidence
must prove both the complete change-set membership and completed publication
for the selected version, bound to that same reviewed snapshot. A signer
authorized under the same pinned user policy as the tool seals must sign the
publication evidence. Run must verify that evidence; editable registry metadata
alone must never establish either.
The encoding of that evidence remains open. Previously published sealed
versions remain available subject to their own run conditions.

## What each seal covers

Each seal binds a claim for one tool version to the digest of that version's
resulting files. The digest must identify the content that toolfab will run;
toolfab owns the Git-aware hashing and the association of the claim with the
version. Attest-it is content-agnostic: it handles authorized signers and signs
and verifies claims over digests, without interpreting Git or tool content. The
exact file boundary and claim encoding remain to be specified; in particular,
whether a tool is the file or the registry entry is open. A seal is not a grant
of host permissions, a safety verdict, or proof of coverage. The readiness
record and capability summary come from toolprep, not from the seal itself.

The user pins the trusted signer public key and approval policy in user
configuration outside the repository. An authorized human, using signing key
access through vaultkeeper, can approve; vaultkeeper is the key-store facade
for providers such as 1Password with a per-access prompt, YubiKey and passkey.
The user controls the external trust and policy configuration. A proposal author
cannot make an unsealed version runnable merely by editing the repository.

Before toolfab runs a user-level tool, the version must have a valid seal from
an authorized signer under the pinned policy, the digest must match the content
to be run, and the version must not be revoked. Toolfab refuses missing, invalid,
mismatched and revoked seals, and executes the verified content itself: bytes
that differ from what was verified must not run. What additional executable
inputs must be covered is an open decision below; the boundary must be settled
before the target can be implemented. Each invocation must
have one unambiguous run-or-refuse outcome based on the selected version, its
seal, publication and revocation state, and host permissions. The required host
permissions must also be present; those are controlled by the host, separately
from approval. A sealed version
must be revocable, after which toolfab refuses it. Revocation distribution and
handling of already running processes remain open. The outcome for unknown
revocation status, and selection among user, project and legacy entries, remain
open below; the invocation contract cannot be complete until those decisions
are resolved.

Guards prevent accidents; until approval is unforgeable, they are not claimed
to stop a determined agent. The exact mechanism for invoking seal verification
is open, as is the boundary of the sealed content. Those details must be resolved
before the run contract can be implemented and verified.

## Later pull request review

A future pre-merge approval is a short-lived EdDSA JWS over the whole patch and
base commit, with an expiry. The durable per-tool seal is distinct: it is minted
over the resulting files after merge, may reference the pre-merge approval, and
never expires. The pre-merge approval must be unexpired when the durable seal
is issued. Who issues that seal and how to handle expiry remain open below. The
reviewed patch, findings, signed digests and resulting sealed
files must bind to the same immutable snapshot. A rebase, conflict resolution or
any other change to the patch, base or resulting files invalidates approval and
requires a fresh review and approval before publication. The JWS alone does not
authorize toolfab to run a tool. This pull request flow is not implemented.

## Current behavior

The extracted `approve` promotes one staged draft, shows a diff for a revision
in its preview, and pins the promoted file's SHA-256. Apply rereads the staged
file in a separate invocation; it does not bind the previewed bytes to the bytes
promoted. The target immutable snapshot requirement is not implemented.
Optional project-scope attest-it admission is selected only when the config
contains the recognized gate and suite and the signer-pin file exists; if any
are not detected, promotion skips admission. It is not user-level per-tool sealing. User-scope admission is not implemented.
`toolfab run` checks registry status and the file's SHA-256 pin and runs a
private copy; it does not verify a seal. The local `revoke` retires an entry and
removes its live file. It removes the grant unless another approved entry in a
consulted registry uses it; it does not implement the target seal revocation
contract. See [the integration guide](../integration-guide.md) for the broader
implementation boundary.

## Open decisions

- **Post-merge issuance:** Who issues the durable seal after merge, and how is
  an expired pre-merge approval handled? The pre-merge approval must be unexpired
  at issuance. Recommendation: if it has expired, obtain a new approval before
  issuing the seal. The issuer and expiry recovery are undecided.
- **Executable inputs:** What else must a seal cover when a tool sources helpers
  or reads launch inputs? Recommendation: include every executable input in the
  sealed set or refuse the tool. The exact boundary and handling are undecided.
- **Project and legacy entries:** What happens to them while only user-level tools
  are sealed, including a project entry with the same name as a sealed user tool?
  Recommendation: a project entry cannot shadow a sealed user tool. Selection
  and the treatment of other project and legacy entries remain undecided; the
  current implementation gives project entries precedence.
- **Revocation:** Who can revoke, and what does run do when revocation status is
  unknown? Recommendation: the user revokes, the record lives in user
  configuration, and run refuses when it cannot read the status. These choices
  are undecided.
- Where user-level approved tools live.
- How signing works when the author is on a remote machine.
- Whether a tool is the file or the registry entry, including the exact sealed file boundary.
- How a tool states its usage.
- Whether to use one personal key or one key per repository.
- Whether run verifies seals through a subprocess, library call or cache.
- Claim encoding, revocation propagation and recovery for offline hosts and interrupted change sets.
