import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { delimiter, join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { CLI, cleanupTmpDirs, makeTmpDir, newHome, newProj, REPO_ROOT, runCli, writeProjectRegistry, writeUserRegistry, writeLive } from './helpers.js';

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
  expect(inventory).toMatchObject({ schemaVersion: 1, scopes: expect.arrayContaining([expect.objectContaining({ tools: [expect.objectContaining({ run: "npx toolfab run sample" }) as unknown] }) as unknown]) as unknown });
  expect(detail).toMatchObject({ schemaVersion: 1, tool: { name: 'sample', purpose: 'Print a result', usage: '<item>', example: 'npx toolfab run sample example', toolScope: 'local files', scope: 'project', status: 'approved', run: 'npx toolfab run sample example' } });
  const table = runCli(['show', 'sample'], { proj, home });
  expect(table.status).toBe(0);
  for (const field of ['Print a result', '&lt;item&gt;', 'local files', 'approved', 'npx toolfab run sample example', 'npx toolfab run sample']) expect(table.stdout).toContain(field);
  mkdirSync(join(proj, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(proj, 'node_modules', '.bin', 'toolfab'));
  for (const command of ['npx toolfab run sample', 'npx toolfab run sample example', 'npx toolfab list']) {
    const result = spawnSync('/bin/sh', ['-c', command], { cwd: proj, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', CLAUDE_PROJECT_DIR: proj, PATH: `${proj}${delimiter}${process.env['PATH'] ?? ''}`, npm_config_offline: 'true' } });
    expect(result.status, result.stderr).toBe(0);
  }
});

it('prints the command the session hook accepts when the session is bound to a project', () => {
  const proj = newProj(); const home = newHome();
  const sha = writeLive(proj, 'sample', '#!/bin/bash\necho ok\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', permissionRule: 'Bash(toolfab run sample:*)', example: "npx toolfab run sample 'two words'" }]);
  const session = { proj, home, env: { TOOLFAB_PROJECT_DIR: proj } };
  const command = "toolfab run sample 'two words'";
  expect(JSON.parse(runCli(['show', 'sample', '--json'], session).stdout) as unknown).toMatchObject({ tool: { example: command, run: command } });
  const table = runCli(['show', 'sample'], session).stdout;
  expect(table).toContain(`\n${command}\n`);
  expect(table).toContain('on its own, without `npx`');
  expect(table).not.toContain('npx toolfab run');
  const list = runCli(['list'], session).stdout;
  expect(list).toContain('\ntoolfab run sample\n');
  expect(list).not.toContain('npx toolfab run');
  const hook = spawnSync(process.execPath, [join(REPO_ROOT, 'plugins/toolfab/scripts/toolfab-check.mjs')], {
    input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd: proj, tool_input: { command } }), encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', CLAUDE_PROJECT_DIR: proj },
  });
  expect(hook.status, hook.stderr).toBe(0);
  expect(hook.stdout).not.toContain('deny');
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
  expect(show.stdout).not.toContain('npx toolfab run sample item');
  expect(readFileSync(join(proj, '.claude', 'toolfab', 'registry.json'), 'utf8')).toContain('npx toolfab run sample item');
});

