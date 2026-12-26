import { spawnSync } from 'node:child_process';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { cleanupTmpDirs, newHome, newProj, REPO_ROOT, revisionTool, runCli, writeLive, writeProjectRegistry, writeStaged, writeUserRegistry } from './helpers.js';

afterAll(cleanupTmpDirs);

it.each(['unrelated', 'selected'])('ignores deeply nested unreported metadata on the %s entry', (target) => {
  const project = newProj(); const home = newHome();
  const sha = writeLive(project, 'sample', '#!/bin/bash\necho selected\n');
  const nested = '['.repeat(100000) + '0' + ']'.repeat(100000);
  const selected = JSON.stringify({ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', purpose: 'Selected tool', example: 'npx toolfab run sample' });
  const other = JSON.stringify({ name: 'other', path: 'scripts/agent-tools/other', status: 'draft', purpose: 'Other tool' });
  const withMetadata = (entry: string): string => entry.slice(0, -1) + ',"unused":' + nested + '}';
  const tools = target === 'selected' ? [withMetadata(selected), other] : [selected, withMetadata(other)];
  writeFileSync(join(project, '.claude/toolfab/registry.json'), '{"tools":[' + tools.join(',') + ']}');
  const list = runCli(['list', '--json'], { proj: project, home });
  const show = runCli(['show', 'sample', '--json'], { proj: project, home });
  expect.soft(list.status, list.stderr).toBe(0);
  expect.soft(show.status, show.stderr).toBe(0);
  if (list.status !== 0 || show.status !== 0) return;
  expect(list.stdout).not.toContain('"unused"');
  expect(JSON.parse(list.stdout) as unknown).toMatchObject({ scopes: expect.arrayContaining([expect.objectContaining({ scope: 'project', tools: expect.arrayContaining([expect.objectContaining({ name: 'sample', run: 'npx toolfab run sample' }) as unknown, expect.objectContaining({ name: 'other', status: 'draft' }) as unknown]) as unknown }) as unknown]) as unknown });
  expect(show.stdout).not.toContain('"unused"');
  expect(JSON.parse(show.stdout) as unknown).toMatchObject({ tool: { name: 'sample', purpose: 'Selected tool', run: 'npx toolfab run sample' } });
});

it.each(['not a directory', 'symlink loop', 'dangling link'])('matches run while session discovery preserves its warning for %s', (kind) => {
  const project = newProj(); const home = newHome();
  const state = join(project, '.claude/toolfab');
  const regPath = join(state, 'registry.json');
  if (kind === 'not a directory') {
    rmSync(state, { recursive: true });
    writeFileSync(state, 'not a directory');
  } else {
    symlinkSync(kind === 'symlink loop' ? 'registry.json' : 'missing', regPath);
  }
  const bytes = '#!/bin/bash\necho personal\n';
  writeFileSync(join(home, '.config/toolfab/use-only-toolfab-to-run/sample'), bytes);
  writeUserRegistry(home, [{ name: 'sample', path: 'use-only-toolfab-to-run/sample', status: 'approved', approvedSha256: createHash('sha256').update(bytes).digest('hex'), interpreter: 'bash', example: 'npx toolfab run sample', purpose: 'Personal selection' }]);
  const options = { proj: project, home };
  const run = runCli(['run', 'sample'], options);
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe('personal\n');
  expect(run.stderr).toBe('');
  const show = runCli(['show', 'sample', '--json'], options);
  expect(show.status, show.stderr).toBe(0);
  expect(JSON.parse(show.stdout) as unknown).toMatchObject({ tool: { scope: 'user', purpose: 'Personal selection', run: 'npx toolfab run sample' } });
  const list = runCli(['list', '--json'], options);
  expect(list.status, list.stderr).toBe(1);
  expect(JSON.parse(list.stdout) as unknown).toMatchObject({ scopes: expect.arrayContaining([expect.objectContaining({ scope: 'user', tools: [expect.objectContaining({ name: 'sample', run: 'npx toolfab run sample', shadowed: false }) as unknown] }) as unknown]) as unknown });
  const session = spawnSync(process.execPath, [join(REPO_ROOT, 'plugins/toolfab/scripts/toolfab-inventory.mjs')], { cwd: project, input: JSON.stringify({ hook_event_name: 'SessionStart', cwd: project }), encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', APPDATA: '', CLAUDE_PROJECT_DIR: project, TOOLFAB_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' } });
  expect(session.status, session.stderr).toBe(0);
  expect(session.stdout).toContain('Warning: project registry');
  expect(session.stdout).toContain('sample [user]');
  expect(session.stdout).not.toContain('run:');
});

it('shows the selected entry pending draft state in text and JSON', () => {
  const project = newProj(); const home = newHome();
  const sha = writeLive(project, 'sample', '#!/bin/bash\necho live\n');
  writeStaged(project, 'sample', '#!/bin/bash\necho pending\n');
  writeProjectRegistry(project, [{ ...revisionTool('sample', sha), interpreter: 'bash' }]);
  const json: unknown = JSON.parse(runCli(['show', 'sample', '--json'], { proj: project, home }).stdout);
  expect(json).toMatchObject({ tool: { pendingDraft: { state: 'pending', note: 'proposed revision' } } });
  expect(runCli(['show', 'sample'], { proj: project, home }).stdout).toContain('| pending draft | pending |');
});

it.each(['draft', 'approved'])('lists and shows a large %s registry without repeated registry scans', (status) => {
  const project = newProj(); const home = newHome();
  writeProjectRegistry(project, Array.from({ length: 3000 }, (_, index) => ({ name: `draft-${String(index)}`, path: `scripts/agent-tools/draft-${String(index)}`, status })));
  for (const args of [['list', '--json'], ['show', 'draft-2999', '--json']]) {
    const start = performance.now();
    const result = runCli(args, { proj: project, home });
    const elapsed = performance.now() - start;
    expect(result.status, result.stderr).toBe(status === 'approved' && args[0] === 'list' ? 1 : 0);
    expect(result.stdout).toContain('draft-2999');
    expect(elapsed, `${args[0] ?? 'command'} took ${String(Math.round(elapsed))}ms`).toBeLessThan(2000);
  }
}, 20000);

it('retains the original list command for approved entries regardless of file integrity', () => {
  const project = newProj(); const home = newHome();
  writeProjectRegistry(project, [{ name: 'missing', path: 'scripts/agent-tools/missing', status: 'approved' }]);
  const list = runCli(['list', '--json'], { proj: project, home });
  expect(list.stdout).toContain('"run":"npx toolfab run missing"');
  expect(list.stdout).not.toContain('Not runnable');
});

it('uses the run project priority and does not let an unreadable user registry hide a selected project tool', () => {
  const project = newProj(); const other = newProj(); const home = newHome();
  const sha = writeLive(project, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(project, [{ ...revisionTool('sample', sha), interpreter: 'bash' }]);
  writeFileSync(join(home, '.config/toolfab/registry.json'), '{');
  const env = { TOOLFAB_PROJECT_DIR: project, CLAUDE_PROJECT_DIR: other };
  const list = runCli(['list', '--json'], { home, env });
  expect(list.stdout).toContain('sample');
  expect(list.stdout).toContain('"run":"toolfab run sample"');
  expect(runCli(['run', 'sample'], { home, env }).stdout).toContain('selected');
});

it('ignores legacy user duplicates and dangling project registry links', () => {
  const project = newProj(); const home = newHome();
  symlinkSync(join(project, 'absent'), join(project, '.claude/toolfab/registry.json'));
  const content = '#!/bin/bash\necho user\n';
  writeFileSync(join(home, '.config/toolfab/use-only-toolfab-to-run/sample'), content);
  const sha = writeLive(newProj(), 'hash', content);
  writeUserRegistry(home, [{ name: 'sample', path: 'tools/sample', status: 'approved' }, { name: 'sample', path: 'use-only-toolfab-to-run/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash' }]);
  const list = runCli(['list', '--json'], { proj: project, home });
  expect(list.status).toBe(1);
  expect(list.stdout).not.toContain('"duplicate":true');
  expect(list.stdout).toContain('npx toolfab run sample');
  expect(runCli(['run', 'sample'], { proj: project, home }).stdout).toContain('user');
});

it('marks the personal entry selected in a plain terminal when the project has the same name', () => {
  const project = newProj(); const home = newHome();
  const content = '#!/bin/bash\necho selected\n';
  const sha = writeLive(project, 'sample', content);
  writeProjectRegistry(project, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash' }]);
  writeFileSync(join(home, '.config/toolfab/use-only-toolfab-to-run/sample'), content);
  writeUserRegistry(home, [{ name: 'sample', path: 'use-only-toolfab-to-run/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash' }]);
  const result = runCli(['list', '--json'], { cwd: project, home });
  const data: unknown = JSON.parse(result.stdout);
  expect(data).toMatchObject({ scopes: expect.arrayContaining([expect.objectContaining({ scope: 'user', tools: [expect.objectContaining({ name: 'sample', shadowed: false, run: 'npx toolfab run sample' }) as unknown] }) as unknown]) as unknown });
  expect(runCli(['show', 'sample'], { cwd: project, home }).stdout).not.toContain('different tool than list');
});

it('reports the selected project path when its registry is shared with the personal registry', () => {
  const project = newProj(); const other = newProj(); const home = newHome();
  writeUserRegistry(home, []);
  symlinkSync(join(home, '.config/toolfab/registry.json'), join(project, '.claude/toolfab/registry.json'));
  const result = runCli(['list', '--json'], { home, env: { TOOLFAB_PROJECT_DIR: project, CLAUDE_PROJECT_DIR: other } });
  const data: unknown = JSON.parse(result.stdout);
  expect(data).toMatchObject({ scopes: expect.arrayContaining([expect.objectContaining({ scope: 'project', registry: { path: join(project, '.claude/toolfab/registry.json'), status: 'shared' } }) as unknown]) as unknown });
});

it('does not report a shared project registry when host project paths are unusable', () => {
  const project = newProj(); const home = newHome();
  writeUserRegistry(home, []);
  symlinkSync(join(home, '.config/toolfab/registry.json'), join(project, '.claude/toolfab/registry.json'));
  const result = runCli(['list', '--json'], { cwd: project, home, env: { TOOLFAB_PROJECT_DIR: 'relative', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' } });
  const data: unknown = JSON.parse(result.stdout);
  expect(data).toMatchObject({ scopes: [expect.objectContaining({ scope: 'user' }) as unknown] });
});

it('compares an explicit inventory root against the selected session registry', () => {
  const project = newProj(); const inventory = newProj(); const home = newHome();
  const bytes = '#!/bin/bash\necho selected\n';
  const sha = writeLive(project, 'sample', bytes);
  writeProjectRegistry(project, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash' }]);
  writeFileSync(join(home, '.config/toolfab/use-only-toolfab-to-run/sample'), bytes);
  writeUserRegistry(home, [{ name: 'sample', path: 'use-only-toolfab-to-run/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash' }]);
  const program = `
    import { createJiti } from 'jiti';
    const jiti = createJiti(import.meta.url);
    const { _collectList } = await jiti.import(process.argv[1]);
    const user = _collectList(process.argv[2]).reports.find((report) => report.label === 'User');
    process.stdout.write(JSON.stringify(user?.tools.map(({ name, run, shadowed }) => ({ name, run, shadowed }))));
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', program, join(REPO_ROOT, 'packages/toolfab/src/commands/list.ts'), inventory], {
    cwd: REPO_ROOT,
    env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', APPDATA: '', TOOLFAB_PROJECT_DIR: project, CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' },
    encoding: 'utf8',
  });
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout) as unknown).toEqual([{ name: 'sample', run: null, shadowed: true }]);
});
