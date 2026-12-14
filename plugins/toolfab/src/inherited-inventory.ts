/** Read inherited registry status for discovery, without checking pins or granting permissions. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isArray, isRecord, parseRecord } from './input.ts';
import { isUserToolPath } from './user-state-dir.ts';
import { _registeredToolName } from '../../../packages/toolfab/src/lib/run-rule.ts';

/** Only fields used for discovery cross this seam; registry data remains untrusted. */
interface InventoryEntry { name: string; path: string; status: string; purpose: string; args: string; permissionRule: string }
/** A missing registry is ordinary; an unreadable or malformed one produces a discovery warning. */
export interface InventoryScope { entries: InventoryEntry[]; warning: boolean; path: string }
/** Read a whole scope atomically: a malformed entry invalidates the scope rather than hiding it. */
export function readInventoryScope(stateDir: string, userScope = false): InventoryScope {
  const path = join(stateDir, 'registry.json');
  try {
    const data = parseRecord(readFileSync(path, 'utf8'));
    if (!isArray(data['tools'])) throw new Error('invalid tools');
    const entries: InventoryEntry[] = [];
    for (const value of data['tools']) {
      if (value === null) continue;
      if (!isRecord(value) || typeof value['name'] !== 'string' || typeof value['path'] !== 'string' || typeof value['status'] !== 'string') throw new Error('invalid entry');
      const toolPath = value['path'];
      if (userScope && !isUserToolPath(toolPath)) continue;
      const identity = _registeredToolName({ name: value['name'], status: value['status'], approvedName: value['approvedName'], permissionRule: value['permissionRule'], path: value['path'] });
      const name = typeof identity === 'string' ? identity : value['name'];
      entries.push({ name, path: userScope ? toolPath.trim() : toolPath, status: value['status'], purpose: typeof value['purpose'] === 'string' ? value['purpose'] : '', args: typeof value['args'] === 'string' ? value['args'] : '', permissionRule: typeof value['permissionRule'] === 'string' ? value['permissionRule'] : '' });
    }
    return { entries, warning: false, path };
  } catch (error: unknown) {
    const missing = isRecord(error) && error['code'] === 'ENOENT';
    return { entries: [], warning: !missing, path };
  }
}
