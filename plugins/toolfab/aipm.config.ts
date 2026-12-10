/** Marketplace metadata describes the preserved extracted plugin; it does not define a library API. */
import { defineConfig } from '@ai-plugin-marketplace/core';
import identity from './version.json' with { type: 'json' };

export default defineConfig({
  version: identity.version,
  targets: ['claude', 'cursor', 'codex', 'open-plugins'],
  description:
    "Drafts, approves, and runs narrow tools. Registry replacement prefixes redirect shell commands to the approved tool and generate host policy. Toolfab verifies the installed script against its approved SHA-256.",
  keywords: ['permissions', 'hooks', 'bash', 'scripts', 'allowlist', 'gh', 'agents', 'security'],
});
