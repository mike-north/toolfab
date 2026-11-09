/** Add SessionStart wiring to marketplace-generated hooks without changing their existing events. */
import { readFileSync, writeFileSync } from 'node:fs';
import { isRecord, parseRecord } from '../plugins/toolfab/src/input.ts';

/** This contribution is the single source for the inventory event across supported hosts. */
const hosts = [
  { name: 'claude', event: 'SessionStart', command: '"${CLAUDE_PLUGIN_ROOT}/scripts/toolfab-inventory.mjs"', cursor: false },
  { name: 'codex', event: 'SessionStart', command: '"${PLUGIN_ROOT}/scripts/toolfab-inventory.mjs"', cursor: false },
  { name: 'cursor', event: 'sessionStart', command: '"${CURSOR_PLUGIN_ROOT}/scripts/toolfab-inventory.mjs" --cursor', cursor: true },
];
for (const host of hosts) {
  const path = `plugins/toolfab/hooks/${host.name}.json`;
  const manifest = parseRecord(readFileSync(path, 'utf8'));
  const hooks = manifest['hooks'];
  if (!isRecord(hooks)) throw new Error(`Invalid hooks in ${path}`);
  hooks[host.event] = host.cursor ? [{ command: host.command }] : [{ hooks: [{ type: 'command', command: host.command }] }];
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}
