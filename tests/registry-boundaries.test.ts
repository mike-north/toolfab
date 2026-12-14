/** Registry identity and integrity contracts use declared outcomes, independent of checkout history. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/** Only the installed executable under test is run; archival differential evidence belongs outside this suite. */
const root = resolve(import.meta.dirname, '..');
const temporary = mkdtempSync(join(tmpdir(), 'toolfab-registry-boundaries-'));
afterAll(() => { rmSync(temporary, {recursive: true, force: true}); });

/** Each execution gets isolated project/home state; no installed registry or live user artifact is consulted. */
function fixture(scope: 'project' | 'user') {
  const directory = mkdtempSync(join(temporary, 'case-'));
  const project = join(directory, 'project');
  const home = join(directory, 'home');
  for (const path of [join(project, '.claude/toolfab'), join(project, 'scripts/agent-tools'), join(home, '.config/toolfab/use-only-toolfab-to-run')]) mkdirSync(path, {recursive: true});
  const path = scope === 'project' ? 'scripts/agent-tools/protected' : 'use-only-toolfab-to-run/protected';
  const live = scope === 'project' ? join(project, path) : join(home, '.config/toolfab', path);
  const bytes = '#!/bin/bash\necho changed\n';
  writeFileSync(live, bytes);
  const pin = createHash('sha256').update(bytes).digest('hex');
  const registry = scope === 'project' ? join(project, '.claude/toolfab/registry.json') : join(home, '.config/toolfab/registry.json');
  const entry = {name: 'protected', path, status: 'approved', approvedSha256: pin, interpreter: 'bash', example: 'npx toolfab run protected'};
  return {scope, project, home, live, pin, registry, entry};
}

/** Exercise installed executable IO directly; hook exit zero is not itself an allow/deny assertion. */
function invoke(executable: string, state: ReturnType<typeof fixture>, args: string[], command?: string) {
  const result = spawnSync(process.execPath, [executable, ...args], {
    cwd: state.project, encoding: 'utf8',
    ...(command === undefined ? {} : {input: JSON.stringify({tool_name: 'Bash', tool_input: {command}, cwd: state.project})}),
    env: {...process.env, HOME: state.home, USERPROFILE: state.home, XDG_CONFIG_HOME: '', APPDATA: '', CLAUDE_PROJECT_DIR: state.project, CURSOR_PROJECT_DIR: '', CLAUDE_TOOLFAB_HOOK: '', CLAUDE_PLUGIN_ROOT: ''},
  });
  expect(result.error).toBeUndefined();
  return {status: result.status, stdout: result.stdout, stderr: result.stderr};
}

/** A hook denial is a successful hook process carrying the host's explicit denial contract. */
function denial(reason: string) {
  return {status: 0, stdout: JSON.stringify({hookSpecificOutput: {hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason}}), stderr: ''};
}

/** Declared integrity controls preserve the existing status/hash messages and scope-specific approval command. */
function integrityOutcome(state: ReturnType<typeof fixture>, failure: 'status' | 'pin' | null) {
  if (failure === null) return {status: 0, stdout: '', stderr: ''};
  const approve = `/toolfab:approve ${state.entry.path}${state.scope === 'user' ? ' --user' : ''}`;
  if (failure === 'status') {
    return denial('`protected` is registered but not yet approved. Have the user proofread it, ' +
      `then run \`${approve}\` before using it.`);
  }
  const shown = state.scope === 'user' ? state.live : state.entry.path;
  return denial(`\`protected\` (${shown}) has changed since it was approved (sha256 mismatch), so ` +
    'its prior approval no longer applies. Have the user re-review the new contents and run ' +
    `\`${approve}\` to re-pin it.`);
}

/** Inventory cells are declared test data; malformed display metadata must not change independent integrity state. */
interface InventoryControl {
  integrity: 'OK' | 'draft' | 'DRIFTED';
  status: 'approved' | '';
  purpose: '' | '42';
}

/** Wrong-type status/pins retain their denial semantics; other metadata cannot erase a registered path. */
const mutations: {label: string; fields: Record<string, unknown>; failure: 'status' | 'pin' | null; inventory: InventoryControl}[] = [
  {label: 'valid control', fields: {}, failure: null, inventory: {integrity: 'OK', status: 'approved', purpose: ''}},
  {label: 'numeric purpose', fields: {purpose: 42}, failure: null, inventory: {integrity: 'OK', status: 'approved', purpose: ''}},
  {label: 'nonarray covers', fields: {covers: 'unused-for-hash'}, failure: null, inventory: {integrity: 'OK', status: 'approved', purpose: ''}},
  {label: 'null status', fields: {status: null}, failure: 'status', inventory: {integrity: 'draft', status: '', purpose: ''}},
  {label: 'null pin', fields: {approvedSha256: null}, failure: 'pin', inventory: {integrity: 'DRIFTED', status: 'approved', purpose: ''}},
  {label: 'empty purpose and args', fields: {purpose: '', args: ''}, failure: null, inventory: {integrity: 'OK', status: 'approved', purpose: ''}},
  {label: 'empty covers', fields: {covers: ''}, failure: null, inventory: {integrity: 'OK', status: 'approved', purpose: ''}},
  {label: 'empty status', fields: {status: ''}, failure: 'status', inventory: {integrity: 'draft', status: '', purpose: ''}},
  {label: 'empty pin', fields: {approvedSha256: ''}, failure: 'pin', inventory: {integrity: 'DRIFTED', status: 'approved', purpose: ''}},
];

