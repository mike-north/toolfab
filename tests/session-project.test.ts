/**
 * The SessionStart hook tells `toolfab run` which project the session belongs
 * to. Claude Code gives hooks the project dir but not Bash commands, so the
 * hook exports TOOLFAB_PROJECT_DIR through CLAUDE_ENV_FILE, which Claude Code
 * sources before every Bash command of the session.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isArray, isRecord, parseRecord } from '../plugins/toolfab/src/input.ts';

const hook = resolve('plugins/toolfab/scripts/toolfab-session.mjs');
const cli = resolve('plugins/toolfab/scripts/toolfab.mjs');
const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function fixture(projectName = 'project') {
  const root = mkdtempSync(join(tmpdir(), 'session-project-')); roots.push(root);
  const project = join(root, projectName); const home = join(root, 'home');
  mkdirSync(project); mkdirSync(home);
  return { root, project, home, envFile: join(root, 'env.sh') };
}

function runHook(payload: Record<string, unknown>, env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [hook], { input: JSON.stringify(payload), encoding: 'utf8', env: { PATH: process.env['PATH'], ...env } });
}

/** What a Bash command of the session sees after Claude Code sources the env file. */
function sourced(envFile: string): string {
  const r = spawnSync('bash', ['-c', 'source "$1"; printf %s "$TOOLFAB_PROJECT_DIR"', 'x', envFile], { encoding: 'utf8' });
  return r.stdout;
}

describe('SessionStart exports the session project', () => {
  it('exports the host project dir so Bash commands see it exactly', () => {
    const { project, home, envFile } = fixture("it's a project");
    const r = runHook({ hook_event_name: 'SessionStart', source: 'startup', cwd: '/somewhere/else' }, { HOME: home, CLAUDE_PROJECT_DIR: project, CLAUDE_ENV_FILE: envFile });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(sourced(envFile)).toBe(project);
  });

  it('keeps what other hooks wrote to the env file', () => {
    const { project, home, envFile } = fixture();
    writeFileSync(envFile, 'export OTHER=1\n');
    runHook({ hook_event_name: 'SessionStart', source: 'startup' }, { HOME: home, CLAUDE_PROJECT_DIR: project, CLAUDE_ENV_FILE: envFile });
    expect(readFileSync(envFile, 'utf8')).toContain('export OTHER=1\n');
    expect(sourced(envFile)).toBe(project);
  });

  it('falls back to the starting directory only when the session is starting', () => {
    const { project, home, envFile } = fixture();
    runHook({ hook_event_name: 'SessionStart', source: 'startup', cwd: project }, { HOME: home, CLAUDE_ENV_FILE: envFile });
    expect(sourced(envFile)).toBe(project);
    const later = fixture();
    runHook({ hook_event_name: 'SessionStart', source: 'compact', cwd: later.project }, { HOME: later.home, CLAUDE_ENV_FILE: later.envFile });
    expect(existsSync(later.envFile)).toBe(false);
  });

  it('appends the plugin bin folder to PATH, after any global install', () => {
    const { project, home, envFile, root } = fixture();
    const plugin = join(root, "my plugin");
    runHook({ hook_event_name: 'SessionStart', source: 'startup' }, { HOME: home, CLAUDE_PROJECT_DIR: project, CLAUDE_ENV_FILE: envFile, CLAUDE_PLUGIN_ROOT: plugin });
    const r = spawnSync('bash', ['-c', 'PATH=/global/bin; source "$1"; printf %s "$PATH"', 'x', envFile], { encoding: 'utf8' });
    expect(r.stdout).toBe(`/global/bin:${join(plugin, 'bin')}`);
  });

  it('does nothing without an env file', () => {
    const { project, home } = fixture();
    const r = runHook({ hook_event_name: 'SessionStart', source: 'startup' }, { HOME: home, CLAUDE_PROJECT_DIR: project });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
  });

  it('is wired into the Claude manifest next to the inventory, and toolfab run then ignores cd', () => {
    const { project, home, envFile, root } = fixture();
    const plugin = resolve('plugins/toolfab');
    const manifest = parseRecord(readFileSync(join(plugin, 'hooks', 'claude.json'), 'utf8'));
    const hooks = manifest['hooks'];
    if (!isRecord(hooks) || !isArray(hooks['SessionStart'])) throw new Error('missing SessionStart');
    const commands = hooks['SessionStart'].flatMap((group) => isRecord(group) && isArray(group['hooks']) ? group['hooks'] : [])
      .map((h) => isRecord(h) ? h['command'] : undefined).filter((c): c is string => typeof c === 'string');
    expect(commands.some((c) => c.includes('toolfab-session.mjs'))).toBe(true);
    for (const command of commands) {
      const r = spawnSync('/bin/sh', ['-c', command], { input: JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', cwd: project }), encoding: 'utf8', env: { PATH: process.env['PATH'], HOME: home, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_PROJECT_DIR: project, CLAUDE_ENV_FILE: envFile } });
      expect(r.status, r.stderr).toBe(0);
    }
    // An approved tool in the session project, and a same-named one in a folder the agent cd's into.
    const tool = (dir: string, text: string) => {
      mkdirSync(join(dir, '.claude', 'toolfab'), { recursive: true });
      mkdirSync(join(dir, 'tools'), { recursive: true });
      writeFileSync(join(dir, 'tools', 'hello'), text); chmodSync(join(dir, 'tools', 'hello'), 0o444);
      const sha = createHash('sha256').update(text).digest('hex');
      writeFileSync(join(dir, '.claude', 'toolfab', 'registry.json'), JSON.stringify({ tools: [{ name: 'hello', path: 'tools/hello', status: 'approved', approvedSha256: sha, interpreter: 'bash' }] }));
    };
    tool(project, '#!/bin/bash\necho from-session-project\n');
    const other = join(root, 'other'); mkdirSync(other); tool(other, '#!/bin/bash\necho from-other\n');
    const r = spawnSync('bash', ['-c', 'source "$1"; cd "$2" && node "$3" run hello', 'x', envFile, other, cli], { encoding: 'utf8', env: { PATH: process.env['PATH'], HOME: home } });
    expect(r.stderr).toBe('');
    expect(r.stdout).toBe('from-session-project\n');
    // With no global install, the plugin's own toolfab is on PATH, so the
    // command the allow rule names runs as typed.
    const path = `${dirname(process.execPath)}:/usr/bin:/bin`;
    const bare = spawnSync('bash', ['-c', 'source "$1"; command -v toolfab; toolfab run hello', 'x', envFile], { encoding: 'utf8', env: { PATH: path, HOME: home } });
    expect(bare.stderr).toBe('');
    expect(bare.stdout).toBe(`${join(plugin, 'bin', 'toolfab')}\nfrom-session-project\n`);
  });
});
