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
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const packageDirectory = resolve('packages/toolfab');
const source: unknown = JSON.parse(readFileSync(join(packageDirectory, 'package.json'), 'utf8'));
assert.ok(typeof source === 'object' && source !== null && 'version' in source && typeof source.version === 'string');
const version = source.version;

/** The strict SemVer 2.0.0 grammar (https://semver.org/#is-there-a-suggested-regular-expression-regex-to-check-a-semver-string). */
const canonicalSemver =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/** Run a command and fail with its combined output when it exits non-zero. */
function run(command: string, args: readonly string[], cwd: string): { stdout: string; stderr: string } {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${command} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
  return { stdout: result.stdout, stderr: result.stderr };
}

assert.ok(existsSync(join(packageDirectory, 'dist/toolfab.mjs')), 'run `pnpm build` before this test');

/**
 * Regression: `npm publish --dry-run` still reads the registry's version list and refuses a
 * version that is already published ("You cannot publish over the previously published
 * versions"), so checking the real package directory failed in CI after every release. The
 * manifest-correction step (`pkgJson.fix`, which prints "auto-corrected") runs before that
 * registry check, on the directory's manifest alone. So this check publishes a copy of the
 * package whose version is a prerelease that is never published; its outcome no longer depends
 * on which versions exist on npm. The prerelease needs an explicit non-default `--tag`.
 */
await test('npm publish accepts the package manifest without correcting it, whether or not the current version is published', () => {
  // The copy overrides `version`, which would hide npm cleaning a malformed real one (e.g. "v0.1.1").
  assert.match(version, canonicalSemver, `packages/toolfab/package.json version "${version}" is not canonical SemVer; npm would rewrite it when publishing`);
  const root = mkdtempSync(join(tmpdir(), 'toolfab-publish-check-'));
  try {
    const copy = join(root, 'package');
    mkdirSync(copy);
    for (const entry of ['dist', 'README.md']) {
      cpSync(join(packageDirectory, entry), join(copy, entry), { recursive: true });
    }
    writeFileSync(join(copy, 'package.json'), JSON.stringify({ ...source, version: '0.0.0-publish-check.0' }, null, 2));
    // --dry-run never writes to the registry; --ignore-scripts keeps the built dist as is.
    const { stderr } = run('npm', ['publish', '--dry-run', '--ignore-scripts', '--access', 'public', '--tag', 'publish-check'], copy);
    assert.doesNotMatch(stderr, /auto-corrected|was invalid and removed/, stderr);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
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
