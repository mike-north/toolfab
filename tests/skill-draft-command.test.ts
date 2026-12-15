import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs';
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

it('validates documented draft commands and registry examples through the CLI', () => {
  const skillRoot = 'plugins/toolfab/skills/toolfab';
  const skillDocs = readdirSync(skillRoot, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.md')).map((entry) => join(entry.parentPath, entry.name));
  const documents = ['README.md', 'packages/toolfab/README.md', ...skillDocs];
  const snippets: string[] = [];
  for (const path of documents) {
    const text = readFileSync(path, 'utf8');
    for (const match of text.matchAll(/```(?:sh|bash)\n([\s\S]*?)```/g)) {
      for (const line of (match[1] ?? '').split('\n')) {
        if (/^(?:npx )?toolfab draft .* --watch /.test(line)) expect(line, path).not.toMatch(/\s<name>(?:\s|$)/);
      }
    }
    for (const match of text.matchAll(/```(?:sh|bash)\n([\s\S]*?)```/g)) {
      const body = match[1] ?? '';
      if (/^(?:npx )?toolfab draft /m.test(body)) snippets.push(body.trim());
    }
    for (const match of text.matchAll(/`((?:npx )?toolfab draft <name>[^`]*)`/g)) if (match[1] && !match[1].includes('[options]')) snippets.push(match[1]);
    for (const match of text.matchAll(/"name":\s*"([^"]+)"[\s\S]*?"example":\s*"([^"]+)"/g)) {
      if (match[1] && match[2]) {
        const result = spawnSync(process.execPath, [CLI, 'draft', match[1], '--example', match[2]], { cwd: newProj(), encoding: 'utf8', env: { ...process.env, HOME: newHome(), USERPROFILE: newHome(), CLAUDE_PROJECT_DIR: '', TOOLFAB_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '', XDG_CONFIG_HOME: '' } });
        expect(result.status, `${path}: ${match[2]}: ${result.stderr}`).toBe(0);
      }
    }
  }
  expect(snippets.length).toBeGreaterThan(0);
  for (const snippet of snippets) {
    const project = newProj(); const home = newHome();
    mkdirSync(join(project, 'node_modules', '.bin'), { recursive: true });
    symlinkSync(CLI, join(project, 'node_modules', '.bin', 'toolfab'));
    const command = snippet.replaceAll('<name>', 'sample');
    if (!command.includes('--example')) {
      const initial = spawnSync(process.execPath, [CLI, 'draft', 'sample', '--example', 'npx toolfab run sample --help'], { cwd: project, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: project, CURSOR_PROJECT_DIR: '' } });
      expect(initial.status, initial.stderr).toBe(0);
    }
    const result = spawnSync('/bin/sh', ['-c', command], { cwd: project, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: project, CURSOR_PROJECT_DIR: '', PATH: `${join(project, 'node_modules', '.bin')}${delimiter}${process.env['PATH'] ?? ''}`, npm_config_offline: 'true' } });
    expect(result.status, `${snippet}: ${result.stderr}`).toBe(0);
  }
});
