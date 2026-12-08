/** Availability is a snapshot: executable removal or permissions can change before the next spawn. */
import type { SpawnSyncReturns } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', () => ({
  /** Model Node's nullable output on ENOENT after a successful availability probe. */
  spawnSync(command: string, args: string[]): SpawnSyncReturns<Buffer | null> {
    const probe = command === 'which' || args.includes('--version') || args.includes('-c');
    return {
      pid: 0,
      output: [null, null, null],
      stdout: null,
      stderr: null,
      status: probe ? 0 : null,
      signal: null,
      ...(probe ? {} : { error: new Error('spawn ENOENT') }),
    };
  },
}));

import { _lintGate } from '../src/commands/lint.js';
import { _tryChflags } from '../src/lib/fsutil.js';

describe('spawn failures after availability probes', () => {
  it('refuses a Node draft when the syntax checker cannot start', () => {
    const result = _lintGate(Buffer.from('#!/usr/bin/env node\nconsole.log(1);\n'), 'draft');
    expect(result.errors.map(error => error.rule)).toContain('node-syntax');
  });
  it('reports proposal diagnostics when bash and shellcheck return null output', () => {
    const result = _lintGate(Buffer.from('#!/bin/bash\necho value\n'), 'draft.sh');
    expect(result.errors.map(error => error.rule)).toEqual(expect.arrayContaining(['bash-syntax', 'shellcheck']));
    expect(result.errors.map(error => error.message).join('\n')).toContain('exit null');
  });
  it('reports immutable-file protection failure when stderr is null', () => {
    expect(_tryChflags('uchg', '/missing/tool')).toEqual({ ok: false, reason: 'chflags uchg exited with status null' });
  });
});
