import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { CLI, cleanupTmpDirs, newHome, newProj } from '../packages/toolfab/tests/helpers.js';

afterAll(cleanupTmpDirs);

it('runs the documented draft command as written', () => {
  const skill = readFileSync('plugins/toolfab/skills/toolfab/SKILL.md', 'utf8');
  const command = /```sh\n((?:npx )?toolfab draft pr-comments[\s\S]*?)\n```/.exec(skill)?.[1];
  expect(command).toBeDefined();
  if (!command) throw new Error('missing draft command');
  const project = newProj(); const home = newHome();
  mkdirSync(join(project, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(project, 'node_modules', '.bin', 'toolfab'));
  const result = spawnSync('/bin/sh', ['-c', command], { cwd: project, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: project, CURSOR_PROJECT_DIR: '', PATH: `${join(project, 'node_modules', '.bin')}${delimiter}${process.env['PATH'] ?? ''}`, npm_config_offline: 'true' } });
  expect(result.status, result.stderr).toBe(0);
});


it('documents the canonical example form', () => {
  const skill = readFileSync('plugins/toolfab/skills/toolfab/SKILL.md', 'utf8');
  const readme = readFileSync('packages/toolfab/README.md', 'utf8');
  expect(skill).toContain('npx toolfab run <name> [args]');
  expect(readme).toContain('npx toolfab run <name> [args]');
});
