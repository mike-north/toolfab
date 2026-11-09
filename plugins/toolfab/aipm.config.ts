/** Marketplace metadata describes the preserved extracted plugin; it does not define a library API. */
import { defineConfig } from '@ai-plugin-marketplace/core';
import identity from './version.json' with { type: 'json' };

export default defineConfig({
  version: identity.version,
  targets: ['claude', 'cursor', 'codex', 'open-plugins'],
  description:
    "Guides an agent to forge narrow, single-purpose, user-approvable scripts instead of hand-assembling broad escape-hatch commands (gh api, raw curl, aws/gcloud/kubectl). A PreToolUse hook redirects watched commands to an already-approved script when one covers them, and hard-blocks any approved script whose contents changed since approval (sha256-pinned). A PostToolUse hook logs Bash usage so /toolfab:analyze can mine it for tools worth building; a tool-curator sub-agent adjudicates desired capabilities (existing tool, native porcelain, or curate the toolbox) and authors staging drafts; /toolfab:approve runs the proofread-then-allowlist handshake.",
  keywords: ['permissions', 'hooks', 'bash', 'scripts', 'allowlist', 'gh', 'agents', 'security'],
});
