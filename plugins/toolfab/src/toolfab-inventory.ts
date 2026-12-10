/** Supply bounded SessionStart discovery from inherited registry status, never runtime authority. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readInventoryScope } from './inherited-inventory.ts';
import { parseInput } from './input.ts';
import { activeUserStateDir, legacyUserStateDir, quoteInvocationPath, resolveHome, sameFile } from './user-state-dir.ts';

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
 * The command an agent types: `toolfab run <name>` when approve granted that rule and the host
 * is Claude Code (whose session hook sets up `toolfab run`), otherwise the path an older rule
 * names, followed by the argument summary when there is one.
 */
function invocation(entry: { name: string; path: string; args: string; permissionRule: string }, stateDir?: string): string {
  const byName =
    !process.argv.includes('--cursor') &&
    !!process.env['CLAUDE_PROJECT_DIR'] &&
    /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(entry.name) &&
    entry.permissionRule === `Bash(toolfab run ${entry.name}:*)`;
  const path = byName
    ? `toolfab run ${entry.name}`
    : stateDir ? quoteInvocationPath(clean(join(stateDir, entry.path), 500)) : clean(entry.path, 500);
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
  const userDir = home ? activeUserStateDir(home) : null;
  const user = userDir ? readInventoryScope(userDir, true) : undefined;
  const projectDir = join(root, '.claude', 'toolfab');
  const projectIsLegacy = home !== null && sameFile(projectDir, legacyUserStateDir(home));
  const project = projectIsLegacy || (user && sameFile(join(projectDir, 'registry.json'), user.path)) ? undefined : readInventoryScope(projectDir);
  const warnings = [project?.warning ? `Warning: project registry ${warningPath(project.path)} is unreadable or malformed.` : '', user?.warning ? `Warning: user registry ${warningPath(user.path)} is unreadable or malformed.` : ''].filter(Boolean);
  const names = new Set(project?.entries.map((entry) => entry.name) ?? []);
  const entries = [...(project?.entries ?? []).map((entry) => ({ entry, scope: 'project' })), ...(user?.entries ?? []).filter((entry) => !names.has(entry.name)).map((entry) => ({ entry, scope: 'user' }))];
  const seen = new Set<string>();
  const lines = entries.filter(({ entry }) => { if (seen.has(entry.name)) return false; seen.add(entry.name); return entry.status === 'approved'; }).map(({ entry, scope }) => `${clean(entry.name, 120)} [${scope}] — ${clean(entry.purpose, 240)}; run: ${invocation(entry, scope === 'user' ? userDir ?? undefined : undefined)}`);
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
