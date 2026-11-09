# Manual test: bare `/toolfab` forge entry

This current test design lives outside `docs/toolfab/` because that directory
contains historical extracted design references. It exercises the shipped
local staging and human-promotion flow. The repository inventory guard in
`tests/toolfab-bare-command.test.ts` cannot prove how an installed host resolves
slash commands; bare resolution is conditional on other installed names.

## Setup

Use a disposable project and isolated user configuration with the plugin from
this checkout installed. Ensure no other command or skill claims `toolfab`.
The tester should be able to inspect project and user registry state and the
host's visible replies. Do not use a real toolbox or permission grants.

## Bare invocation without a need

1. Start a fresh session with no capability need in its conversation. Enter
   exactly `/toolfab` with no arguments.
2. Verify that the toolfab skill loads and gives one visible "Nothing to forge"
   reply with a useful next step, such as describing a need or running
   `/toolfab:analyze`. If asked for a need, respond that there is none.
3. Fail if the skill does not resolve, a competing command handles it, the
   turn ends silently, or a draft is created without a need.

## Described capability and staging

1. In a fresh session describe a bounded recurring capability, then invoke
   `/toolfab` without arguments. Provide the need if the agent asks for it.
2. Verify that both project and user registries are checked. An approved tool
   and its exact invocation, or a suitable native mechanism identified by the
   curator, is a successful outcome. Use a separate uncovered capability to
   exercise staging if an alternative already covers the first one.
3. For an uncovered need that warrants a draft, verify dispatch to
   `tool-curator` with a capability brief, or the documented fallback if the
   host cannot dispatch. Confirm any authored draft and registry entry are in
   the appropriate staging scope; no agent writes the live path or commits a
   promotion. The user is directed to `/toolfab:approve` to review, and the
   committing promotion command is handed to the human to run in their own
   terminal. Inspect the preview and handoff only; do not run the promotion.
4. Fail if an agent promotes, writes a live tool, adds a grant, or treats a
   staged draft as approved and usable.

## Steering-originated context (pending, illustrative)

Command-steering's future pointer and its rename are separate work. Until that
integration exists, paste an illustrative message describing an uncovered
recurring command into a fresh session, then enter `/toolfab` without arguments.
Verify that the described capability is used as context and follows the same
existing-tool or staging path above. Once an actual steering pointer is shipped,
repeat end-to-end with its real verdict; this illustrative case is not evidence
that steering currently emits `/toolfab`.

## Cleanup and ledger

Discard the disposable project and isolated configuration after the test.
No host run has been performed for this design.

| Date | Tester | Host and version | Result |
|---|---|---|---|
| | | | |
