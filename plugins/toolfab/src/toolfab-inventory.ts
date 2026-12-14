/** Supply bounded SessionStart discovery from inherited registry status, never runtime authority. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _needsInvocationPathQuoting, _unsupportedInvocationPathNote } from '../../../packages/toolfab/src/lib/invocation-path.ts';
import { _collectList } from '../../../packages/toolfab/src/commands/list.ts';
import { parseInput } from './input.ts';
import { isUserToolPath, resolveHome, userStateDir } from './user-state-dir.ts';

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
function invocation(entry: { name: string; path: string; args: string; permissionRule: string }, stateDir?: string): string | null {
  const directPath = stateDir ? join(stateDir, entry.path) : entry.path;
  const validName = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(entry.name);
  const hostUsesRunRule = !process.argv.includes('--cursor') && !!process.env['CLAUDE_PROJECT_DIR'];
  const needsQuoting = _needsInvocationPathQuoting(directPath);
  const byName = hostUsesRunRule && validName && (
    entry.permissionRule === `Bash(toolfab run ${entry.name}:*)` ||
    (stateDir !== undefined && needsQuoting)
  );
  if (!byName && needsQuoting) return null;
  const path = byName ? `toolfab run ${entry.name}` : clean(directPath, 500);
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
  const { reports } = _collectList(root);
  const warnings = reports.filter((report) => report.parseError).map((report) => `Warning: ${report.label.toLowerCase()} registry ${warningPath(report.regPath)} is unreadable or malformed.`);
  const project = reports.find((report) => report.label === 'Project');
  const user = reports.find((report) => report.label === 'User');
  const toEntry = (tool: NonNullable<typeof project>['tools'][number]) => {
    const { entry, identity } = tool;
    if (typeof identity !== 'string' || typeof entry.path !== 'string' || typeof entry.status !== 'string') return null;
    return { name: tool.name, path: tool.path, status: tool.status, purpose: tool.purpose, args: tool.usage, permissionRule: typeof entry.permissionRule === 'string' ? entry.permissionRule : '' };
  };
  const projectEntries = (project?.tools ?? []).map(toEntry).filter((entry) => entry !== null);
  const userEntries = (user?.tools ?? []).map(toEntry).filter((entry) => entry !== null).filter((entry) => isUserToolPath(entry.path));
  const names = new Set(projectEntries.map((entry) => entry.name));
  const entries = [...projectEntries.map((entry) => ({ entry, scope: 'project' })), ...userEntries.filter((entry) => !names.has(entry.name)).map((entry) => ({ entry, scope: 'user' }))];
  const seen = new Set<string>();
  const lines = entries.flatMap(({ entry, scope }) => {
    if (seen.has(entry.name)) return [];
    seen.add(entry.name);
    if (entry.status !== 'approved') return [];
    const userScope = scope === 'user';
    const call = invocation(entry, userScope ? userDir ?? undefined : undefined);
    const guidance = call === null ? _unsupportedInvocationPathNote(userScope) : `run: ${call}`;
    return [`${clean(entry.name, 120)} [${scope}] — ${clean(entry.purpose, 240)}; ${guidance}`];
  });
  if (warnings.length === 0 && lines.length === 0) return;
  const result = [...warnings, ...(lines.length ? ['Toolfab inherited approved registry entries (status only; not execution authorization):'] : [])];
  const marker = 'Inventory truncated; inspect registries for remaining entries.';
  for (const line of lines) {
    if (Buffer.byteLength(output([...result, line, marker].join('\n'))) > OUTPUT_LIMIT) { result.push(marker); break; }
    result.push(line);
  }
  process.stdout.write(output(result.join('\n')));
}
try { main(); } catch { /* Discovery must never prevent a session from starting. */ }
