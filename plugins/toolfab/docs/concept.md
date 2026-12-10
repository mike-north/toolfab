> **Inherited behavior:** This document describes the extracted predecessor implementation as it
> ships today. Invocation hooks, registry replacement prefixes, staged/live promotion, and attest-it
> are extraction debt, not governing principles. The [product principles](https://github.com/mike-north/toolfab/blob/main/docs/product-principles.md)
> and [integration guide](https://github.com/mike-north/toolfab/blob/main/docs/integration-guide.md) describe direction and are drafts pending
> maintainer review; the [ecosystem map](https://github.com/mike-north/toolfab/blob/main/AGENTS.md#ecosystem-map) governs ownership.

# The concept: a narrow tool for a broad command

Commands such as `gh api`, `curl`, `kubectl`, and `op read` expose much more than a single
operation. A blanket permission can grant more authority than a task needs; asking each time can
interrupt repeated work. The extracted plugin addresses that tension with small, purpose-built
scripts a human can inspect before granting a specific invocation path. The actual scope depends
on the script and its arguments, not its name or the grant alone.

## Choosing what to build

The [authoring checklist](../skills/toolfab/references/authoring-checklist.md) describes the
inherited rubric: a candidate may combine a pipeline, fill a missing native operation, enforce a
precondition, or make a bounded operation easier to permission. The curator first looks for an
existing tool or native command. `github-fleet-tools` is one source of pre-built GitHub tools.

A request made while an agent is blocked can bias it toward a broader script that unblocks the
task. The extracted workflow delegates the decision to a separate curator context when available.
The [curator](../agents/tool-curator.md) receives a capability brief and can return
`use-existing-tool`, `no-tool-needed`, or `curated` with a staging draft and registry entry. The
first two outcomes avoid creating another tool to maintain. The skill also describes a fallback
when the host cannot dispatch an agent.

## Review and change

The extracted workflow separates a draft from the live script. A human previews the current draft
before a local promotion; the CLI records a hash of the placed bytes and a settings grant. A later
revision can be staged while the existing live version remains available. Preview and apply are
separate invocations: apply rereads the draft, so an earlier preview does not bind later changes.

These mechanisms are guidance and local controls with limits, not a sandbox. The
[architecture](architecture.md) explains their operation and boundaries. The future toolbox
proposal, PR/merge approval, registry commit pin, and revert revocation are target contracts,
not features delivered by this extraction. See the [plugin README](../README.md) for setup and
commands.
