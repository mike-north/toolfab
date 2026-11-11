# Security policy

toolfab stages, hashes and records tools that an agent proposes and a human approves, and it
installs hooks that run on a host, so reports about it are taken seriously.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub private vulnerability reporting: open the
repository's **Security** tab and choose **Report a vulnerability**. Do not open a public issue or
pull request for a suspected vulnerability.

Include the affected version, the Node.js version, the host (Claude Code, Codex or Cursor), a
minimal way to reproduce the problem, and what you observed.

## What counts as a security issue

Examples of problems worth reporting privately:

- A way for an agent to approve, promote or modify a tool without the human approval step, or to
  make the registry record a pin that does not match the approved content.
- A way to run a staged, revoked or modified tool as if it were still approved.
- A path traversal, symlink or permission flaw that lets staging, promotion or revocation write or
  read outside the intended project or user scope.
- Output that leaks secrets from command history or tool content.
- Tooling in this repository that could be made to execute untrusted input or leak credentials.

Bugs in shell parsing, command analysis or invocation-time steering usually belong to sh-ast,
sh-analysis or command-steering; tell us too if toolfab is affected.

## Supported versions

The project is in the 0.x series and has no published packages yet. Once there are, fixes land in
the latest 0.x release only.

## What to expect

This is a volunteer-maintained project. We will acknowledge a report, assess it, and keep you
informed of progress. We credit reporters in the release notes unless you prefer otherwise. Please
allow a reasonable period to publish a fix before disclosing details publicly.
