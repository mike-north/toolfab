/** Read inherited registry status for discovery, without checking pins or granting permissions. */
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isArray, isRecord, parseRecord } from './input.ts';

/** Only fields used for discovery cross this seam; registry data remains untrusted. */
interface InventoryEntry { name: string; path: string; status: string; purpose: string; args: string; permissionRule: string }
/** A missing registry is ordinary; a malformed or unreadable registry is visible to the agent. */
export interface InventoryScope { entries: InventoryEntry[]; warning: boolean; path: string }
/** Read a whole scope atomically: a malformed entry invalidates the scope rather than hiding it. */
export function readInventoryScope(root: string): InventoryScope {
  const path = join(root, '.claude', 'toolfab', 'registry.json');
  try {
    const data = parseRecord(readFileSync(path, 'utf8'));
    if (!isArray(data['tools'])) throw new Error('invalid tools');
    const entries: InventoryEntry[] = [];
    for (const value of data['tools']) {
      if (value === null) continue;
      if (!isRecord(value) || typeof value['name'] !== 'string' || typeof value['path'] !== 'string' || typeof value['status'] !== 'string') throw new Error('invalid entry');
      entries.push({ name: value['name'], path: value['path'], status: value['status'], purpose: typeof value['purpose'] === 'string' ? value['purpose'] : '', args: typeof value['args'] === 'string' ? value['args'] : '', permissionRule: typeof value['permissionRule'] === 'string' ? value['permissionRule'] : '' });
    }
    return { entries, warning: false, path };
  } catch (error: unknown) {
    const missing = isRecord(error) && error['code'] === 'ENOENT';
    return { entries: [], warning: !missing, path };
  }
}
/** A registry reached through two roots is user scope, including symlinked roots. */
export function sameRegistry(a: string, b: string): boolean {
  try { const left = statSync(a); const right = statSync(b); return left.dev === right.dev && left.ino === right.ino; } catch { return resolve(a) === resolve(b); }
}
