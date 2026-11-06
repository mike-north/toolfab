/** Registry identity and integrity outcomes must survive untrusted optional metadata during tooling conversion. */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/** Accepted extraction executables supply differential controls; assertions also state the intended observable contract. */
const accepted = '2739c1e753668a8184f13719df2626e1f4a3b516';
const root = resolve(import.meta.dirname, '..');
const temporary = mkdtempSync(join(tmpdir(), 'toolfab-registry-boundaries-'));
const baseHook = join(temporary, 'base-hook.mjs');
const baseCli = join(temporary, 'base-cli.mjs');
for (const [output, source] of [[baseHook, 'toolfab-check.mjs'], [baseCli, 'toolfab.mjs']] as const) {
  writeFileSync(output, execFileSync('git', ['show', `${accepted}:plugins/toolfab/scripts/${source}`], {cwd: root}));
}
afterAll(() => { rmSync(temporary, {recursive: true, force: true}); });

/** Each execution gets isolated project/home state; no installed registry or live user artifact is consulted. */
function fixture(scope: 'project' | 'user') {
  const directory = mkdtempSync(join(temporary, 'case-'));
  const project = join(directory, 'project');
  const home = join(directory, 'home');
  for (const path of [join(project, '.claude/toolfab'), join(project, 'scripts/agent-tools'), join(home, '.claude/toolfab/tools')]) mkdirSync(path, {recursive: true});
  const path = scope === 'project' ? 'scripts/agent-tools/protected' : 'tools/protected';
  const live = scope === 'project' ? join(project, path) : join(home, '.claude/toolfab', path);
  const bytes = '#!/bin/sh\necho changed\n';
  writeFileSync(live, bytes);
  const pin = createHash('sha256').update(bytes).digest('hex');
  const registry = join(scope === 'project' ? project : home, '.claude/toolfab/registry.json');
  const entry = {name: 'protected', path, status: 'approved', approvedSha256: pin};
  return {project, home, live, pin, registry, entry};
}

/** Exercise installed executable IO directly; hook exit zero is not itself an allow/deny assertion. */
function invoke(executable: string, state: ReturnType<typeof fixture>, args: string[], command?: string) {
  const result = spawnSync(process.execPath, [executable, ...args], {
    cwd: state.project, encoding: 'utf8',
    ...(command === undefined ? {} : {input: JSON.stringify({tool_name: 'Bash', tool_input: {command}, cwd: state.project})}),
    env: {...process.env, HOME: state.home, CLAUDE_PROJECT_DIR: state.project, CURSOR_PROJECT_DIR: '', CLAUDE_TOOLFAB_HOOK: '', CLAUDE_PLUGIN_ROOT: ''},
  });
  expect(result.error).toBeUndefined();
  return {status: result.status, stdout: result.stdout, stderr: result.stderr};
}

/** Wrong-type status/pins still participate in equality checks; display/coverage metadata cannot erase a path. */
const mutations: {label: string; fields: Record<string, unknown>; deniesMatchingPin: boolean}[] = [
  {label: 'valid control', fields: {}, deniesMatchingPin: false},
  {label: 'numeric purpose', fields: {purpose: 42}, deniesMatchingPin: false},
  {label: 'nonarray covers', fields: {covers: 'unused-for-hash'}, deniesMatchingPin: false},
  {label: 'null status', fields: {status: null}, deniesMatchingPin: true},
  {label: 'null pin', fields: {approvedSha256: null}, deniesMatchingPin: true},
  {label: 'empty purpose and args', fields: {purpose: '', args: ''}, deniesMatchingPin: false},
  {label: 'empty covers', fields: {covers: ''}, deniesMatchingPin: false},
  {label: 'empty status', fields: {status: ''}, deniesMatchingPin: true},
  {label: 'empty pin', fields: {approvedSha256: ''}, deniesMatchingPin: true},
];

