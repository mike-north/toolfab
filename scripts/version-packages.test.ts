/** Versioning must leave pnpm's workspace lock metadata usable by the next frozen CI install. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { test } from 'node:test';

/** The repository's actual version script is the subject; fixture setup does not reimplement it. */
const manifest: unknown = JSON.parse(readFileSync('package.json', 'utf8'));
assert.ok(typeof manifest === 'object' && manifest !== null && 'scripts' in manifest);
const scripts: unknown = manifest.scripts;
assert.ok(typeof scripts === 'object' && scripts !== null && 'version-packages' in scripts);
const versionScript: unknown = scripts['version-packages'];
assert.equal(typeof versionScript, 'string');

/** The fixture stubs `build` and `version:plugin` (the plugin tree is covered by the release-gate tests). No external packages are needed: real pnpm links two local fixture packages and records their exact dependency. */
function command(root: string, args: string[]): SpawnSyncReturns<string> {
  return spawnSync('pnpm', args, {cwd: root, encoding: 'utf8', env: {...process.env, CI: 'true', PATH: `${resolve('node_modules/.bin')}${delimiter}${process.env['PATH'] ?? ''}`}});
}

await test('real version-packages leaves exact workspace dependency metadata valid for frozen install', () => {
  mkdirSync('.tmp', {recursive: true});
  const root=mkdtempSync(resolve('.tmp/version-packages-'));
  try {
    mkdirSync(join(root, '.changeset'));
    for (const name of ['producer', 'consumer']) mkdirSync(join(root, 'packages', name), {recursive: true});
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
    writeFileSync(join(root, 'package.json'), JSON.stringify({name: 'version-fixture', version: '0.0.0', private: true, packageManager: 'pnpm@11.28.10', scripts: {'version-packages': versionScript, build: 'node -e 0', 'build:docs': 'node -e 0', 'version:plugin': 'node -e 0 --', 'check:release': `node ${JSON.stringify(resolve('scripts/check-release.ts'))} changesets && node ${JSON.stringify(resolve('scripts/check-release.ts'))} versions`}}));
    writeFileSync(join(root, 'packages/producer/package.json'), JSON.stringify({name: 'producer', version: '0.1.0'}));
    writeFileSync(join(root, 'packages/consumer/package.json'), JSON.stringify({name: 'consumer', version: '0.1.0', dependencies: {producer: 'workspace:0.1.0'}}));
    // The GitHub changelog generator needs a token and network; only the changelog writer differs from the real config.
    const config: unknown = JSON.parse(readFileSync('.changeset/config.json', 'utf8'));
    assert.ok(typeof config === 'object' && config !== null);
    writeFileSync(join(root, '.changeset/config.json'), JSON.stringify({...config, changelog: '@changesets/cli/changelog'}));
    writeFileSync(join(root, '.changeset/bump.md'), '---\n"producer": patch\n---\nUpdate the producer behavior.\n');
    const initial=command(root, ['install', '--lockfile-only', '--no-frozen-lockfile', '--ignore-scripts', '--offline']);
    assert.equal(initial.status, 0, initial.stdout + initial.stderr);
    const versioned=command(root, ['version-packages']);
    assert.equal(versioned.status, 0, versioned.stdout + versioned.stderr);
    const producer: unknown=JSON.parse(readFileSync(join(root, 'packages/producer/package.json'), 'utf8'));
    const consumer: unknown=JSON.parse(readFileSync(join(root, 'packages/consumer/package.json'), 'utf8'));
    assert.ok(typeof producer === 'object' && producer !== null && 'version' in producer);
    assert.equal(producer.version, '0.1.1');
    assert.ok(typeof consumer === 'object' && consumer !== null && 'dependencies' in consumer);
    const dependencies: unknown=consumer.dependencies;
    assert.ok(typeof dependencies === 'object' && dependencies !== null && 'producer' in dependencies);
    assert.equal(dependencies.producer, 'workspace:0.1.1');
    const frozen=command(root, ['install', '--frozen-lockfile', '--ignore-scripts', '--offline']);
    assert.equal(frozen.status, 0, frozen.stdout + frozen.stderr);
  } finally { rmSync(root, {recursive: true, force: true}); }
});
