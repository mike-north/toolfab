import { spawnSync } from 'node:child_process';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { CLI, cleanupTmpDirs, newHome, newProj, revisionTool, runCli, writeLive, writeProjectRegistry, writeStaged, writeUserRegistry } from './helpers.js';

afterAll(cleanupTmpDirs);

it('uses the run project priority and does not let an unreadable user registry hide a selected project tool', () => {
  const project = newProj(); const other = newProj(); const home = newHome();
  const sha = writeLive(project, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(project, [{ ...revisionTool('sample', sha), interpreter: 'bash' }]);
  writeFileSync(join(home, '.config/toolfab/registry.json'), '{');
  const env = { TOOLFAB_PROJECT_DIR: project, CLAUDE_PROJECT_DIR: other };
  const list = runCli(['list', '--json'], { home, env });
  expect(list.stdout).toContain('sample');
  expect(list.stdout).toContain('npx toolfab run sample');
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
  expect(list.status).toBe(0);
  expect(list.stdout).not.toContain('"duplicate":true');
  expect(list.stdout).toContain('npx toolfab run sample');
  expect(runCli(['run', 'sample'], { proj: project, home }).stdout).toContain('user');
});

it('withholds commands and explains run refusals while preserving pending state', () => {
  const project = newProj(); const home = newHome();
  const sha = writeLive(project, 'sample', '#!/bin/bash\necho old\n');
  writeStaged(project, 'sample', '#!/bin/bash\necho next\n');
  writeProjectRegistry(project, [{ ...revisionTool('sample', sha), interpreter: 'bash' }]);
  writeLive(project, 'sample', '#!/bin/bash\necho changed\n');
  const list = runCli(['list'], { proj: project, home });
  expect(list.stdout).toContain('live-drifted-too');
  expect(list.stdout).toContain('Not runnable:');
  expect(list.stdout).not.toContain('npx toolfab run sample');
});

it('prints an explicit project command in a plain terminal', () => {
  const project = newProj(); const home = newHome();
  const sha = writeLive(project, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(project, [{ ...revisionTool('sample', sha), interpreter: 'bash' }]);
  const list = runCli(['list'], { cwd: project, home });
  expect(list.stdout).toContain(`npx toolfab run --project ${project} sample`);
  expect(list.stdout).toMatch(/```sh\nnpx toolfab run --project/);
  const command = /^```sh\n(npx toolfab run --project [^\n]+)\n```$/m.exec(list.stdout)?.[1];
  expect(command).toBeDefined();
  if (!command) throw new Error('missing run command');
  mkdirSync(join(project, 'node_modules/.bin'), { recursive: true });
  symlinkSync(CLI, join(project, 'node_modules/.bin/toolfab'));
  const result = spawnSync('/bin/sh', ['-c', command], { cwd: project, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '', npm_config_offline: 'true' } });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe('selected\n');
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
