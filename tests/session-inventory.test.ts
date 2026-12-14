/** Session discovery exposes inherited registry status without modifying either scope. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, linkSync, symlinkSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const objectContaining = (value: Record<string, unknown>): unknown => expect.objectContaining(value) as unknown;
const arrayContaining = (value: unknown[]): unknown => expect.arrayContaining(value) as unknown;
import { isArray, isRecord, parseRecord } from '../plugins/toolfab/src/input.ts';

const executable = resolve('plugins/toolfab/scripts/toolfab-inventory.mjs');
const roots: string[] = [];
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'inventory-')); roots.push(root);
  const project = join(root, 'project'); const home = join(root, 'home');
  mkdirSync(project); mkdirSync(home);
  return { project, home };
}
function registry(root: string, content: string, scope: 'project' | 'user' = 'project') {
  const dir = join(root, scope === 'user' ? '.config' : '.claude', 'toolfab'); mkdirSync(dir, { recursive: true });
  const path = join(dir, 'registry.json'); writeFileSync(path, content); return path;
}
/** Keep subprocess lookup inside the fixture even when the parent session has user configuration overrides. */
function inventoryEnv(project: string, home: string, xdg = ''): NodeJS.ProcessEnv {
  return { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: xdg, APPDATA: '', CLAUDE_PROJECT_DIR: project, CLAUDE_TOOLFAB_HOOK: '' };
}
function run(project: string, home: string, xdg = '') {
  return spawnSync(process.execPath, [executable], { input: JSON.stringify({ hook_event_name: 'SessionStart', cwd: project }), encoding: 'utf8', env: inventoryEnv(project, home, xdg) });
}
const entry = (name: string, status = 'approved') => ({ name, status, path: `tools/${name}`, purpose: `Purpose ${name}`, args: '--help' });
/** User entries explicitly name the user live namespace. */
const userEntry = (name: string) => ({ ...entry(name), path: `use-only-toolfab-to-run/${name}` });
function approved(root: string, tool: ReturnType<typeof entry>, scope: 'project' | 'user' = 'project') {
  const path = join(root, scope === 'user' ? '.config/toolfab' : '', tool.path);
  mkdirSync(join(path, '..'), { recursive: true });
  const bytes = '#!/bin/bash\nexit 0\n';
  writeFileSync(path, bytes);
  return { ...tool, approvedSha256: createHash('sha256').update(bytes).digest('hex'), interpreter: 'bash' };
}
describe('SessionStart registry inventory', () => {
  afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
  it.each(['host project replaces an earlier export', 'startup cwd supplies the project'])('matches the command after the session export: %s', (scenario) => {
    const { project, home } = fixture();
    const prior = join(home, 'prior'); mkdirSync(prior);
    const bytes = '#!/bin/bash\necho selected\n';
    mkdirSync(join(project, 'tools'));
    writeFileSync(join(project, 'tools', 'chosen'), bytes);
    registry(project, JSON.stringify({ tools: [{ ...entry('chosen'), args: '', interpreter: 'bash', approvedSha256: createHash('sha256').update(bytes).digest('hex'), permissionRule: 'Bash(toolfab run chosen:*)' }] }));
    registry(prior, JSON.stringify({ tools: [{ ...entry('wrong'), status: 'draft' }] }));
    const envFile = join(home, 'session-env'); writeFileSync(envFile, '');
    const plugin = resolve('plugins/toolfab');
    const env = { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_ENV_FILE: envFile, TOOLFAB_PROJECT_DIR: scenario.startsWith('host') ? prior : '', CLAUDE_PROJECT_DIR: scenario.startsWith('host') ? project : '', CURSOR_PROJECT_DIR: '' };
    const input = JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', cwd: project });
    const inventory = spawnSync(process.execPath, [executable], { cwd: project, env, input, encoding: 'utf8' });
    expect(inventory.stdout).toContain('chosen [project]');
    expect(inventory.stdout).not.toContain('wrong [project]');
    const command = /^```sh\n(toolfab run chosen)\n```$/m.exec(inventory.stdout)?.[1];
    expect(command).toBeDefined();
    const exported = spawnSync(process.execPath, [join(plugin, 'scripts/toolfab-session.mjs')], { cwd: project, env, input, encoding: 'utf8' });
    expect(exported.status, exported.stderr).toBe(0);
    const result = spawnSync('/bin/sh', ['-c', '. "$1"; eval "$2"', 'sh', envFile, command ?? ''], { cwd: project, env, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe('selected\n');
  });
  it('associates each pending draft with its own duplicate registry entry', () => {
    const { project, home } = fixture();
    mkdirSync(join(project, '.claude/toolfab/staging'), { recursive: true });
    writeFileSync(join(project, '.claude/toolfab/staging/first'), 'draft');
    registry(project, JSON.stringify({ tools: [
      { ...entry('same', 'draft'), purpose: 'First', staged: { path: '.claude/toolfab/staging/first' } },
      { ...entry('same', 'draft'), path: 'tools/second', purpose: 'Second', staged: { path: '.claude/toolfab/staging/missing' } },
    ] }));
    const result = run(project, home);
    const lines = result.stdout.split('\n');
    expect(lines.find(line => line.includes('First'))).toContain('pending draft: new');
    expect(lines.find(line => line.includes('Second'))).toContain('pending draft: staged-missing');
  });
  it('is silent without state', () => { const { project, home } = fixture(); const result = run(project, home); expect(result.status).toBe(0); expect(result.stdout).toBe(''); });
  it('lists all entries from both scopes and marks shadowed names', () => {
    const { project, home } = fixture();
    const p = registry(project, JSON.stringify({ tools: [entry('project'), entry('shadow', 'draft'), entry('retired', 'retired')] }));
    const u = registry(home, JSON.stringify({ tools: [userEntry('user'), userEntry('shadow')] }), 'user');
    const before = [readFileSync(p, 'utf8'), readFileSync(u, 'utf8')]; const result = run(project, home);
    expect(result.status).toBe(0); expect(result.stdout).toContain('project'); expect(result.stdout).toContain('user'); expect(result.stdout).toContain('Purpose project'); expect(result.stdout).toContain('--help'); expect(result.stdout).toContain('shadow [project]'); expect(result.stdout).toContain('shadow [user] — Purpose shadow; shadowed by project tool'); expect(result.stdout).toContain('retired [project] — Purpose retired; status: retired');
    expect([readFileSync(p, 'utf8'), readFileSync(u, 'utf8')]).toEqual(before);
  });
  it.each(['{', '{}', '{"tools":[42]}'])('warns once for invalid registry %s without failing', (content) => {
    const { project, home } = fixture(); const path = registry(project, content); const result = run(project, home);
    expect(result.status).toBe(0); expect(result.stdout).toContain('project'); expect(result.stdout).toContain(path); expect(result.stdout.match(/warning/gi)).toHaveLength(1);
  });
  it('shows the exact command to run, with no empty argument summary', () => {
    const { project, home } = fixture();
    registry(project, JSON.stringify({ tools: [approved(project, entry('with-args')), { ...approved(project, entry('no-args')), args: '' }] }));
    registry(home, JSON.stringify({ tools: [approved(home, userEntry('mine'), 'user'), entry('legacy')] }), 'user');
    const result = run(project, home);
    expect(result.stdout).toContain('with-args [project] — Purpose with-args; run:\n\n```sh\ntools/with-args --help\n```');
    expect(result.stdout).toContain('no-args [project] — Purpose no-args; run:\n\n```sh\ntools/no-args\n```');
    expect(result.stdout).toContain('mine [user] — Purpose mine; run:\n\n```sh\n' + join(home, '.config/toolfab/use-only-toolfab-to-run/mine') + ' --help\n```');
    expect(result.stdout).not.toContain('legacy [user]');
    expect(result.stdout).not.toMatch(/args: *$/m);
  });
  it('shows the selected run command across hosts and permission rules', () => {
    const { project, home } = fixture();
    const byName = { ...approved(project, entry('fresh')), permissionRule: 'Bash(toolfab run fresh:*)' };
    registry(project, JSON.stringify({ tools: [byName, { ...approved(project, entry('older')), permissionRule: 'Bash(tools/older:*)' }] }));
    const result = run(project, home);
    expect(result.stdout).toContain('```sh\ntoolfab run fresh --help\n```');
    expect(result.stdout).toContain('```sh\ntools/older --help\n```');
    const cursor = spawnSync(process.execPath, [executable, '--cursor'], { input: JSON.stringify({ hook_event_name: 'sessionStart', cwd: project }), encoding: 'utf8', env: inventoryEnv(project, home) });
    expect(parseRecord(cursor.stdout)['additional_context']).toContain('```sh\ntools/fresh --help\n```');
  });
  it('uses the fixed approved name when an entry name has been edited', () => {
    const { project, home } = fixture();
    registry(project, JSON.stringify({ tools: [{ ...approved(project, entry('edited')), approvedName: 'report', permissionRule: 'Bash(toolfab run report:*)' }] }));
    const result = run(project, home);
    expect(result.stdout).toContain('report [project]');
    expect(result.stdout).toContain('```sh\ntoolfab run report --help\n```');
  });
  it('preserves usable entries when optional display metadata is malformed', () => { const { project, home } = fixture(); registry(project, JSON.stringify({ tools: [{ ...entry('usable'), args: 42 }] })); const result = run(project, home); expect(result.stdout).toContain('usable'); expect(result.stdout).not.toMatch(/warning/i); });
  it('accepts inherited null slots silently', () => { const { project, home } = fixture(); registry(project, JSON.stringify({ tools: [null] })); const result = run(project, home); expect(result.status).toBe(0); expect(result.stdout).toBe(''); });
  it('preserves the registry filename in a long warning path', () => { const { project, home } = fixture(); const deep = join(project, ...Array.from({ length: 8 }, () => 'a'.repeat(80))); mkdirSync(deep, { recursive: true }); registry(deep, '{'); const result = run(deep, home); expect(result.stdout).toContain('registry.json'); expect(result.stdout).toContain('project'); });
  it('ignores explicitly different events', () => { const { project, home } = fixture(); registry(project, JSON.stringify({ tools: [entry('example')] })); const result = spawnSync(process.execPath, [executable], { input: JSON.stringify({ cwd: project, hook_event_name: 'PreToolUse' }), encoding: 'utf8', env: inventoryEnv(project, home) }); expect(result.status).toBe(0); expect(result.stdout).toBe(''); });
  it('reports one warning for an unreadable registry path', () => { const { project, home } = fixture(); const path = join(project, '.claude', 'toolfab', 'registry.json'); mkdirSync(path, { recursive: true }); const result = run(project, home); expect(result.status).toBe(0); expect(result.stdout).toContain(path); expect(result.stdout.match(/warning/gi)).toHaveLength(1); });
  it('treats a registry shared by configuration as user scope once', () => { const { project, home } = fixture(); registry(project, JSON.stringify({ tools: [userEntry('shared')] })); const result = run(project, home, join(project, '.claude')); expect(result.stdout.match(/^shared \[/gm)).toHaveLength(1); expect(result.stdout).toContain('[user]'); expect(result.stdout).not.toContain('[project]'); });
  it('recognizes two hard links to the same registry as one user scope', () => { const { project, home } = fixture(); const user = registry(home, JSON.stringify({ tools: [userEntry('shared')] }), 'user'); const dir = join(project, '.claude', 'toolfab'); mkdirSync(dir, { recursive: true }); linkSync(user, join(dir, 'registry.json')); const result = run(project, home); expect(result.stdout).toContain('[user]'); expect(result.stdout).not.toContain('[project]'); });
  it('renders duplicate names without runnable guidance', () => { const { project, home } = fixture(); registry(project, JSON.stringify({ tools: [entry('same', 'draft'), entry('same')] })); const output = run(project, home).stdout; expect(output.match(/same \[project\]/g)).toHaveLength(2); expect(output.match(/duplicate name/g)).toHaveLength(2); expect(output).not.toContain('run:'); });
  it.each([
    ['missing path', { name: 'same', status: 'draft' }],
    ['missing status', { name: 'same', path: 'tools/same' }],
  ])('preserves project shadowing with %s', (_label, projectEntry) => {
    const { project, home } = fixture();
    registry(project, JSON.stringify({ tools: [projectEntry, entry('visible')] }));
    registry(home, JSON.stringify({ tools: [userEntry('same'), userEntry('other')] }), 'user');
    const session = run(project, home);
    expect(session.stdout).toContain('visible [project]');
    expect(session.stdout).toContain('other [user]');
    expect(session.stdout).toContain('same [user] — Purpose same; shadowed by project tool'); expect(session.stdout).not.toContain('npx toolfab run same');
    const table = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    expect(table.stdout).toContain('same (shadowed by project tool)');
    const list = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list', '--json'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    expect(JSON.parse(list.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'user', tools: arrayContaining([objectContaining({ name: 'same', shadowed: true, run: null })]) })]) }));
  });
  it('keeps other inventory when optional metadata cannot be converted to a string', () => {
    const { project, home } = fixture();
    const bad = { toString: null };
    registry(project, JSON.stringify({ tools: [{ ...entry('malformed'), purpose: bad, args: bad, staged: { path: '.claude/toolfab/staging/malformed', note: bad, since: bad } }, entry('visible')] }));
    registry(home, JSON.stringify({ tools: [userEntry('other')] }), 'user');
    const session = run(project, home);
    expect(session.stdout).toContain('malformed [project]');
    expect(session.stdout).toContain('visible [project]');
    expect(session.stdout).toContain('other [user]');
    const table = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    const json = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list', '--json'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    expect(table.stdout).toContain('visible');
    expect(table.stdout).toContain('other');
    expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', tools: arrayContaining([objectContaining({ name: 'malformed', purpose: '', usage: '' }), objectContaining({ name: 'visible' })]), drafts: [objectContaining({ name: 'malformed', note: '', since: '' })] }), objectContaining({ scope: 'user', tools: arrayContaining([objectContaining({ name: 'other' })]) })]) }));
  });
  it('normalizes surrounding whitespace in user paths for all inventory outputs', () => {
    const { project, home } = fixture();
    const tool = userEntry('trimmed');
    const live = join(home, '.config', 'toolfab', tool.path);
    const bytes = '#!/bin/sh\nexit 0\n';
    mkdirSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run'), { recursive: true });
    writeFileSync(live, bytes);
    registry(home, JSON.stringify({ tools: [{ ...tool, path: `  ${tool.path}  `, approvedSha256: createHash('sha256').update(bytes).digest('hex') }] }), 'user');
    const session = run(project, home);
    expect(session.stdout).toContain(`\u0060\u0060\u0060sh\n${live} --help\n\u0060\u0060\u0060`);
    expect(session.stdout).not.toContain('spaces or shell metacharacters');
    const json = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list', '--json'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'user', tools: [objectContaining({ name: 'trimmed', path: tool.path, integrity: 'OK' })] })]) }));
  });
  it('bounds output and prevents metadata from adding lines', () => {
    const { project, home } = fixture(); registry(project, JSON.stringify({ tools: Array.from({ length: 200 }, (_, i) => ({ ...entry(`n${String(i)}`), purpose: 'bad\nline\u001b[31m\u202e' + 'x'.repeat(200) })) }));
    const result = run(project, home); expect(Buffer.byteLength(result.stdout)).toBeLessThanOrEqual(8192); expect(result.stdout).toMatch(/truncat/i); expect(result.stdout).not.toContain('\u001b'); expect(result.stdout).not.toContain('\u202e'); expect(result.stdout).not.toContain('\nline');
  });
});

describe('generated host wiring', () => {
  afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
  it.each(['claude', 'codex', 'cursor'])('%s delivers bounded session context through its generated command', (host) => {
    const { project, home } = fixture(); registry(project, JSON.stringify({ tools: [entry('example')] }));
    const plugin = resolve('plugins/toolfab');
    const manifest: unknown = JSON.parse(readFileSync(join(plugin, 'hooks', `${host}.json`), 'utf8'));
    expect(manifest).toHaveProperty(host === 'cursor' ? 'hooks.sessionStart' : 'hooks.SessionStart');
    if (!isRecord(manifest) || !isRecord(manifest['hooks'])) throw new Error('invalid manifest');
    const event = manifest['hooks'][host === 'cursor' ? 'sessionStart' : 'SessionStart'];
    if (!isArray(event) || !isRecord(event[0])) throw new Error('invalid event');
    const handlers = event[0]['hooks'];
    const handler = host === 'cursor' ? event[0] : isArray(handlers) ? handlers[0] : undefined;
    if (!isRecord(handler) || typeof handler['command'] !== 'string') throw new Error('invalid command');
    const command = handler['command'];
    const result = spawnSync('/bin/sh', ['-c', command], { input: JSON.stringify({ cwd: project, hook_event_name: host === 'cursor' ? 'sessionStart' : 'SessionStart' }), encoding: 'utf8', env: hostEnvironment(host, plugin, project, home) });
    expect(result.status).toBe(0); expect(Buffer.byteLength(result.stdout)).toBeLessThanOrEqual(8192);
    const value = host === 'cursor' ? parseRecord(result.stdout)['additional_context'] : result.stdout;
    if (typeof value !== 'string') throw new Error('missing context');
    const context = value;
    expect(context).toContain('example'); expect(context).toContain('Purpose example');
    registry(home, '{', 'user'); registry(project, '{');
    const warnings = spawnSync('/bin/sh', ['-c', command], { input: JSON.stringify({ cwd: project }), encoding: 'utf8', env: hostEnvironment(host, plugin, project, home) });
    expect(warnings.status).toBe(0); expect(Buffer.byteLength(warnings.stdout)).toBeLessThanOrEqual(8192);
    const warningValue = host === 'cursor' ? parseRecord(warnings.stdout)['additional_context'] : warnings.stdout;
    if (typeof warningValue !== 'string') throw new Error('missing warnings');
    expect(warningValue.match(/warning/gi)).toHaveLength(2); expect(warningValue).toContain(project); expect(warningValue).toContain(home);
    registry(project, JSON.stringify({ tools: Array.from({ length: 250 }, (_, i) => ({ ...entry(`n${String(i)}`), purpose: '\"'.repeat(300) })) }));
    const capped = spawnSync('/bin/sh', ['-c', command], { input: JSON.stringify({ cwd: project }), encoding: 'utf8', env: hostEnvironment(host, plugin, project, home) });
    expect(capped.status).toBe(0); expect(Buffer.byteLength(capped.stdout)).toBeLessThanOrEqual(8192);
    const cappedValue = host === 'cursor' ? parseRecord(capped.stdout)['additional_context'] : capped.stdout;
    if (typeof cappedValue !== 'string') throw new Error('missing bounded context');
    expect(cappedValue).toMatch(/truncat/i); expect(cappedValue).toContain('Warning: user registry');
  });
});

/** Each host supplies its own plugin root; no unrelated host variables may hide a wiring defect. */
function hostEnvironment(host: string, plugin: string, project: string, home: string): NodeJS.ProcessEnv {
  const common: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: home, USERPROFILE: home };
  if (host === 'cursor') return { ...common, CURSOR_PLUGIN_ROOT: plugin, CURSOR_PROJECT_DIR: project };
  if (host === 'codex') return { ...common, PLUGIN_ROOT: plugin };
  return { ...common, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_PROJECT_DIR: project };
}

/** Resolve the actual installed command from the generated host manifest. */
function sessionCommand(host: string, plugin: string): string {
  const manifest = parseRecord(readFileSync(join(plugin, 'hooks', `${host}.json`), 'utf8'));
  const hooks = manifest['hooks'];
  if (!isRecord(hooks)) throw new Error('invalid manifest hooks');
  const event = hooks[host === 'cursor' ? 'sessionStart' : 'SessionStart'];
  if (!isArray(event) || !isRecord(event[0])) throw new Error('invalid session event');
  const handlers = event[0]['hooks'];
  const handler = host === 'cursor' ? event[0] : isArray(handlers) ? handlers[0] : undefined;
  if (!isRecord(handler) || typeof handler['command'] !== 'string') throw new Error('invalid session command');
  return handler['command'];
}

describe('host installation paths', () => {
  afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
  it.each([
    ['cursor', 'space config'],
    ['cursor', 'config&more'],
    ['codex', 'space config'],
    ['codex', 'config&more'],
    ['claude', 'space config'],
    ['claude', 'config&more'],
  ])('%s gives safe guidance for the user directory %s', (host, base) => {
    const { project, home } = fixture();
    const plugin = resolve('plugins/toolfab');
    const xdg = join(home, base);
    const state = join(xdg, 'toolfab');
    const tool = userEntry('personal');
    const live = join(state, tool.path);
    const bytes = '#!/bin/bash\necho personal\n';
    mkdirSync(join(state, 'use-only-toolfab-to-run'), { recursive: true });
    writeFileSync(live, bytes);
    writeFileSync(join(state, 'registry.json'), JSON.stringify({ tools: [{
      ...tool, covers: ['^gh api'], interpreter: 'bash', permissionRule: `Bash(${live}:*)`,
      approvedSha256: createHash('sha256').update(bytes).digest('hex'),
    }] }));
    const env = { ...hostEnvironment(host, plugin, project, home), XDG_CONFIG_HOME: xdg };
    const context = spawnSync('/bin/sh', ['-c', sessionCommand(host, plugin)], { env, encoding: 'utf8', input: JSON.stringify({ cwd: project, hook_event_name: 'sessionStart' }) });
    expect(context.status, context.stderr).toBe(0);
    const inventory = host === 'cursor' ? parseRecord(context.stdout)['additional_context'] : context.stdout;
    const check = spawnSync(process.execPath, [join(plugin, 'scripts/toolfab.mjs'), 'check', 'gh api'], { cwd: project, env, encoding: 'utf8' });
    expect(check.status, check.stderr).toBe(0);
    let redirectReason: unknown;
    if (host === 'cursor') {
      const redirect = cursorPreToolUse(plugin, project, env, 'gh api');
      expect(redirect['permission']).toBe('deny');
      redirectReason = redirect['agent_message'];
    } else {
      const redirect = spawnSync('bash', [join(plugin, 'scripts/toolfab-gate.sh')], {
        env, encoding: 'utf8',
        input: JSON.stringify({ cwd: project, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'gh api' } }),
      });
      expect(redirect.status, redirect.stderr).toBe(0);
      const decision = parseRecord(redirect.stdout)['hookSpecificOutput'];
      if (!isRecord(decision)) throw new Error('missing shell gate decision');
      expect(decision['permissionDecision']).toBe('deny');
      redirectReason = decision['permissionDecisionReason'];
    }

    expect(inventory).not.toContain(live);
    if (host === 'claude') {
      expect(inventory).toContain('```sh\ntoolfab run personal --help\n```');
      expect(check.stdout).toContain('toolfab run personal --help');
      expect(redirectReason).toContain('toolfab run personal --help');
    } else {
      for (const output of [inventory, check.stdout, redirectReason]) {
        expect(output).toContain('XDG_CONFIG_HOME/APPDATA');
        expect(output).toContain('spaces or shell metacharacters');
        expect(output).not.toContain(live);
      }
      expect(check.stdout).toContain('the hook would deny this command');
    }
  });

  it('checks the pin through an interpreter wrapper in the installed Cursor gate', () => {
    const { project, home } = fixture();
    const plugin = resolve('plugins/toolfab');
    const tool = userEntry('node-tool');
    const live = join(home, '.config', 'toolfab', tool.path);
    const bytes = '#!/usr/bin/env node\nconsole.log("pinned");\n';
    mkdirSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run'), { recursive: true });
    writeFileSync(live, bytes, { mode: 0o755 });
    registry(home, JSON.stringify({ tools: [{
      ...tool, interpreter: 'node', permissionRule: 'Bash(toolfab run node-tool:*)',
      approvedSha256: createHash('sha256').update(bytes).digest('hex'),
    }] }), 'user');
    const env = hostEnvironment('cursor', plugin, project, home);
    expect(cursorPreToolUse(plugin, project, env, live)['permission']).toBe('allow');
    const wrapped = `bash ${live}`;
    expect(cursorPreToolUse(plugin, project, env, wrapped)['permission']).toBe('allow');
    writeFileSync(live, bytes + 'console.log("changed");\n');
    for (const command of [live, wrapped]) {
      const decision = cursorPreToolUse(plugin, project, env, command);
      expect(decision['permission']).toBe('deny');
      expect(decision['agent_message']).toContain('prior approval no longer applies');
      expect(decision['agent_message']).not.toContain('toolfab run');
    }
  });

  it.each(['claude', 'codex', 'cursor'])('%s delivers project inventory from an installation path with spaces', (host) => {
    const { project, home } = fixture();
    registry(project, JSON.stringify({ tools: [entry('installed-tool')] }));
    const plugin = join(home, 'plugin install with spaces');
    symlinkSync(resolve('plugins/toolfab'), plugin, 'dir');
    const payload = host === 'cursor'
      ? { hook_event_name: 'sessionStart', workspace_roots: [project], conversation_id: 'test', generation_id: 'test', model: 'test', cursor_version: 'test', user_email: null, transcript_path: null }
      : { hook_event_name: 'SessionStart', cwd: project, source: 'startup', session_id: 'test', transcript_path: '' };
    const result = spawnSync('/bin/sh', ['-c', sessionCommand(host, plugin)], { cwd: plugin, input: JSON.stringify(payload), encoding: 'utf8', env: hostEnvironment(host, plugin, project, home) });
    expect(result.status, result.stderr).toBe(0);
    const context = host === 'cursor' ? parseRecord(result.stdout)['additional_context'] : result.stdout;
    expect(context).toContain('installed-tool');
    expect(context).toContain('[project]');
  });
});

/** Drive the shell handler through the installed manifest and controller shim. */
function cursorPreToolUse(plugin: string, project: string, env: NodeJS.ProcessEnv, command: string) {
  const manifest = parseRecord(readFileSync(join(plugin, 'hooks/cursor.json'), 'utf8'));
  const hooks = manifest['hooks'];
  const pre = isRecord(hooks) ? hooks['preToolUse'] : undefined;
  const handler = isArray(pre) ? pre.find((value) => isRecord(value) && value['matcher'] === 'Shell') : undefined;
  if (!isRecord(handler) || typeof handler['command'] !== 'string') throw new Error('missing installed shell gate');
  const result = spawnSync('/bin/sh', ['-c', handler['command']], {
    // The generated adapter uses this root for the Claude-format handler.
    env: { ...env, CLAUDE_PLUGIN_ROOT: plugin },
    encoding: 'utf8',
    input: JSON.stringify({ cwd: project, hook_event_name: 'preToolUse', tool_name: 'Shell', tool_input: { command } }),
  });
  expect(result.status, result.stderr).toBe(0);
  return parseRecord(result.stdout);
}

it('uses the same registered identity and purpose as the JSON inventory', () => {
  const { project, home } = fixture();
  try {
    registry(project, JSON.stringify({ tools: [{ ...approved(project, entry('edited')), approvedName: 'fixed', purpose: 'Shared purpose', permissionRule: 'Bash(toolfab run fixed:*)' }] }));
    const env = inventoryEnv(project, home);
    const json = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list', '--json'], { env, encoding: 'utf8' });
    const data: unknown = JSON.parse(json.stdout);
    expect(data).toEqual(objectContaining({ schemaVersion: 1, scopes: arrayContaining([objectContaining({ scope: 'project', tools: arrayContaining([objectContaining({ name: 'fixed', purpose: 'Shared purpose' })]) })]) }));
    const session = run(project, home);
    expect(session.stdout).toContain('fixed [project] — Shared purpose');
  } finally { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); }
});