it('shows inherited entries without inventing an example', () => {
  const proj = newProj(); const home = newHome();
  writeProjectRegistry(proj, [{ name: 'old', path: 'scripts/agent-tools/old', status: 'draft' }]);
  const show = runCli(['show', 'old', '--json'], { proj, home });
  expect(show.status).toBe(0);
  expect(show.stdout).not.toContain('"example"');
  const text = runCli(['show', 'old'], { proj, home }).stdout;
  expect(text).toContain('Not runnable');
  expect(text).toMatch(/no example.*arguments may be required/i);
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

it('lists the same host project that run selects', () => {
  const host = newProj(); const cwd = newProj(); const home = newHome();
  const sha = writeLive(host, 'chosen', '#!/bin/bash\nprintf selected\\n\n');
  writeProjectRegistry(host, [{ name: 'chosen', path: 'scripts/agent-tools/chosen', status: 'approved', approvedSha256: sha, interpreter: 'bash', purpose: 'selected project' }]);
  const cwdSha = writeLive(cwd, 'chosen', '#!/bin/bash\nprintf cwd\\n\n');
  writeProjectRegistry(cwd, [{ name: 'chosen', path: 'scripts/agent-tools/chosen', status: 'approved', approvedSha256: cwdSha, interpreter: 'bash', purpose: 'cwd project', example: 'npx toolfab run chosen' }]);
  const env = { TOOLFAB_PROJECT_DIR: host, CLAUDE_PROJECT_DIR: cwd };
  expect(runCli(['run', 'chosen'], { cwd, home, env }).status).toBe(0);
  const show = runCli(['show', 'chosen'], { cwd, home, env });
  expect(show.status).toBe(0);
  expect(show.stdout).toContain('selected project');
  expect(show.stdout).not.toContain('different tool than list');
  const noHost = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' };
  expect(runCli(['run', 'chosen'], { cwd: host, home, env: noHost }).status).toBe(127);
  expect(runCli(['show', 'chosen'], { cwd: host, home, env: noHost }).status).toBe(0);
});

it('prints literal quoted example arguments without escaping shell characters', () => {
  const proj = newProj(); const home = newHome();
  const sha = writeLive(proj, 'quoted', '#!/bin/bash\necho ok\n');
  const example = 'npx toolfab run quoted "a|b" "two words"';
  writeProjectRegistry(proj, [{ name: 'quoted', path: 'scripts/agent-tools/quoted', status: 'approved', approvedSha256: sha, interpreter: 'bash', example }]);
  const output = runCli(['show', 'quoted'], { proj, home }).stdout;
  expect(output.split('\n')).toContain(example);
  mkdirSync(join(proj, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(proj, 'node_modules', '.bin', 'toolfab'));
  const copied = output.split('\n').find((line) => line === example);
  if (!copied) throw new Error('example missing from output');
  const result = spawnSync('/bin/sh', ['-c', copied], { cwd: proj, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', TOOLFAB_PROJECT_DIR: proj, CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '', PATH: `${proj}${delimiter}${process.env['PATH'] ?? ''}`, npm_config_offline: 'true' } });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain('ok');
});

it.each(['npx toolfab run different arg', 'echo npx toolfab run sample', 'npx toolfab run sample-other', 'npx toolfab run sample\nfalse', 'npx toolfab run sample\u001b[31m'])('rejects an invalid draft invocation %j', (example) => {
  const result = runCli(['draft', 'sample', '--example', example], { proj: newProj(), home: newHome() });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/example/i);
});

it('shows a project invocation without host variables', () => {
  const cwd = newProj(); const home = newHome();
  const sha = writeLive(cwd, 'cwd-only', '#!/bin/bash\necho project\n');
  writeProjectRegistry(cwd, [{ name: 'cwd-only', path: 'scripts/agent-tools/cwd-only', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run cwd-only' }]);
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' };
  expect(runCli(['list', '--json'], { cwd, home, env }).stdout).toContain('cwd-only');
  expect(runCli(['show', 'cwd-only'], { cwd, home, env }).stdout).toContain('npx toolfab run --project');
  expect(runCli(['run', 'cwd-only'], { cwd, home, env }).status).toBe(127);
});

it.each([
  [{ TOOLFAB_PROJECT_DIR: 'first', CLAUDE_PROJECT_DIR: 'second', CURSOR_PROJECT_DIR: '' }, 'first', 'first'],
  [{ TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: 'first', CURSOR_PROJECT_DIR: 'second' }, 'first', 'first'],
  [{ TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: 'first' }, 'first', 'first'],
])('list and show select the original host project', (variables, selected, runSelected) => {
  const first = newProj(); const second = newProj(); const cwd = newProj(); const home = newHome();
  for (const [root, purpose] of [[first, 'first'], [second, 'second'], [cwd, 'cwd']] as const) {
    const sha = writeLive(root, 'shared', `#!/bin/bash\necho ${purpose}\n`);
    writeProjectRegistry(root, [{ name: 'shared', path: 'scripts/agent-tools/shared', status: 'approved', approvedSha256: sha, interpreter: 'bash', purpose }]);
  }
  const env = Object.fromEntries(Object.entries(variables).map(([key, value]) => [key, value === 'first' ? first : value === 'second' ? second : value]));
  for (const args of [['list', '--json'], ['show', 'shared'], ['run', 'shared']]) {
    const result = runCli(args, { cwd, home, env });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(args[0] === 'list' ? selected : runSelected);
  }
});

it('states the exact required example form when rejecting another form', () => {
  const result = runCli(['draft', 'sample', '--example', 'toolfab run sample'], { proj: newProj(), home: newHome() });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('npx toolfab run <name> [args]');
});


it('executes the displayed example in the selected project when a user tool has the same name', () => {
  const cwd = newProj(); const home = newHome();
  const sha = writeLive(cwd, 'shared', '#!/bin/bash\nprintf "project:%s\\n" "$1"\n');
  const userScript = '#!/bin/bash\necho wrong-user-tool\n';
  writeFileSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run', 'shared'), userScript);
  writeUserRegistry(home, [{ name: 'shared', path: 'use-only-toolfab-to-run/shared', status: 'approved', approvedSha256: createHash('sha256').update(userScript).digest('hex'), interpreter: 'bash' }]);
  writeProjectRegistry(cwd, [{ name: 'shared', path: 'scripts/agent-tools/shared', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run shared argument' }]);
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: cwd, CURSOR_PROJECT_DIR: '' };
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const table = runCli(['show', 'shared'], { cwd, home, env });
  const jsonField = (json: string, field: string): string => {
    const encoded = new RegExp(`"${field}":("(?:[^"\\\\]|\\\\.)*")`).exec(json)?.[1];
    if (!encoded) throw new Error(`missing ${field}`);
    const value: unknown = JSON.parse(encoded);
    if (typeof value !== 'string') throw new Error(`invalid ${field}`);
    return value;
  };
  const detail = runCli(['show', 'shared', '--json'], { cwd, home, env }).stdout;
  const inventory = runCli(['list', '--json'], { cwd, home, env }).stdout;
  const example = table.stdout.split('\n').find((line) => line.startsWith('npx toolfab run '));
  const listed = jsonField(inventory, 'run');
  expect(listed).toBe("npx toolfab run shared");
  expect(example).toMatch(/ shared argument$/);
  for (const command of [example, jsonField(detail, 'example')]) {
    if (!command) throw new Error('example missing');
    const result = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env: { ...process.env, ...env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' } });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe('project:argument\n');
    expect(command).toBe(jsonField(detail, 'run'));
  }
});

it.each(['project`tick', 'project|pipe', 'project`````ticks|pipe'])( 'preserves the list prefix and executes the show example for %s', (directory) => {
  const cwd = join(newProj(), directory); const home = newHome();
  mkdirSync(join(cwd, '.claude', 'toolfab'), { recursive: true });
  mkdirSync(join(cwd, 'scripts', 'agent-tools'), { recursive: true });
  const sha = writeLive(cwd, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(cwd, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run sample' }]);
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: cwd, CURSOR_PROJECT_DIR: '' };
  const table = runCli(['list'], { cwd, home, env });
  const row = table.stdout.split('\n').find((line) => line.startsWith('| sample |'));
  expect(row).toBeDefined();
  expect(row?.split('|')).toHaveLength(9);
  expect(row).toContain('see below');
  expect(table.stdout).toContain('```sh\nnpx toolfab run sample\n```');
  const output = runCli(['show', 'sample'], { cwd, home, env }).stdout;
  const fenced = /^(`{3,})sh\n([^\n]+)\n\1$/m.exec(output);
  if (!fenced?.[1] || !fenced[2]) throw new Error('fenced command missing');
  const command = fenced[2];
  expect(command).toBe("npx toolfab run sample");
  for (const ticks of command.matchAll(/`+/g)) expect(fenced[1].length).toBeGreaterThan(ticks[0].length);
  const json: unknown = JSON.parse(runCli(['show', 'sample', '--json'], { cwd, home, env }).stdout);
  expect(json).toMatchObject({ tool: { run: command } });
  const result = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env: { ...process.env, ...env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' } });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe('selected\n');
});

it('rejects examples with incomplete shell syntax', () => {
  const result = runCli(['draft', 'sample', '--example', 'npx toolfab run sample "unclosed'], { proj: newProj(), home: newHome() });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/example/i);
});

it('preserves required usage in rendered output and withholds commands for drifted tools', () => {
  const proj = newProj(); const home = newHome();
  const sha = writeLive(proj, 'sample', '#!/bin/bash\necho original\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', args: '<item>', example: 'npx toolfab run sample value' }]);
  const show = runCli(['show', 'sample'], { proj, home });
  expect(show.stdout).toContain('&lt;item&gt;');
  const list = runCli(['list'], { proj, home });
  expect(list.stdout).toContain('<item>');
  writeLive(proj, 'sample', '#!/bin/bash\necho changed\n');
  const drifted = runCli(['show', 'sample'], { proj, home });
  expect(drifted.stdout).toMatch(/not runnable|cannot run/i);
  expect(drifted.stdout).not.toContain('npx toolfab run sample');
});

it('preserves the list prefix and runnable show example for a project path containing a newline', () => {
  const cwd = join(newProj(), 'project\nnext'); const home = newHome();
  mkdirSync(join(cwd, '.claude', 'toolfab'), { recursive: true });
  mkdirSync(join(cwd, 'scripts', 'agent-tools'), { recursive: true });
  const sha = writeLive(cwd, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(cwd, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run sample' }]);
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: cwd, CURSOR_PROJECT_DIR: '' };
  expect(runCli(['list'], { cwd, home, env }).stdout).toContain('```sh\nnpx toolfab run sample\n```');
  const out = runCli(['show', 'sample'], { cwd, home, env }).stdout;
  const match = /^(?:`{3,}|~{3,})sh\n(npx toolfab run [\s\S]*?)\n(?:`{3,}|~{3,})$/m.exec(out);
  if (!match?.[1]) throw new Error('missing fenced command');
  const result = spawnSync('/bin/sh', ['-c', match[1]], { cwd, encoding: 'utf8', env: { ...process.env, ...env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' } });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe('selected\n');
});

it('ignores legacy personal entries when selecting a tool', () => {
  const cwd = newProj(); const home = newHome();
  const content = '#!/bin/bash\necho selected\n';
  writeFileSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run', 'same'), content);
  writeUserRegistry(home, [
    { name: 'same', path: 'tools/same', status: 'retired' },
    { name: 'same', path: 'use-only-toolfab-to-run/same', status: 'approved', approvedSha256: createHash('sha256').update(content).digest('hex'), interpreter: 'bash', example: 'npx toolfab run same' },
  ]);
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' };
  expect(runCli(['run', 'same'], { cwd, home, env }).stdout).toBe('selected\n');
  const show = runCli(['show', 'same', '--json'], { cwd, home, env });
  expect(show.status).toBe(0);
  expect(show.stdout).toContain('npx toolfab run same');
  expect(runCli(['list'], { cwd, home, env }).stdout).not.toContain('duplicate name');
});

it('creates the suggested draft in the selected host project', () => {
  const host = newProj(); const cwd = newProj(); const home = newHome();
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '' };
  const list = runCli(['list'], { cwd, home, env });
  const command = /^(`{3,})sh\n([\s\S]*?)\n\1$/m.exec(list.stdout)?.[2];
  if (!command) throw new Error('missing draft command');
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const draft = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env: { ...process.env, ...env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' } });
  expect(draft.status, draft.stderr).toBe(0);
  expect(runCli(['show', 'my-tool'], { cwd, home, env }).status).toBe(0);
});

it.each(['npx toolfab run sample #ignored', 'npx toolfab run sample | cat', 'npx toolfab run sample > output'])('rejects non-word shell syntax in an example: %s', (example) => {
  const result = runCli(['draft', 'sample', '--example', example], { proj: newProj(), home: newHome() });
  expect(result.status).toBe(1);
});

it.each(['npx toolfab run sample $HOME', 'npx toolfab run sample $(printf x)', 'npx toolfab run sample `printf x`', 'npx toolfab run sample "hello $HOME"', 'npx toolfab run sample a\\ b', 'npx toolfab run sample >x', 'npx toolfab run sample | cat'])('rejects unsafe example in draft and discovery: %s', (example) => {
  const proj = newProj(); const home = newHome();
  const draft = runCli(['draft', 'sample', '--example', example], { proj, home });
  expect(draft.status).toBe(1);
  const sha = writeLive(proj, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example }]);
  const show = runCli(['show', 'sample'], { proj, home });
  expect(show.stdout).not.toContain(example);
  expect(show.stdout).toMatch(/invalid example/i);
  expect(runCli(['show', 'sample', '--json'], { proj, home }).stdout).not.toContain(example);
  expect(runCli(['list', '--json'], { proj, home }).stdout).not.toContain(example);
});

it('does not present a bare run command when no example exists', () => {
  const proj = newProj(); const home = newHome();
  const sha = writeLive(proj, 'sample', '#!/bin/bash\nexit 64\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', args: '<item>' }]);
  const out = runCli(['show', 'sample'], { proj, home }).stdout;
  expect(out).toMatch(/no example/i);
  expect(out).toMatch(/arguments may be required/i);
  expect(out).toContain('&lt;item&gt;');
  expect(out).not.toContain('npx toolfab run sample');
  const detail = runCli(['show', 'sample', '--json'], { proj, home }).stdout;
  expect(detail).toMatch(/no example.*arguments may be required/i);
  expect(detail).not.toContain('npx toolfab run sample');
  expect(runCli(['list'], { proj, home }).stdout).toContain('```sh\nnpx toolfab run sample\n```');
});

it.each(['\t', '\r', '\u001b', '\u007f'])('withholds commands for control characters in project paths: %j', (control) => {
  const cwd = join(newProj(), `project${control}part`); const home = newHome();
  mkdirSync(join(cwd, '.claude', 'toolfab'), { recursive: true });
  mkdirSync(join(cwd, 'scripts', 'agent-tools'), { recursive: true });
  const sha = writeLive(cwd, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(cwd, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run sample value' }]);
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: cwd, CURSOR_PROJECT_DIR: '' };
  for (const args of [['show', 'sample'], ['list'], ['show', 'sample', '--json'], ['list', '--json']]) {
    const out = runCli(args, { cwd, home, env }).stdout;
    expect(out).toContain('npx toolfab run sample');
  }
});

it('treats a dangling project registry as absent when run falls back to a personal tool', () => {
  const proj = newProj(); const home = newHome();
  symlinkSync(join(proj, 'missing-registry'), join(proj, '.claude', 'toolfab', 'registry.json'));
  const content = '#!/bin/bash\necho personal\n';
  writeFileSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run', 'sample'), content);
  writeUserRegistry(home, [{ name: 'sample', path: 'use-only-toolfab-to-run/sample', status: 'approved', approvedSha256: createHash('sha256').update(content).digest('hex'), interpreter: 'bash', example: 'npx toolfab run sample ok' }]);
  expect(runCli(['run', 'sample'], { proj, home }).stdout).toBe('personal\n');
  const show = runCli(['show', 'sample'], { proj, home });
  expect(show.status).toBe(0);
  expect(show.stdout).toContain('npx toolfab run sample ok');
  const list = runCli(['list', '--json'], { proj, home });
  expect(list.status).toBe(1);
});

it.each(['npx toolfab run sample café', "npx toolfab run sample 'literal $HOME'", 'npx toolfab run sample "two words"'])('accepts literal example arguments: %s', (example) => {
  const result = runCli(['draft', 'sample', '--example', example], { proj: newProj(), home: newHome() });
  expect(result.status, result.stderr).toBe(0);
});

it.each(["npx toolfab run sample 'hello!'", 'npx toolfab run sample "hello!"', 'npx toolfab run sample hello!'])('rejects history expansion in draft and discovery: %s', (example) => {
  const proj = newProj(); const home = newHome();
  expect(runCli(['draft', 'sample', '--example', example], { proj, home }).status).toBe(1);
  const sha = writeLive(proj, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example }]);
  const show = runCli(['show', 'sample'], { proj, home });
  expect(show.stdout).toMatch(/invalid example/i);
  expect(show.stdout).toMatch(/no usable example/i);
  expect(show.stdout).not.toContain(example);
  expect(runCli(['list', '--json'], { proj, home }).stdout).not.toContain(example);
});

it('lists a runnable bare command when neither example nor arguments are declared', () => {
  const proj = newProj(); const home = newHome();
  const sha = writeLive(proj, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', args: '' }]);
  const table = runCli(['list'], { proj, home });
  const json: unknown = JSON.parse(runCli(['list', '--json'], { proj, home }).stdout);
  expect(table.stdout).toContain('```sh\nnpx toolfab run sample\n```');
  expect(json).toMatchObject({ scopes: expect.arrayContaining([expect.objectContaining({ tools: [expect.objectContaining({ run: 'npx toolfab run sample' }) as unknown] }) as unknown]) as unknown });
  mkdirSync(join(proj, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(proj, 'node_modules', '.bin', 'toolfab'));
  const command = /```sh\n(npx toolfab run sample)\n```/.exec(table.stdout)?.[1];
  if (!command) throw new Error('missing command');
  const result = spawnSync('/bin/sh', ['-c', command], { cwd: proj, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: proj, CURSOR_PROJECT_DIR: '', npm_config_offline: 'true' } });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe('selected\n');
});

it('runs draft follow-up commands from the original directory for the selected project', () => {
  const host = join(newProj(), "selected 'project"); const cwd = newProj(); const home = newHome();
  mkdirSync(join(host, '.claude', 'toolfab'), { recursive: true });
  const env = { ...process.env, TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '', HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' };
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const listed = runCli(['list'], { cwd, home, env: { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '' } });
  const create = /^(`{3,})sh\n([\s\S]*?)\n\1$/m.exec(listed.stdout)?.[2];
  if (!create) throw new Error('missing draft command');
  const draft = spawnSync('/bin/sh', ['-c', create], { cwd, encoding: 'utf8', env });
  expect(draft.status, draft.stderr).toBe(0);
  expect(draft.stdout).toContain('npx toolfab draft my-tool --covers');
  expect(draft.stdout).toContain('npx toolfab check');
  const commands = Array.from(draft.stdout.matchAll(/^(`{3,})sh\n([\s\S]*?)\n\1$/gm), (match) => match[2] ?? '');
  const lint = commands.find((command) => command.includes('npx toolfab lint '));
  const approve = commands.find((command) => command.includes('npx toolfab approve '));
  if (!lint || !approve) throw new Error('missing follow-up commands');
  writeFileSync(join(host, '.claude', 'toolfab', 'staging', 'my-tool'), '#!/bin/bash\nprintf "ok\\n"\n');
  const checked = spawnSync('/bin/sh', ['-c', lint], { cwd, encoding: 'utf8', env });
  expect(checked.status, checked.stderr + checked.stdout).toBe(0);
  const preview = spawnSync('/bin/sh', ['-c', approve], { cwd, encoding: 'utf8', env });
  expect(preview.status, preview.stderr + preview.stdout).toBe(0);
  expect(preview.stdout).toContain('ok');
});

it.each(['--help', '--version'])('validates a draft example value that looks like a global flag: %s', (example) => {
  const result = runCli(['draft', 'sample', '--example', example], { proj: newProj(), home: newHome() });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/example/i);
});

it('documents the exclamation mark restriction in draft help', () => {
  const result = runCli(['draft', '--help'], { proj: newProj(), home: newHome() });
  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/without[^\n]*exclamation/i);
});

it('recognizes help when example text is the value of another draft option', () => {
  const result = runCli(['draft', 'sample', '--purpose', '--example', '--help'], { proj: newProj(), home: newHome() });
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('toolfab draft — scaffold');
});

it('keeps the bare list command for an unusable example when no arguments are declared', () => {
  const proj = newProj(); const home = newHome();
  const sha = writeLive(proj, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', args: '', example: 'npx toolfab run sample "bad!"' }]);
  const table = runCli(['list'], { proj, home }).stdout;
  const json: unknown = JSON.parse(runCli(['list', '--json'], { proj, home }).stdout);
  expect(table).toContain('```sh\nnpx toolfab run sample\n```');
  expect(json).toMatchObject({ scopes: expect.arrayContaining([expect.objectContaining({ tools: [expect.objectContaining({ run: 'npx toolfab run sample' }) as unknown] }) as unknown]) as unknown });
  expect(runCli(['show', 'sample'], { proj, home }).stdout).toMatch(/invalid example/i);
});

it.each(['project`tick', 'project\nnext'])('prints runnable fenced draft follow-ups for %s', (directory) => {
  const host = join(newProj(), directory); const cwd = newProj(); const home = newHome();
  mkdirSync(join(host, '.claude', 'toolfab'), { recursive: true });
  const env = { ...process.env, TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '', HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' };
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const list = runCli(['list'], { cwd, home, env: { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '' } });
  const create = /^(`{3,})sh\n([\s\S]*?)\n\1$/m.exec(list.stdout)?.[2];
  if (!create) throw new Error('missing fenced draft command');
  const draft = spawnSync('/bin/sh', ['-c', create], { cwd, encoding: 'utf8', env });
  expect(draft.status, draft.stderr).toBe(0);
  const commands = Array.from(draft.stdout.matchAll(/^(`{3,})sh\n([\s\S]*?)\n\1$/gm), (match) => match[2] ?? '');
  const lint = commands.find((command) => command.startsWith('npx toolfab lint '));
  const approve = commands.find((command) => command.includes('npx toolfab approve '));
  if (!lint || !approve) throw new Error('missing fenced follow-up commands');
  writeFileSync(join(host, '.claude', 'toolfab', 'staging', 'my-tool'), '#!/bin/bash\nprintf "ok\\n"\n');
  for (const command of [lint, approve]) {
    const result = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env });
    expect(result.status, result.stderr + result.stdout).toBe(0);
  }
});

it('withholds draft follow-up commands when the selected project path contains a control character', () => {
  const host = join(newProj(), 'project\tpart'); const cwd = newProj(); const home = newHome();
  mkdirSync(join(host, '.claude', 'toolfab'), { recursive: true });
  const result = runCli(['draft', 'sample', '--example', 'npx toolfab run sample'], { cwd, home, env: { CLAUDE_PROJECT_DIR: host, TOOLFAB_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' } });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toMatch(/path cannot be shown as a command/i);
  expect(result.stdout).not.toContain('npx toolfab lint');
  expect(result.stdout).not.toContain('npx toolfab approve');
});

it('preserves the list run prefix regardless of example, usage, or integrity', () => {
  const proj = newProj(); const home = newHome();
  const good = writeLive(proj, 'with-example', '#!/bin/bash\necho good\n');
  const other = writeLive(proj, 'without-example', '#!/bin/bash\necho good\n');
  writeLive(proj, 'drifted', '#!/bin/bash\necho changed\n');
  writeProjectRegistry(proj, [
    { name: 'with-example', path: 'scripts/agent-tools/with-example', status: 'approved', approvedSha256: good, interpreter: 'bash', args: '<item>', example: 'npx toolfab run with-example item' },
    { name: 'without-example', path: 'scripts/agent-tools/without-example', status: 'approved', approvedSha256: other, interpreter: 'bash', args: '<item>' },
    { name: 'drifted', path: 'scripts/agent-tools/drifted', status: 'approved', approvedSha256: '0'.repeat(64), interpreter: 'bash' },
  ]);
  const result = runCli(['list', '--json'], { proj, home });
  const data: unknown = JSON.parse(result.stdout);
  expect(result.stdout).not.toContain('npx toolfab run with-example item');
  expect(data).toMatchObject({ scopes: expect.arrayContaining([expect.objectContaining({ tools: [
    expect.objectContaining({ name: 'with-example', run: 'npx toolfab run with-example' }) as unknown,
    expect.objectContaining({ name: 'without-example', run: 'npx toolfab run without-example' }) as unknown,
    expect.objectContaining({ name: 'drifted', run: 'npx toolfab run drifted' }) as unknown,
  ] }) as unknown]) as unknown });
  const table = runCli(['list'], { proj, home }).stdout;
  for (const name of ['with-example', 'without-example', 'drifted']) expect(table).toContain(`\`\`\`sh\nnpx toolfab run ${name}\n\`\`\``);
});

it('runs fenced guidance from rendered output for a project path with underscores, spaces and an apostrophe', () => {
  const host = join(newProj(), "__tests__ folder's project"); const cwd = newProj(); const home = newHome();
  mkdirSync(join(host, '.claude', 'toolfab'), { recursive: true });
  const env = { ...process.env, TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '', HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' };
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const fences = (text: string): string[] => Array.from(text.matchAll(/^(`{3,}|~{3,})sh\n([\s\S]*?)\n\1$/gm), (match) => match[2] ?? '');
  const listed = runCli(['list'], { cwd, home, env: { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '' } });
  const create = fences(listed.stdout).find((line) => line.includes('toolfab draft my-tool'));
  if (!create) throw new Error('missing fenced create command');
  const draft = spawnSync('/bin/sh', ['-c', create], { cwd, encoding: 'utf8', env });
  expect(draft.status, draft.stderr).toBe(0);
  const commands = fences(draft.stdout);
  expect(commands).toHaveLength(4);
  expect(draft.stdout.replace(/^(`{3,}|~{3,})sh\n[\s\S]*?\n\1$/gm, '')).not.toContain('npx toolfab ');
  writeFileSync(join(host, '.claude', 'toolfab', 'staging', 'my-tool'), '#!/bin/bash\nprintf "ok\\n"\n');
  for (const command of commands) {
    const result = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env });
    expect(result.status, command + '\n' + result.stderr + result.stdout).toBe(0);
  }
  mkdirSync(join(host, 'scripts', 'agent-tools'), { recursive: true });
  const sha = writeLive(host, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(host, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run sample item' }]);
  const show = runCli(['show', 'sample'], { cwd, home, env: { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '' } });
  const example = fences(show.stdout)[0];
  if (!example) throw new Error('missing fenced example');
  const execution = spawnSync('/bin/sh', ['-c', example], { cwd, encoding: 'utf8', env });
  expect(execution.status, execution.stderr).toBe(0);
  expect(execution.stdout).toBe('selected\n');
  const unknown = runCli(['show', 'missing'], { cwd, home, env: { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: host, CURSOR_PROJECT_DIR: '' } });
  expect(unknown.status).toBe(127);
  const guidance = fences(unknown.stderr)[0];
  if (!guidance) throw new Error('missing fenced list guidance');
  const listing = spawnSync('/bin/sh', ['-c', guidance], { cwd, encoding: 'utf8', env });
  expect(listing.status, listing.stderr).toBe(0);
});

it('reports an invalid example even when the project path cannot be shown', () => {
  const cwd = join(newProj(), 'project\tpart'); const home = newHome();
  mkdirSync(join(cwd, '.claude', 'toolfab'), { recursive: true });
  mkdirSync(join(cwd, 'scripts', 'agent-tools'), { recursive: true });
  const sha = writeLive(cwd, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(cwd, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run sample "bad!"' }]);
  const result = runCli(['show', 'sample'], { cwd, home, env: { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: cwd, CURSOR_PROJECT_DIR: '' } });
  expect(result.stdout).toMatch(/invalid example/i);
  expect(result.stdout).not.toContain('npx toolfab run sample "bad!"');
});

it('lists commands that run as printed without host variables for project and personal tools', () => {
  const cwd = join(newProj(), "__tests__ folder's project"); const home = newHome();
  mkdirSync(join(cwd, '.claude', 'toolfab'), { recursive: true });
  mkdirSync(join(cwd, 'scripts', 'agent-tools'), { recursive: true });
  const projectBytes = '#!/bin/bash\necho project\n';
  const personalBytes = '#!/bin/bash\necho personal\n';
  const sha = writeLive(cwd, 'project-tool', projectBytes);
  writeFileSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run', 'personal-tool'), personalBytes);
  writeProjectRegistry(cwd, [{ name: 'project-tool', path: 'scripts/agent-tools/project-tool', status: 'approved', approvedSha256: sha, interpreter: 'bash' }]);
  writeUserRegistry(home, [{ name: 'personal-tool', path: 'use-only-toolfab-to-run/personal-tool', status: 'approved', approvedSha256: createHash('sha256').update(personalBytes).digest('hex'), interpreter: 'bash' }]);
  const noHost = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' };
  const table = runCli(['list'], { cwd, home, env: noHost });
  const json: unknown = JSON.parse(runCli(['list', '--json'], { cwd, home, env: noHost }).stdout);
  const project = `npx toolfab run --project '${cwd.replaceAll("'", "'\\''")}' project-tool`; const personal = 'npx toolfab run personal-tool';
  for (const command of [project, personal]) expect(table.stdout).toContain(`\`\`\`sh\n${command}\n\`\`\``);
  expect(json).toMatchObject({ scopes: expect.arrayContaining([
    expect.objectContaining({ scope: 'project', tools: [expect.objectContaining({ name: 'project-tool', run: project }) as unknown] }) as unknown,
    expect.objectContaining({ scope: 'user', tools: [expect.objectContaining({ name: 'personal-tool', run: personal }) as unknown] }) as unknown,
  ]) as unknown });
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  for (const [command, expected] of [[project, 'project\n'], [personal, 'personal\n']] as const) {
    const result = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env: { ...process.env, ...noHost, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' } });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(expected);
  }
});

it.each([
  ['no host variables', '', '', '', 'cwd'],
  ['relative Claude project', '', 'claude-relative', '', 'personal'],
  ['relative Claude malformed registry', '', 'claude-relative', '', 'personal', true],
  ['absolute Claude project', '', 'CLAUDE_ABS', '', 'claude-absolute'],
  ['relative Cursor project', '', '', 'cursor-relative', 'personal'],
  ['absolute Cursor project', '', '', 'CURSOR_ABS', 'cursor-absolute'],
  ['relative toolfab project', 'toolfab-relative', '', '', 'personal'],
  ['absolute toolfab project', 'TOOLFAB_ABS', '', '', 'toolfab-absolute'],
  ['toolfab takes precedence over Cursor and Claude', 'TOOLFAB_ABS', 'claude-relative', 'CURSOR_ABS', 'toolfab-absolute'],
  ['toolfab takes precedence over relative Cursor', 'TOOLFAB_ABS', '', 'cursor-relative', 'toolfab-absolute'],
])('lists the original registry selection for %s', (_label, toolfabValue, claudeValue, cursorValue, selected, malformed = false) => {
  const cwd = newProj(); const home = newHome();
  const roots = new Map<string, string>([['cwd', cwd]]);
  for (const name of ['claude-relative', 'claude-absolute', 'cursor-relative', 'cursor-absolute', 'toolfab-relative', 'toolfab-absolute']) {
    const root = join(cwd, name);
    mkdirSync(join(root, '.claude', 'toolfab'), { recursive: true });
    mkdirSync(join(root, 'scripts', 'agent-tools'), { recursive: true });
    roots.set(name, root);
  }
  for (const [name, root] of roots) writeProjectRegistry(root, [{ name, path: `scripts/agent-tools/${name}`, status: 'draft', purpose: `registry-${name}` }]);
  if (malformed) writeFileSync(join(roots.get('claude-relative') ?? '', '.claude', 'toolfab', 'registry.json'), '{');
  writeUserRegistry(home, [{ name: 'personal', path: 'use-only-toolfab-to-run/personal', status: 'draft', purpose: 'registry-personal' }]);
  const value = (input: string): string => input === 'CLAUDE_ABS' ? (roots.get('claude-absolute') ?? '') : input === 'CURSOR_ABS' ? (roots.get('cursor-absolute') ?? '') : input === 'TOOLFAB_ABS' ? (roots.get('toolfab-absolute') ?? '') : input;
  const env = { TOOLFAB_PROJECT_DIR: value(toolfabValue), CLAUDE_PROJECT_DIR: value(claudeValue), CURSOR_PROJECT_DIR: value(cursorValue) };
  const result = runCli(['list', '--json'], { cwd, home, env });
  expect(result.status, result.stderr).toBe(0);
  const data: unknown = JSON.parse(result.stdout);
  expect(data).toMatchObject({ scopes: expect.arrayContaining([
    expect.objectContaining({ scope: 'user', registry: { path: join(home, '.config', 'toolfab', 'registry.json'), status: 'present' }, tools: [expect.objectContaining({ name: 'personal' }) as unknown] }) as unknown,
  ]) as unknown });
  if (selected === 'personal') {
    expect(result.stdout).not.toContain('registry-cwd');
    expect(result.stdout).not.toContain('registry-claude-relative');
  } else {
    const expectedRoot = roots.get(selected);
    if (!expectedRoot) throw new Error('missing expected root');
    expect(data).toMatchObject({ scopes: expect.arrayContaining([
      expect.objectContaining({ scope: 'project', registry: { path: join(expectedRoot, '.claude', 'toolfab', 'registry.json'), status: 'present' }, tools: [expect.objectContaining({ name: selected, purpose: `registry-${selected}` }) as unknown] }) as unknown,
    ]) as unknown });
  }
});

it('withholds an example when symlink traversal and registry path normalization select different projects', () => {
  const listed = newProj(); const executed = newProj(); const home = newHome();
  mkdirSync(join(executed, 'child'));
  symlinkSync(join(executed, 'child'), join(listed, 'link'));
  for (const [root, purpose] of [[listed, 'listed'], [executed, 'executed']] as const) {
    const sha = writeLive(root, 'sample', `#!/bin/bash\necho ${purpose}\n`);
    writeProjectRegistry(root, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', purpose, example: 'npx toolfab run sample' }]);
  }
  const env = { TOOLFAB_PROJECT_DIR: executed, CLAUDE_PROJECT_DIR: `${listed}/link/..`, CURSOR_PROJECT_DIR: '' };
  expect(runCli(['run', 'sample'], { cwd: listed, home, env }).stdout).toBe('executed\n');
  const show = runCli(['show', 'sample'], { cwd: listed, home, env });
  expect(show.status).toBe(0);
  expect(show.stdout).toContain('| purpose | executed |');
  expect(show.stdout).not.toContain('different tool than list');
  expect(show.stdout).toContain('\ntoolfab run sample\n');
  const json: unknown = JSON.parse(runCli(['show', 'sample', '--json'], { cwd: listed, home, env }).stdout);
  expect(json).toMatchObject({ tool: { purpose: 'executed', run: 'toolfab run sample' } });
});

it.each(['shared registry', 'linked project without registry', 'normalized project path', 'no host', 'host project', 'personal'])('shows and executes the resolved tool: %s', (scenario) => {
  const listed = newProj(); const executed = newProj(); const home = newHome();
  const projectSha = writeLive(listed, 'sample', '#!/bin/bash\necho listed\n');
  const executedSha = writeLive(executed, 'sample', '#!/bin/bash\necho executed\n');
  const personalBytes = '#!/bin/bash\necho personal\n';
  writeFileSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run', 'sample'), personalBytes);
  writeProjectRegistry(listed, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: projectSha, interpreter: 'bash', purpose: 'listed', example: 'npx toolfab run sample' }]);
  writeUserRegistry(home, [{ name: 'sample', path: 'use-only-toolfab-to-run/sample', status: 'approved', approvedSha256: createHash('sha256').update(personalBytes).digest('hex'), interpreter: 'bash', purpose: 'personal', example: 'npx toolfab run sample' }]);
  let env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: listed, CURSOR_PROJECT_DIR: '' };
  let expected = 'listed';
  if (scenario === 'shared registry') {
    mkdirSync(join(listed, 'tools'));
    writeFileSync(join(listed, 'tools', 'sample'), '#!/bin/bash\necho listed\n');
    writeProjectRegistry(listed, [{ name: 'sample', path: 'tools/sample', status: 'approved', approvedSha256: projectSha, interpreter: 'bash', purpose: 'listed', example: 'npx toolfab run sample' }]);
    mkdirSync(join(home, '.claude', 'toolfab'));
    symlinkSync(join(listed, '.claude', 'toolfab', 'registry.json'), join(home, '.claude', 'toolfab', 'registry.json'));
    env = { ...env, TOOLFAB_PROJECT_DIR: home }; expected = 'personal';
  } else if (scenario === 'linked project without registry') {
    symlinkSync(executed, join(listed, 'alias'));
    env = { TOOLFAB_PROJECT_DIR: join(listed, 'alias'), CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' }; expected = 'personal';
  } else if (scenario === 'normalized project path') {
    writeProjectRegistry(executed, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: executedSha, interpreter: 'bash', purpose: 'executed', example: 'npx toolfab run sample' }]);
    mkdirSync(join(executed, 'child'));
    symlinkSync(join(executed, 'child'), join(listed, 'link'));
    env = { TOOLFAB_PROJECT_DIR: executed, CLAUDE_PROJECT_DIR: `${listed}/link/..`, CURSOR_PROJECT_DIR: '' }; expected = 'executed';
  } else if (scenario === 'no host') {
    env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' }; expected = 'personal';
  } else if (scenario === 'personal') {
    env = { TOOLFAB_PROJECT_DIR: executed, CLAUDE_PROJECT_DIR: executed, CURSOR_PROJECT_DIR: '' }; expected = 'personal';
  }
  const output = runCli(['show', 'sample'], { cwd: listed, home, env });
  expect(output.status, output.stderr).toBe(0);
  expect(output.stdout).toContain(`| purpose | ${expected} |`);
  expect(output.stdout).not.toContain('different tool than list');
  const command = /^(`{3,})sh\n([\s\S]*?)\n\1$/m.exec(output.stdout)?.[2];
  if (!command) throw new Error(`missing example: ${output.stdout}`);
  mkdirSync(join(listed, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(listed, 'node_modules', '.bin', 'toolfab'));
  // The session hook that exports TOOLFAB_PROJECT_DIR also puts the CLI on PATH.
  const path = env.TOOLFAB_PROJECT_DIR ? `${process.env['PATH'] ?? ''}${delimiter}${join(listed, 'node_modules', '.bin')}` : process.env['PATH'];
  const result = spawnSync('/bin/sh', ['-c', command], { cwd: listed, encoding: 'utf8', env: { ...process.env, ...env, PATH: path, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' } });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe(`${expected}\n`);
});


it('runs the documented quick start and its displayed example without a host project', () => {
  const cwd = join(makeTmpDir('toolfab-quickstart-'), "fresh project 'one"); const home = newHome();
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !['TOOLFAB_PROJECT_DIR', 'CLAUDE_PROJECT_DIR', 'CURSOR_PROJECT_DIR'].includes(key)));
  const env = { ...inherited, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' };
  const readme = readFileSync(join(REPO_ROOT, 'README.md'), 'utf8');
  const section = readme.split('## Quick start in a local repository')[1]?.split('## Your first tool')[0];
  if (!section) throw new Error('missing quick start');
  const blocks = Array.from(section.matchAll(/```(?:sh|bash)\n([\s\S]*?)```/g), (match) => match[1] ?? '');
  if (blocks.length !== 3) throw new Error('unexpected quick start blocks');
  const execute = (command: string) => spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env });
  for (const command of (blocks[0] ?? '').trim().split('\n')) {
    const result = execute(command);
    expect(result.status, command + result.stderr + result.stdout).toBe(0);
  }
  writeFileSync(join(cwd, '.claude', 'toolfab', 'staging', 'hello'), blocks[1] ?? '');
  for (const command of (blocks[2] ?? '').trim().split('\n')) {
    const result = execute(command);
    expect(result.status, command + result.stderr + result.stdout).toBe(0);
  }
  const show = execute('npx toolfab show hello');
  expect(show.status, show.stderr).toBe(0);
  const example = /^(`{3,})sh\n([\s\S]*?)\n\1$/m.exec(show.stdout)?.[2];
  if (!example) throw new Error('missing example');
  expect(example).toContain('--project');
  const result = execute(example);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe('Hello world\n');
});


it('preserves quoted example arguments in a standalone project invocation', () => {
  const cwd = newProj(); const home = newHome();
  const sha = writeLive(cwd, 'report', '#!/bin/bash\nprintf "%s\\n" "$1"\n');
  writeProjectRegistry(cwd, [{ name: 'report', path: 'scripts/agent-tools/report', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run report "two words"' }]);
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' };
  mkdirSync(join(cwd, 'node_modules', '.bin'), { recursive: true });
  symlinkSync(CLI, join(cwd, 'node_modules', '.bin', 'toolfab'));
  const show = runCli(['show', 'report'], { cwd, home, env });
  const command = /^(`{3,})sh\n([\s\S]*?)\n\1$/m.exec(show.stdout)?.[2];
  if (!command) throw new Error(show.stderr + show.stdout);
  expect(command).toContain('report "two words"');
  const result = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env: { ...process.env, ...env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: '', npm_config_offline: 'true' } });
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe('two words\n');
  const detail: unknown = JSON.parse(runCli(['show', 'report', '--json'], { cwd, home, env }).stdout);
  expect(detail).toMatchObject({ tool: { run: command, example: command } });
});

it('withholds a standalone example when its project path contains a control character', () => {
  const cwd = join(newProj(), 'project\tpart'); const home = newHome();
  mkdirSync(join(cwd, '.claude', 'toolfab'), { recursive: true });
  mkdirSync(join(cwd, 'scripts', 'agent-tools'), { recursive: true });
  const sha = writeLive(cwd, 'sample', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(cwd, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run sample' }]);
  const env = { TOOLFAB_PROJECT_DIR: '', CLAUDE_PROJECT_DIR: '', CURSOR_PROJECT_DIR: '' };
  const output = runCli(['show', 'sample'], { cwd, home, env });
  expect(output.status).toBe(0);
  expect(output.stdout).toMatch(/path cannot be shown as a command/i);
  expect(output.stdout).not.toContain('npx toolfab run');
});
