/** Supply bounded SessionStart discovery from inherited registry status, never runtime authority. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _needsInvocationPathQuoting, _unsupportedInvocationPathNote } from '../../../packages/toolfab/src/lib/invocation-path.ts';
import { _runRuleFor, _TOOL_NAME } from '../../../packages/toolfab/src/lib/run-rule.ts';
import { readInventoryScope } from './inherited-inventory.ts';
import { parseInput } from './input.ts';
import { isLegacyUserRegistryPath, resolveHome, sameFile, userStateDir } from './user-state-dir.ts';

/** The complete host output, including JSON framing and warnings, never exceeds this many bytes. */
const OUTPUT_LIMIT = 8192;
/** Registry text is single-line and bounded before it enters the host context. */
function clean(value: string, limit: number): string {
  return Array.from(value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ')).slice(0, limit).join('');
}
/** Keep both the root and registry filename recognizable when a long path must be shortened. */
function warningPath(path: string): string {
  const chars = Array.from(clean(path, 100000));
  return chars.length <= 500 ? chars.join('') : `${chars.slice(0, 240).join('')}...${chars.slice(-257).join('')}`;
}
/**
 * Use the run rule or the user-path fallback when the host sets up the CLI.
 * Withhold direct spellings that the invocation matcher cannot check.
 */
function invocation(entry: { identity: string; path: string; args: string; permissionRule: string }, stateDir?: string): string | null {
  const directPath = stateDir ? join(stateDir, entry.path) : entry.path;
  const validName = _TOOL_NAME.test(entry.identity);
  const hostUsesRunRule = !process.argv.includes('--cursor') && !!process.env['CLAUDE_PROJECT_DIR'];
  const needsQuoting = _needsInvocationPathQuoting(directPath);
  const byName = hostUsesRunRule && validName && (
    entry.permissionRule === _runRuleFor(entry.identity) ||
    (stateDir !== undefined && needsQuoting)
  );
  if (!byName && needsQuoting) return null;
  const path = byName ? `toolfab run ${entry.identity}` : clean(directPath, 500);
  const args = clean(entry.args, 160);
  return args.trim() ? `${path} ${args}` : path;
}
/** Format for the host before measuring, so JSON escaping also counts against the cap. */
function output(text: string): string {
  return process.argv.includes('--cursor') ? JSON.stringify({ additional_context: text }) : text;
}
/** Keep warnings ahead of entries, and drop whole entries deterministically when the cap is reached. */
function main(): void {
  if (process.env['CLAUDE_TOOLFAB_HOOK'] === 'off') return;
  const input = parseInput(readFileSync(0, 'utf8'));
  if (input.hook_event_name !== undefined && input.hook_event_name !== 'SessionStart' && input.hook_event_name !== 'sessionStart') return;
  const root = process.env['CLAUDE_PROJECT_DIR'] || process.env['CURSOR_PROJECT_DIR'] || (typeof input.cwd === 'string' ? input.cwd : '') || process.cwd();
  const home = resolveHome();
  const userDir = home ? userStateDir(home, process.env, process.platform) : null;
  const user = userDir ? readInventoryScope(userDir, true) : undefined;
  const projectDir = join(root, '.claude', 'toolfab');
  const homeProject = home !== null && sameFile(root, home);
  const project = user && sameFile(join(projectDir, 'registry.json'), user.path) ? undefined : readInventoryScope(projectDir);
  const warnings = [project?.warning ? `Warning: project registry ${warningPath(project.path)} is unreadable or malformed.` : '', user?.warning ? `Warning: user registry ${warningPath(user.path)} is unreadable or malformed.` : ''].filter(Boolean);
  const projectEntries = (project?.entries ?? []).filter((entry) => !homeProject || !isLegacyUserRegistryPath(entry.path));
  const names = new Set(projectEntries.map((entry) => entry.identity));
  const entries = [...projectEntries.map((entry) => ({ entry, scope: 'project' })), ...(user?.entries ?? []).filter((entry) => !names.has(entry.identity)).map((entry) => ({ entry, scope: 'user' }))];
  const seen = new Set<string>();
  const lines = entries.flatMap(({ entry, scope }) => {
    if (seen.has(entry.identity)) return [];
    seen.add(entry.identity);
    if (entry.status !== 'approved') return [];
    const userScope = scope === 'user';
    const call = invocation(entry, userScope ? userDir ?? undefined : undefined);
    const guidance = call === null ? _unsupportedInvocationPathNote(userScope) : `run: ${call}`;
    return [`${clean(entry.identity, 120)} [${scope}] — ${clean(entry.purpose, 240)}; ${guidance}`];
  });
  if (warnings.length === 0 && lines.length === 0) return;
  const result = [...warnings, ...(lines.length ? ['Toolfab inherited approved registry entries (status only; pins and permissions not verified):'] : [])];
  const marker = 'Inventory truncated; inspect registries for remaining entries.';
  for (const line of lines) {
    if (Buffer.byteLength(output([...result, line, marker].join('\n'))) > OUTPUT_LIMIT) { result.push(marker); break; }
    result.push(line);
  }
  process.stdout.write(output(result.join('\n')));
}
try { main(); } catch { /* Discovery must never prevent a session from starting. */ }
