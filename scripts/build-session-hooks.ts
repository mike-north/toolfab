/** Add SessionStart wiring to marketplace-generated hooks without changing their existing events. */
import { readFileSync, writeFileSync } from 'node:fs';
import { isRecord, parseRecord } from '../plugins/toolfab/src/input.ts';

/** This contribution is the single source for the inventory event across supported hosts. */
// The inventory comes first in each host. Only Claude Code sources an env
// file into later Bash commands, so only it gets the session-project export.
const hosts = [
  { name: 'claude', event: 'SessionStart', commands: ['"${CLAUDE_PLUGIN_ROOT}/scripts/toolfab-inventory.mjs"', '"${CLAUDE_PLUGIN_ROOT}/scripts/toolfab-session.mjs"'], cursor: false },
  { name: 'codex', event: 'SessionStart', commands: ['"${PLUGIN_ROOT}/scripts/toolfab-inventory.mjs"'], cursor: false },
  { name: 'cursor', event: 'sessionStart', commands: ['"${CURSOR_PLUGIN_ROOT}/scripts/toolfab-inventory.mjs" --cursor'], cursor: true },
];
for (const host of hosts) {
  const path = `plugins/toolfab/hooks/${host.name}.json`;
  const manifest = parseRecord(readFileSync(path, 'utf8'));
  const hooks = manifest['hooks'];
  if (!isRecord(hooks)) throw new Error(`Invalid hooks in ${path}`);
  hooks[host.event] = host.cursor
    ? host.commands.map((command) => ({ command }))
    : [{ hooks: host.commands.map((command) => ({ type: 'command', command })) }];
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}
