/** Generate reviewable CLI help and API Documenter output, or compare them without editing tracked docs. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Execute only documentation tools and read-only CLI help; this path cannot publish. */
function run(command: string, args: string[]): string {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stdout + result.stderr);
  return result.stdout;
}
/** Collect all generated pages so stale pages also fail verification. */
function pages(root: string, directory = root): Map<string, string> {
  const result = new Map<string, string>();
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) for (const [name, contents] of pages(root, path)) result.set(name, contents);
    else result.set(relative(root, path), readFileSync(path, 'utf8').replaceAll('\r\n', '\n').replace(/[ \t]+$/gm, '').trimEnd() + '\n');
  }
  return result;
}
mkdirSync('.tmp', { recursive: true });
/** Documentation output is isolated so verification never overwrites reviewed pages. */
const temporary = mkdtempSync(resolve('.tmp/documentation-'));
try {
  run(process.execPath, ['scripts/check-api.ts']);
  run(process.execPath, [fileURLToPath(new URL('./bin/api-documenter', import.meta.resolve('@microsoft/api-documenter/package.json'))), 'markdown', '-i', 'packages/toolfab/temp', '-o', temporary]);
  const help = ['', 'approve', 'revoke', 'verify', 'draft', 'check', 'lint', 'list', 'show', 'analyze'].map(verb => run(process.execPath, ['plugins/toolfab/scripts/toolfab.mjs', ...(verb ? [verb] : []), '--help'])).join('\n');
  const cli = '# toolfab CLI\n\nThis package exposes the `toolfab` executable only. It exports no programmatic library. Internal modules and hook executables are implementation details. API Extractor tracks internal source-module signatures for review; API Documenter generates their analysis pages. These reports do not make modules supported package exports.\n\nThe CLI output below describes the extracted local implementation. Its promotion, hash pins, shell assessment stopgap and invocation hooks do not implement the [approval and seal contract](toolfab/approval-contract.md). In particular, run checks a hash pin rather than a per-tool seal. The promotion guard is best effort, not proof of human presence. Future assessment belongs to toolprep.\n\nA separate apply invocation rereads the staged file, so its bytes are not bound to those shown by dry-run.\n\n```text\n' + help.trimEnd() + '\n```\n';
  const expected = pages(temporary);
  if (process.argv.includes('--check')) {
    const actual = pages('docs/api');
    if (JSON.stringify([...actual].sort()) !== JSON.stringify([...expected].sort()) || readFileSync('docs/cli.md', 'utf8') !== cli) throw new Error('Documentation drift: run pnpm build:docs and review the result');
  } else {
    rmSync('docs/api', { recursive: true, force: true });
    mkdirSync('docs/api', { recursive: true });
    for (const [name, contents] of expected) { mkdirSync(join('docs/api', name, '..'), { recursive: true }); writeFileSync(join('docs/api', name), contents); }
    writeFileSync('docs/cli.md', cli);
  }
} finally { rmSync(temporary, { recursive: true, force: true }); }
