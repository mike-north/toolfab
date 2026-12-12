/** Empty registry slots must not hide live integrity evidence or block unrelated lifecycle operations. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { _readRegistry } from '../src/lib/registry.js';
import { cleanupTmpDirs, newProj, newHome, newDraftTool, runCli, writeProjectRegistry, writeUserRegistry, writeStaged, writeUserStaged, writeLive, sha256Hex } from './helpers.js';

afterAll(cleanupTmpDirs);

describe.each([false, true])('empty slots in user scope %s', user => {
  it('keeps drift visible in inventory, verification and mining', () => {
    const proj = newProj();
    const home = newHome();
    const path = user ? 'use-only-toolfab-to-run/protected' : 'scripts/agent-tools/protected';
    if (user) writeFileSync(join(home, '.config/toolfab/use-only-toolfab-to-run/protected'), 'changed\n');
    else writeLive(proj, 'protected', 'changed\n');
    const regPath = user ? join(home, '.config/toolfab/registry.json') : join(proj, '.claude/toolfab/registry.json');
    const tool = { name: 'protected', path, status: 'approved', approvedSha256: sha256Hex('approved\n'), replaces: ['git'] };
    writeFileSync(regPath, JSON.stringify({ tools: [null, tool, null] }));
    const list = runCli(['list'], {proj, home});
    expect(list.status).toBe(1);
    expect(list.stdout).toContain('| protected |');
    expect(list.stdout).toContain('DRIFTED');
    expect(list.stdout).not.toContain('PARSE ERROR');
    const verify = runCli(['verify', path, ...(user ? ['--user'] : [])], {proj, home});
    expect(verify.status).toBe(1);
    expect(verify.stdout).toBe(`DRIFTED  protected\t${path}\n`);
    expect(verify.stderr).toBe('');
    expect(_readRegistry(regPath)?.tools).toEqual([null, tool, null]);
    writeFileSync(join(proj, '.claude/toolfab/history.jsonl'), Array.from({length: 3}, () => JSON.stringify({command: 'git status', exitCode: 0})).join('\n'));
    const analyze = runCli(['analyze'], {proj, home});
    expect(analyze.status).toBe(0);
    expect(analyze.stdout).toContain('protected');
    expect(analyze.stderr).toBe('');

    writeFileSync(regPath, JSON.stringify({ tools: [null, { ...tool, replaces: undefined, covers: ['git'] }, null] }));
    const legacy = runCli(['verify', path, ...(user ? ['--user'] : [])], {proj, home});
    expect(legacy.status).toBe(1);
    expect(legacy.stdout).toBe(`DRIFTED  protected\t${path}\n`);
    expect(legacy.stderr).toMatch(/Error: protected:.*covers.*replaces/i);
  });

  it('promotes and retires a real draft while preserving empty slots and metadata', () => {
    const proj = newProj();
    const home = newHome();
    const draft = { ...newDraftTool('sample'), ...(user ? {path: 'use-only-toolfab-to-run/sample', staged: {path: 'staging/sample'}} : {}) };
    const bytes = '#!/bin/bash\necho sample\n';
    if (user) { writeUserRegistry(home, [draft]); writeUserStaged(home, 'sample', bytes); }
    else { writeProjectRegistry(proj, [draft]); writeStaged(proj, 'sample', bytes); }
    const regPath = user ? join(home, '.config/toolfab/registry.json') : join(proj, '.claude/toolfab/registry.json');
    const initial = _readRegistry(regPath);
    expect(initial).not.toBeNull();
    writeFileSync(regPath, JSON.stringify({...initial, ownerNote: 'retain', tools: [null, ...initial?.tools ?? [], null]}));
    const args = user ? ['--user'] : [];
    const approve = runCli(['approve', draft.path, ...args], {proj, home});
    expect(approve.status, approve.stderr).toBe(0);
    expect(_readRegistry(regPath)?.tools).toMatchObject([null, {status: 'approved', approvedSha256: sha256Hex(bytes)}, null]);
    const revoke = runCli(['revoke', draft.path, ...args], {proj, home});
    expect(revoke.status, revoke.stderr).toBe(0);
    expect(_readRegistry(regPath)?.tools).toMatchObject([null, {status: 'retired'}, null]);
    expect(readFileSync(regPath, 'utf8')).toContain('"ownerNote": "retain"');
  });
});
