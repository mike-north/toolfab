/**
 * Pack-and-install contract for the published package: the tarball npm would publish must keep
 * its `toolfab` command, publish cleanly, and the installed command must run.
 *
 * Needs a prior `pnpm build` (CI builds first) and registry access to install the runtime
 * dependency (attest-it) from the public npm registry.
 *
 * @see https://docs.npmjs.com/cli/v11/configuring-npm/package-json#bin
 * @see https://docs.npmjs.com/cli/v11/commands/npm-pack
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const packageDirectory = resolve('packages/toolfab');
const source: unknown = JSON.parse(readFileSync(join(packageDirectory, 'package.json'), 'utf8'));
assert.ok(typeof source === 'object' && source !== null && 'version' in source && typeof source.version === 'string');
const version = source.version;

/** Run a command and fail with its combined output when it exits non-zero. */
function run(command: string, args: readonly string[], cwd: string): { stdout: string; stderr: string } {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${command} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
  return { stdout: result.stdout, stderr: result.stderr };
}

assert.ok(existsSync(join(packageDirectory, 'dist/toolfab.mjs')), 'run `pnpm build` before this test');

await test('npm publish accepts the package manifest without correcting it', () => {
  // --dry-run never contacts the registry for writes; --ignore-scripts keeps the built dist as is.
  const { stderr } = run('npm', ['publish', '--dry-run', '--ignore-scripts', '--access', 'public'], packageDirectory);
  assert.doesNotMatch(stderr, /auto-corrected|was invalid and removed/, stderr);
});

await test('the packed tarball installs a working toolfab command', () => {
  const root = mkdtempSync(join(tmpdir(), 'toolfab-pack-install-'));
  try {
    const packed = run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', root], packageDirectory);
    const entries: unknown = JSON.parse(packed.stdout);
    assert.ok(Array.isArray(entries) && entries.length === 1);
    const first: unknown = entries[0];
    assert.ok(typeof first === 'object' && first !== null && 'filename' in first && typeof first.filename === 'string');
    const tarball = join(root, first.filename);

    const manifest: unknown = JSON.parse(run('tar', ['-xzOf', tarball, 'package/package.json'], root).stdout);
    assert.ok(typeof manifest === 'object' && manifest !== null && 'bin' in manifest && typeof manifest.bin === 'object' && manifest.bin !== null);
    assert.ok('toolfab' in manifest.bin, 'packed package.json must declare bin.toolfab');

    const project = join(root, 'project');
    mkdirSync(project);
    run('npm', ['init', '-y'], project);
    run('npm', ['install', '--no-audit', '--no-fund', tarball], project);
    const binary = join(project, 'node_modules/.bin/toolfab');
    assert.ok(existsSync(binary), 'npm install must link node_modules/.bin/toolfab');
    assert.equal(run(binary, ['--version'], project).stdout.trim(), version);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
