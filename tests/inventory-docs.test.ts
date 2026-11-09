/** Guard agent discovery guidance and keep documented inventory limits tied to its source. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync('plugins/toolfab/src/toolfab-inventory.ts', 'utf8');
const readme = readFileSync('plugins/toolfab/README.md', 'utf8');
const skill = readFileSync('plugins/toolfab/skills/toolfab/SKILL.md', 'utf8');

/** Require each documented value to correspond to the source expression governing it. */
function assertDocumentedLimits(document: string): void {
  const patterns = [
    [/const OUTPUT_LIMIT = (\d+)/, /\b(\d+)-byte output cap/],
    [/clean\(entry\.name, (\d+)\)/, /names: (\d+) code points/],
    [/clean\(entry\.purpose, (\d+)\)/, /purposes: (\d+) code points/],
    [/clean\(entry\.args, (\d+)\)/, /argument summaries: (\d+) code points/],
    [/clean\(path, (\d+)\)/, /limited to (\d+) code points/],
    [/chars\.length <= (\d+)/, /longer than (\d+) code points/],
    [/chars\.slice\(0, (\d+)\)/, /first (\d+) code points/],
    [/chars\.slice\(-(\d+)\)/, /last (\d+) code points/],
  ];
  for (const [implementation, documentation] of patterns) {
    expect(implementation).toBeDefined();
    expect(documentation).toBeDefined();
    if (!implementation || !documentation) throw new Error('Missing limit pattern');
    const actual = implementation.exec(source)?.[1];
    expect(actual).toBeDefined();
    expect(documentation.exec(document)?.[1]).toBe(actual);
  }
}

describe('SessionStart inventory documentation', () => {
  it('keeps the discovery step concise and describes its authority and fallback', () => {
    const step = skill.split('## Before running a watched command')[1]?.split('\n2.')[0] ?? '';
    expect(step).toMatch(/SessionStart inventory first/);
    expect(step).toMatch(/primary discovery channel/);
    expect(step).toMatch(/inherited approval status only/);
    expect(step).toMatch(/pins and host permissions (?:are )?not verified/);
    expect(step).toMatch(/if (?:there is )?no inventory in context[\s\S]*or[\s\S]*truncated[\s\S]*read\s+`\.claude\/toolfab\/registry\.json`[\s\S]*`~\/\.claude\/toolfab\/registry\.json`/i);
    expect(step).not.toMatch(/8192|240|500/);
    expect(step).toMatch(/use it/);
    expect(step).toMatch(/project tool shadows a same-named user tool/);
  });

  it('documents source-derived bounds and rejects a changed documented limit', () => {
    assertDocumentedLimits(readme);
    expect(() => { assertDocumentedLimits(readme.replace(/\b\d+-byte output cap/, '1-byte output cap')); }).toThrow();
  });
});