for (const scope of ['project', 'user'] as const) {
  describe(`${scope} registered-path preservation`, () => {
    for (const mutation of mutations) {
      for (const drifted of [false, true]) {
        it(`${mutation.label}, drifted=${String(drifted)} preserves hook pin/status outcome`, () => {
          const state = fixture(scope);
          writeFileSync(state.registry, JSON.stringify({version: 1, tools: [{...state.entry, approvedSha256: drifted ? '0'.repeat(64) : state.pin, ...mutation.fields}]}));
          const before = invoke(baseHook, state, [], state.live);
          const after = invoke(join(root, 'plugins/toolfab/scripts/toolfab-check.mjs'), state, [], state.live);
          expect(before.status).toBe(0);
          if (drifted || mutation.deniesMatchingPin) expect(before.stdout).toContain('"permissionDecision":"deny"');
          else expect(before.stdout).toBe('');
          expect(after).toEqual(before);
        });
      }
    }
    for (const mutation of mutations) {
      it(`${mutation.label} preserves CLI field-consumption and empty-string semantics`, () => {
        const state = fixture(scope);
        writeFileSync(state.registry, JSON.stringify({version: 1, tools: [{...state.entry, ...mutation.fields}]}));
        const before = invoke(baseCli, state, ['list']);
        const after = invoke(join(root, 'plugins/toolfab/scripts/toolfab.mjs'), state, ['list']);
        const expected = mutation.label.includes('status') ? 'draft' : mutation.deniesMatchingPin ? 'DRIFTED' : 'OK';
        expect(before.status).toBe(expected === 'DRIFTED' ? 1 : 0);
        expect(before.stdout).toContain(`| ${expected} |`);
        expect(after.status).toBe(before.status);
        const row = (text: string) => text.split('\n').find(line => line.startsWith('| protected |'));
        expect(row(before.stdout)).toBeDefined();
        expect(row(after.stdout)).toBe(row(before.stdout));
      });
    }
    for (const fields of [{purpose: 42}, {covers: 'unused'}, {status: null}, {approvedSha256: null}]) {
      for (const drifted of [false, true]) {
        it(`unrelated metadata ${JSON.stringify(fields)}, drifted=${String(drifted)} cannot hide CLI inventory`, () => {
          const state = fixture(scope);
          writeFileSync(state.registry, JSON.stringify({version: 1, tools: [{...state.entry, approvedSha256: drifted ? '0'.repeat(64) : state.pin}, {name: 'unrelated', path: scope === 'project' ? 'scripts/agent-tools/unrelated' : 'tools/unrelated', status: 'draft', ...fields}]}));
          const before = invoke(baseCli, state, ['list']);
          const after = invoke(join(root, 'plugins/toolfab/scripts/toolfab.mjs'), state, ['list']);
          for (const output of [before, after]) {
            expect(output.status).toBe(drifted ? 1 : 0);
            expect(output.stdout).toContain('| protected |');
            expect(output.stdout).toContain(drifted ? '| DRIFTED |' : '| OK |');
            expect(output.stdout).not.toContain('lists no tools');
          }
        });
      }
    }
  });
}

it('redirect formatting retains inherited truthy and empty-string purpose/argument semantics', () => {
  for (const purpose of [42, '', 'explanation']) {
    const state = fixture('project');
    writeFileSync(join(state.project, '.claude/toolfab/config.json'), JSON.stringify({watchlist: {add: ['^watched-command$']}}));
    writeFileSync(state.registry, JSON.stringify({version: 1, tools: [{...state.entry, covers: ['^watched-command$'], purpose, args: ''}]}));
    const before = invoke(baseHook, state, [], 'watched-command');
    const after = invoke(join(root, 'plugins/toolfab/scripts/toolfab-check.mjs'), state, [], 'watched-command');
    expect(before.stdout).toContain('"permissionDecision":"deny"');
    expect(before.stdout).toContain(purpose === '' ? 'see the registry' : String(purpose));
    expect(after).toEqual(before);
  }
});
