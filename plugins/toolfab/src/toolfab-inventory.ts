/** Supply bounded SessionStart discovery from inherited registry status, never runtime authority. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { _needsInvocationPathQuoting, _unsupportedInvocationPathNote } from '../../../packages/toolfab/src/lib/invocation-path.ts';
import { _collectList } from '../../../packages/toolfab/src/commands/list.ts';
import { _sessionProjectDir } from '../../../packages/toolfab/src/commands/run.ts';
import { _fencedCommand } from '../../../packages/toolfab/src/lib/command-markdown.ts';
import { parseRecord } from './input.ts';
import { resolveHome, userStateDir } from './user-state-dir.ts';
import { sessionProject } from './session-project.ts';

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
function invocation(entry: { name: string; path: string; args: string; permissionRule: string }, projectedProject: string | null, stateDir?: string): string | null {
  const directPath = stateDir ? join(stateDir, entry.path) : entry.path;
  const validName = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(entry.name);
  const hostUsesRunRule = !process.argv.includes('--cursor') && (!!process.env['CLAUDE_PROJECT_DIR'] || projectedProject !== null);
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
  const input = parseRecord(readFileSync(0, 'utf8'));
  if (input['hook_event_name'] !== undefined && input['hook_event_name'] !== 'SessionStart' && input['hook_event_name'] !== 'sessionStart') return;
  const projectedProject = sessionProject(input, process.env);
  const previousProject = process.env['TOOLFAB_PROJECT_DIR'];
  if (projectedProject) process.env['TOOLFAB_PROJECT_DIR'] = projectedProject;
  const root = _sessionProjectDir() ?? ((typeof input['cwd'] === 'string' ? input['cwd'] : '') || process.cwd());
  const home = resolveHome();
  const userDir = home ? userStateDir(home, process.env, process.platform) : null;
  const { reports } = _collectList(root);
  if (previousProject === undefined) delete process.env['TOOLFAB_PROJECT_DIR'];
  else process.env['TOOLFAB_PROJECT_DIR'] = previousProject;
  const warnings = reports.filter((report) => report.parseError || report.malformed).map((report) => `Warning: ${report.label.toLowerCase()} registry ${warningPath(report.regPath)} is unreadable or malformed.`);
  // Keep registry order within each priority, giving pin-matching run guidance the most space.
  const entries = reports.flatMap((report) => report.tools.map((tool) => ({ report, tool })));
  const priority = (item: (typeof entries)[number]): number => item.tool.run === null ? 0 : item.tool.integrity === 'OK' ? 2 : 1;
  entries.sort((a, b) => priority(b) - priority(a));
  const lines = entries.map(({ report, tool }) => {
    const userScope = report.label === 'User';
    const scope = report.label.toLowerCase();
    const entry = { name: tool.name, path: tool.path, args: tool.usage, permissionRule: typeof tool.entry.permissionRule === 'string' ? tool.entry.permissionRule : '' };
    const draft = report.drafts.find((item) => item.entry === tool.entry);
    const notes = [tool.status === 'approved' ? '' : `status: ${clean(tool.status, 120)}`, draft ? `pending draft: ${draft.state}` : '', tool.shadowed ? 'shadowed by project tool' : '', tool.duplicate ? 'duplicate name' : '', tool.malformed ? 'malformed' : '', tool.identityUncertain ? 'identity uncertain' : '', tool.malformedMatch ? 'malformed matching entry' : ''].filter(Boolean);
    const call = tool.run === null ? null : invocation(entry, projectedProject, userScope ? userDir ?? undefined : undefined);
    const guidance = tool.run === null ? '' : call === null ? _unsupportedInvocationPathNote(userScope) : `run:\n\n${_fencedCommand(call)}`;
    return `${clean(tool.name, 120)} [${scope}] — ${clean(tool.purpose, 240)}${notes.map((note) => `; ${note}`).join('')}${guidance ? `; ${guidance}` : ''}`;
  });
  if (warnings.length === 0 && lines.length === 0) return;
  const result = [...warnings, ...(lines.length ? ['Toolfab inherited registry entries (status only; not execution authorization):'] : [])];
  const marker = 'Inventory truncated; inspect registries for remaining entries.';
  for (const line of lines) {
    if (Buffer.byteLength(output([...result, line, marker].join('\n'))) > OUTPUT_LIMIT) { result.push(marker); break; }
    result.push(line);
  }
  process.stdout.write(output(result.join('\n')));
}
try { main(); } catch { /* Discovery must never prevent a session from starting. */ }