describe('shared inventory in every session host', () => {
  afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
  it.each(['claude', 'codex', 'cursor'])('%s shows every duplicate and withholds ambiguous guidance', (host) => {
    const { project, home } = fixture();
    registry(project, JSON.stringify({ tools: [entry('same'), { ...entry('same', 'draft'), purpose: 'Second entry' }, entry('unique')] }));
    const plugin = resolve('plugins/toolfab');
    const result = spawnSync('/bin/sh', ['-c', sessionCommand(host, plugin)], { input: JSON.stringify({ cwd: project }), encoding: 'utf8', env: hostEnvironment(host, plugin, project, home) });
    expect(result.status).toBe(0);
    const context = host === 'cursor' ? parseRecord(result.stdout)['additional_context'] : result.stdout;
    expect(typeof context).toBe('string');
    if (typeof context !== 'string') throw new Error('missing context');
    expect(context.match(/same \[project\]/g)).toHaveLength(2);
    expect(context.match(/duplicate name/g)).toHaveLength(2);
    expect(context).toContain('Second entry');
    expect(context).toContain('unique [project]');
    expect(context).not.toMatch(/run: (?:toolfab run same|tools\/same)/);
  });
  it.each(['claude', 'codex', 'cursor'].flatMap((host) => ['name', 'path', 'status'].map((field) => [host, field])))('%s warns and renders malformed %s without making an ambiguous name runnable', (host, field) => {
    const { project, home } = fixture();
    if (!host || !field) throw new Error('missing host or field');
    const malformed = { ...entry('same'), [field]: 42 };
    registry(project, JSON.stringify({ tools: [entry('same'), malformed, entry('healthy')] }));
    registry(home, JSON.stringify({ tools: [userEntry('personal')] }), 'user');
    const plugin = resolve('plugins/toolfab');
    const result = spawnSync('/bin/sh', ['-c', sessionCommand(host, plugin)], { input: JSON.stringify({ cwd: project }), encoding: 'utf8', env: hostEnvironment(host, plugin, project, home) });
    const context = host === 'cursor' ? parseRecord(result.stdout)['additional_context'] : result.stdout;
    expect(context).toContain('Warning: project registry');
    expect(context).toContain('malformed');
    expect(context).toContain('healthy [project]');
    expect(context).toContain('personal [user]');
    expect(context).not.toMatch(/run: (?:toolfab run same|tools\/same)/);
  });
});