/** Exact row formatting makes empty/nullish display behavior visible without depending on a long report footer. */
function inventoryRow(state: ReturnType<typeof fixture>, control: InventoryControl, malformed = false): string {
  const name = malformed ? 'protected (malformed)' : 'protected';
  return `| ${name} | \`${state.entry.path}\` | ${control.status} | ${control.integrity} | ${control.purpose} | \`\` | `;
}

function assertInventory(output: string, state: ReturnType<typeof fixture>, control: InventoryControl, malformed = false): void {
  const row = output.split('\n').find(line => line.startsWith('| protected'));
  expect(row).toContain(inventoryRow(state, control, malformed));
  if (control.integrity === 'OK' && control.status === 'approved') {
    expect(row).toContain('see below');
    expect(output).toContain('```sh\nnpx toolfab run protected\n```');
  } else {
    expect(row).toContain('Not runnable:');
    expect(output).not.toContain('```sh\nnpx toolfab run protected\n```');
  }
}

for (const scope of ['project', 'user'] as const) {
  describe(`${scope} registered-path preservation`, () => {
    for (const mutation of mutations) {
      for (const drifted of [false, true]) {
        it(`${mutation.label}, drifted=${String(drifted)} preserves hook pin/status outcome`, () => {
          const state = fixture(scope);
          writeFileSync(state.registry, JSON.stringify({version: 1, tools: [{...state.entry, approvedSha256: drifted ? '0'.repeat(64) : state.pin, ...mutation.fields}]}));
          const after = invoke(join(root, 'plugins/toolfab/scripts/toolfab-check.mjs'), state, [], state.live);
          // A status refusal precedes pin checking; unrelated metadata retains the matching/drifted control.
          const failure = mutation.failure ?? (drifted ? 'pin' : null);
          expect(after).toEqual(integrityOutcome(state, failure));
        });
      }
    }
    for (const mutation of mutations) {
      it(`${mutation.label} preserves CLI field-consumption and empty-string semantics`, () => {
        const state = fixture(scope);
        writeFileSync(state.registry, JSON.stringify({version: 1, tools: [{...state.entry, ...mutation.fields}]}));
        const after = invoke(join(root, 'plugins/toolfab/scripts/toolfab.mjs'), state, ['list']);
        expect(after.status).toBe(mutation.inventory.integrity === 'DRIFTED' ? 1 : 0);
        expect(after.stderr).toBe('');
        assertInventory(after.stdout, state, mutation.inventory, mutation.label === 'null status');
      });
    }
    for (const fields of [{purpose: 42}, {covers: 'unused'}, {status: null}, {approvedSha256: null}]) {
      for (const drifted of [false, true]) {
        it(`unrelated metadata ${JSON.stringify(fields)}, drifted=${String(drifted)} cannot hide CLI inventory`, () => {
          const state = fixture(scope);
          writeFileSync(state.registry, JSON.stringify({version: 1, tools: [{...state.entry, approvedSha256: drifted ? '0'.repeat(64) : state.pin}, {name: 'unrelated', path: scope === 'project' ? 'scripts/agent-tools/unrelated' : 'use-only-toolfab-to-run/unrelated', status: 'draft', ...fields}]}));
          const after = invoke(join(root, 'plugins/toolfab/scripts/toolfab.mjs'), state, ['list']);
          expect(after.status).toBe(drifted ? 1 : 0);
          expect(after.stderr).toBe('');
          assertInventory(after.stdout, state, {integrity: drifted ? 'DRIFTED' : 'OK', status: 'approved', purpose: ''});
          expect(after.stdout).not.toContain('lists no tools');
        });
      }
    }
  });
}

it('redirect formatting retains inherited truthy and empty-string purpose/argument semantics', () => {
  for (const {purpose, description} of [{purpose: 42, description: '42'}, {purpose: '', description: 'see the registry'}, {purpose: 'explanation', description: 'explanation'}]) {
    const state = fixture('project');
    writeFileSync(join(state.project, '.claude/toolfab/config.json'), JSON.stringify({watchlist: {add: ['^watched-command$']}}));
    writeFileSync(state.registry, JSON.stringify({version: 1, tools: [{...state.entry, covers: ['^watched-command$'], purpose, args: ''}]}));
    const after = invoke(join(root, 'plugins/toolfab/scripts/toolfab-check.mjs'), state, [], 'watched-command');
    expect(after).toEqual(denial('A purpose-built, pre-approved tool already covers this. Run ' +
      `\`${state.entry.path}\` (the approved \`protected\` tool) instead of a one-off command — ${description}. ` +
      'It exists precisely so this narrow operation is allowlisted while the broad command stays gated. ' +
      'If it genuinely does not fit, tell the user why and ask them to run the raw command.'));
  }
});
