import { spawnSync } from 'node:child_process';
import { mkdirSync, symlinkSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { CLI, cleanupTmpDirs, newHome, newProj, runCli, writeProjectRegistry, writeLive } from './helpers.js';

afterAll(cleanupTmpDirs);

it('shows the same documented tool fields in JSON and a table', () => {
  const proj = newProj(); const home = newHome();
  const sha = writeLive(proj, 'sample', '#!/bin/bash\necho ok\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', purpose: 'Print a result', args: '<item>', scope: 'local files', example: 'npx toolfab run sample example' }]);
  const list = runCli(['list', '--json'], { proj, home });
  const show = runCli(['show', 'sample', '--json'], { proj, home });
  expect(show.status).toBe(0);
  const inventory: unknown = JSON.parse(list.stdout);
  const detail: unknown = JSON.parse(show.stdout);
  expect(inventory).toMatchObject({ schemaVersion: 1, scopes: expect.arrayContaining([expect.objectContaining({ tools: [expect.objectContaining({ example: "npx toolfab run sample example" }) as unknown] }) as unknown]) as unknown });
  expect(detail).toMatchObject({ schemaVersion: 1, tool: { name: 'sample', purpose: 'Print a result', usage: '<item>', example: 'npx toolfab run sample example', toolScope: 'local files', scope: 'project', status: 'approved', run: 'npx toolfab run sample' } });
  const table = runCli(['show', 'sample'], { proj, home });
  expect(table.status).toBe(0);
  for (const field of ['Print a result', '<item>', 'local files', 'approved', 'npx toolfab run sample example', 'npx toolfab run sample']) expect(table.stdout).toContain(field);
  mkdirSync(join(proj, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(proj, 'node_modules', '.bin', 'toolfab'));
  for (const command of ['npx toolfab run sample', 'npx toolfab run sample example', 'npx toolfab list']) {
    const result = spawnSync('/bin/sh', ['-c', command], { cwd: proj, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', CLAUDE_PROJECT_DIR: proj, PATH: `${proj}${delimiter}${process.env['PATH'] ?? ''}`, npm_config_offline: 'true' } });
    expect(result.status, result.stderr).toBe(0);
  }
});

it('reports an unknown name with exit 127 and a runnable list command', () => {
  const result = runCli(['show', 'missing'], { proj: newProj(), home: newHome() });
  expect(result.status).toBe(127);
  expect(result.stderr).toContain('npx toolfab list');
});

it('requires an example for a new draft and preserves it on revision', () => {
  const proj = newProj(); const home = newHome();
  const missing = runCli(['draft', 'sample'], { proj, home });
  expect(missing.status).toBe(1);
  expect(missing.stderr).toContain('--example');
  expect(runCli(['draft', 'sample', '--example', 'npx toolfab run sample item'], { proj, home }).status).toBe(0);
  expect(runCli(['draft', 'sample'], { proj, home }).status).toBe(0);
  const show = runCli(['show', 'sample', '--json'], { proj, home });
  expect(show.stdout).toContain('npx toolfab run sample item');
});

it('shows inherited entries without inventing an example', () => {
  const proj = newProj(); const home = newHome();
  writeProjectRegistry(proj, [{ name: 'old', path: 'scripts/agent-tools/old', status: 'draft' }]);
  const show = runCli(['show', 'old', '--json'], { proj, home });
  expect(show.status).toBe(0);
  expect(show.stdout).not.toContain('"example"');
  expect(runCli(['show', 'old'], { proj, home }).stdout).toContain('(absent)');
});

it('refuses duplicate or malformed matching identities', () => {
  const proj = newProj(); const home = newHome();
  writeProjectRegistry(proj, [
    { name: 'same', path: 'scripts/agent-tools/one', status: 'draft' },
    { name: 'same', path: 'scripts/agent-tools/two', status: 'draft' },
  ]);
  const show = runCli(['show', 'same'], { proj, home });
  expect(show.status).toBe(1);
  expect(show.stderr).toContain('npx toolfab list');
});