it('withholds commands when a malformed name leaves the matching identity unknown', () => {
  const { project, home } = fixture();
  try {
    registry(project, JSON.stringify({ tools: [entry('healthy'), { ...entry('same', 'draft'), name: 42 }] }));
    registry(home, JSON.stringify({ tools: [userEntry('personal')] }), 'user');
    const session = run(project, home);
    expect(session.stdout).toContain('Warning: project registry');
    expect(session.stdout).toContain('healthy [project]');
    expect(session.stdout).toContain('personal [user]');
    expect(session.stdout).toContain('```sh\ntools/healthy --help\n```');
    const result = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list', '--json'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([
      objectContaining({ scope: 'project', tools: arrayContaining([objectContaining({ name: 'healthy', identityUncertain: true, run: 'npx toolfab run healthy' })]) }),
      objectContaining({ scope: 'user', tools: arrayContaining([objectContaining({ name: 'personal', identityUncertain: true, run: 'npx toolfab run personal' })]) }),
    ]) }));
  } finally { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); }
});

it('keeps project run guidance when a matching user entry is malformed', () => {
  const { project, home } = fixture();
  try {
    registry(project, JSON.stringify({ tools: [approved(project, entry('same')), approved(project, entry('healthy'))] }));
    registry(home, JSON.stringify({ tools: [{ ...userEntry('same'), status: 42 }] }), 'user');
    const session = run(project, home);
    expect(session.stdout).toContain('same [project]');
    expect(session.stdout).toContain('same [user]');
    expect(session.stdout).toContain('malformed matching entry');
    expect(session.stdout).toContain('```sh\ntools/same --help\n```');
    expect(session.stdout).toContain('```sh\ntools/healthy --help\n```');
    const result = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list', '--json'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([
      objectContaining({ scope: 'project', tools: arrayContaining([objectContaining({ name: 'same', malformedMatch: true, run: 'npx toolfab run same' }), objectContaining({ name: 'healthy', malformedMatch: false, run: 'npx toolfab run healthy' })]) }),
    ]) }));
  } finally { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); }
});

