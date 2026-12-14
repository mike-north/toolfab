/** Protect the ratified map as exact repository bytes, without external source or history access. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

/** The complete v6 source, including its final newline, determines this digest. */
const ratifiedSha256 = 'e2b5cfb396a2f73a7cea91ab44d8bc029b3f9f1c669e8588d540270b2628c609';

it('keeps exactly one full-line map boundary and the complete ratified v6 bytes', () => {
  const instructions = readFileSync(new URL('../AGENTS.md', import.meta.url));
  const text = instructions.toString('utf8');
  const begin = '<!-- ecosystem-map:begin -->';
  const end = '<!-- ecosystem-map:end -->';
  expect(text.split(begin), 'begin marker must occur exactly once').toHaveLength(2);
  expect(text.split(end), 'end marker must occur exactly once').toHaveLength(2);
  expect(text.match(/^<!-- ecosystem-map:begin -->$/gm), 'begin marker must be an exact full line').toHaveLength(1);
  expect(text.match(/^<!-- ecosystem-map:end -->$/gm), 'end marker must be an exact full line').toHaveLength(1);

  // Slice original bytes so newline or encoding changes cannot disappear through normalization.
  const bodyStart = instructions.indexOf(`${begin}\n`) + Buffer.byteLength(`${begin}\n`);
  const bodyEnd = instructions.indexOf(end);
  expect(instructions.indexOf(`${begin}\n`), 'begin line must end with LF').toBeGreaterThanOrEqual(0);
  expect(bodyEnd, 'end marker must follow the complete map body').toBeGreaterThan(bodyStart);
  expect(instructions[bodyEnd - 1], 'end marker must start a new line').toBe(10);
  const body = instructions.subarray(bodyStart, bodyEnd);
  expect(createHash('sha256').update(body).digest('hex')).toBe(ratifiedSha256);
});
