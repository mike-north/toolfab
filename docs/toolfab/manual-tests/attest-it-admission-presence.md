# Manual test: attest-it admission presence

Run [attest-it-admission-presence.sh](attest-it-admission-presence.sh) in your own
macOS terminal with `/bin/bash`, Node.js 20 or later, npm, git, and `ykman` on
`PATH`:

```sh
/bin/bash docs/toolfab/manual-tests/attest-it-admission-presence.sh
```

The script installs `toolfab@0.3.0` and its published `attest-it@0.10.1`
dependency into a temporary directory. It uses a temporary Git repository,
`ATTEST_IT_HOME`, and `HOME`: the latter also isolates attest-it's legacy
filesystem-key default, which does not honor `ATTEST_IT_HOME`. The temporary
workspace is removed on exit; a short result file remains at the absolute path
printed at the start and end. It contains PASS, FAIL or SKIPPED for each check.

Use a YubiKey with a **preconfigured, touch-required HMAC-SHA1 challenge-response
slot 2**. The published identity creation command uses slot 2. Do not configure
the device during this test. Select YubiKey storage, not 1Password or Keychain;
the script disables the `op` and `security` commands for this run to prevent
writes to those stores. Only report a touch
as observed if the signature actually requested and received it. Cancelling or
interrupting before the hardware prompt leaves the cancellation check skipped.

## Published-version limitations

This procedure tests the inherited [admission design](../attest-it-admission.md),
not the current lifecycle contract. The packages do **not** currently establish
the three desired guarantees:

- `approve --setup` generates a shell `for` loop as the suite command, but
  `attest-it run` executes its first word as a program, without a shell. With
  these published versions the suite fails with `spawn for ENOENT` before a
  presence prompt. The script records the failed attempt; it does not rewrite
  the generated suite to hide the problem. Moreover, `run` signs an attestation
  with a separate legacy default filesystem key before reaching the identity
  seal prompt, so a configured YubiKey identity alone is insufficient.
- The synthetic check proves only that a valid self-enrolled signature is
  rejected while the original signer pin remains unchanged. The pin lives in
  the same repository and toolfab checks that it is committed, not that its
  commit is trusted. The script then replaces and commits the pin and retries approval. With
  the published versions, the synthetic identity is accepted, so this check
  reports FAIL.
- Setup accepts YubiKey or 1Password by provider type; it does not verify that
  every use requires a touch or biometric. Only a real observed action can
  establish that behavior for the device and configuration under test.

The script never treats a prompt or a successful command alone as evidence of a
touch. A skipped check is not a pass. The result does not establish an
agent-independent approval channel or protect a signer pin from replacement.

## Ledger

| Date | Tester | Result |
|---|---|---|
| _(fill in when run)_ | | |