describe('session inventory priority and scope isolation', () => {
  afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
  it.each(['claude', 'codex', 'cursor'])('%s keeps runnable approved tools ahead of drafts within the output cap', (host) => {
    const { project, home } = fixture();
    const drafts = Array.from({ length: 70 }, (_, index) => ({ ...entry(`draft-${String(index)}`, 'draft'), purpose: 'D'.repeat(220) }));
    const projectTool = entry('project-ready');
    const userTool = userEntry('user-ready');
    const bytes = '#!/bin/bash\nexit 0\n';
    const sha = createHash('sha256').update(bytes).digest('hex');
    mkdirSync(join(project, 'tools'));
    mkdirSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run'), { recursive: true });
    writeFileSync(join(project, projectTool.path), bytes);
    writeFileSync(join(home, '.config', 'toolfab', userTool.path), bytes);
    registry(project, JSON.stringify({ tools: [...drafts, { ...projectTool, approvedSha256: sha, interpreter: 'bash' }] }));
    registry(home, JSON.stringify({ tools: [{ ...userTool, approvedSha256: sha, interpreter: 'bash' }] }), 'user');
    for (const name of ['project-ready', 'user-ready']) {
      const invocation = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'run', name], { env: inventoryEnv(project, home), encoding: 'utf8' });
      expect(invocation.status, invocation.stderr).toBe(0);
    }
    const plugin = resolve('plugins/toolfab');
    const result = spawnSync('/bin/sh', ['-c', sessionCommand(host, plugin)], { input: JSON.stringify({ cwd: project }), encoding: 'utf8', env: hostEnvironment(host, plugin, project, home) });
    expect(result.status, result.stderr).toBe(0);
    expect(Buffer.byteLength(result.stdout)).toBeLessThanOrEqual(8192);
    const context = host === 'cursor' ? parseRecord(result.stdout)['additional_context'] : result.stdout;
    if (typeof context !== 'string') throw new Error('missing context');
    expect(context).toContain('project-ready [project]');
    expect(context).toContain('user-ready [user]');
    expect(context.indexOf('project-ready [project]')).toBeLessThan(context.indexOf('user-ready [user]'));
    expect(context.indexOf('user-ready [user]')).toBeLessThan(context.indexOf('draft-0 [project]'));
    expect(context).toContain('Inventory truncated');
  });
  it('prioritizes a pin-matching approved entry over missing approved entries at the cap', () => {
    const { project, home } = fixture();
    const missing = Array.from({ length: 70 }, (_, index) => ({ ...entry(`missing-${String(index)}`), purpose: 'M'.repeat(220), approvedSha256: '0'.repeat(64) }));
    const tool = entry('present');
    const bytes = '#!/bin/bash\nexit 0\n';
    mkdirSync(join(project, 'tools'));
    writeFileSync(join(project, tool.path), bytes);
    registry(project, JSON.stringify({ tools: [...missing, { ...tool, approvedSha256: createHash('sha256').update(bytes).digest('hex'), interpreter: 'bash' }] }));
    const session = run(project, home);
    expect(Buffer.byteLength(session.stdout)).toBeLessThanOrEqual(8192);
    expect(session.stdout).toContain('present [project]');
    expect(session.stdout).toContain('```sh\ntools/present --help\n```');
    expect(session.stdout).toContain('Inventory truncated');
    expect(session.stdout.indexOf('present [project]')).toBeLessThan(session.stdout.indexOf('missing-0 [project]'));
  });
  it('withholds user run guidance when the project registry cannot be parsed', () => {
    const { project, home } = fixture();
    registry(project, '{');
    registry(home, JSON.stringify({ tools: [userEntry('personal')] }), 'user');
    const session = run(project, home);
    expect(session.stdout).toContain('Warning: project registry');
    expect(session.stdout).toContain('personal [user]');
    expect(session.stdout).toContain('identity uncertain');
    expect(session.stdout).not.toContain('run:');
    const list = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list', '--json'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    expect(list.status).toBe(1);
    expect(JSON.parse(list.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([
      objectContaining({ scope: 'user', tools: [objectContaining({ name: 'personal', identityUncertain: true, run: null })] }),
    ]) }));
  });
  it.each(['claude', 'codex', 'cursor'])('%s keeps project run guidance when the user registry cannot be parsed', (host) => {
    const { project, home } = fixture();
    const tool = entry('working');
    const bytes = '#!/bin/bash\nexit 0\n';
    mkdirSync(join(project, 'tools'));
    writeFileSync(join(project, tool.path), bytes);
    registry(project, JSON.stringify({ tools: [{ ...tool, interpreter: 'bash', example: 'npx toolfab run working --help', approvedSha256: createHash('sha256').update(bytes).digest('hex') }] }));
    registry(home, '{', 'user');
    const plugin = resolve('plugins/toolfab');
    const result = spawnSync('/bin/sh', ['-c', sessionCommand(host, plugin)], { input: JSON.stringify({ cwd: project }), encoding: 'utf8', env: hostEnvironment(host, plugin, project, home) });
    expect(result.status, result.stderr).toBe(0);
    const context = host === 'cursor' ? parseRecord(result.stdout)['additional_context'] : result.stdout;
    expect(context).toContain('Warning: user registry');
    expect(context).toContain('working [project]');
    if (host === 'codex') {
      expect(context).not.toContain('run:');
      expect(context).not.toContain('npx toolfab run working');
    } else {
      expect(context).toContain('```sh\ntools/working --help\n```');
    }
    const list = spawnSync(process.execPath, [resolve('plugins/toolfab/scripts/toolfab.mjs'), 'list', '--json'], { env: inventoryEnv(project, home), encoding: 'utf8' });
    expect(list.status).toBe(1);
    expect(JSON.parse(list.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([
      objectContaining({ scope: 'project', tools: [objectContaining({ name: 'working', integrity: 'OK', identityUncertain: false, run: 'npx toolfab run working' })] }),
      objectContaining({ scope: 'user', registry: objectContaining({ status: 'error' }) }),
    ]) }));
  });
});

it('points to show for details about one tool', () => {
  const { project, home } = fixture();
  try {
    registry(project, JSON.stringify({ tools: [entry('report')] }));
    expect(run(project, home).stdout).not.toContain('npx toolfab show <name>');
  } finally { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); }
});
