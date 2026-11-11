/**
 * Publishing contracts are exercised offline; no test authenticates or publishes.
 *
 * @see https://github.com/changesets/action/tree/ae32849d5ba541f9ae29e40e22a623bc13562f51 (v2.1.2 sub-actions)
 * @see https://docs.npmjs.com/trusted-publishers/
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { test } from 'node:test';
import { readChangesets } from '@changesets/read';
import { parse } from 'yaml';

/** Parsed YAML and JSON are untrusted until checked. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown): Record<string, unknown> {
  assert.ok(isRecord(value));
  return value;
}

const SHA = 'ae32849d5ba541f9ae29e40e22a623bc13562f51';
const source = readFileSync('.github/workflows/release.yml', 'utf8');
const workflow = record(parse(source));
const jobs = record(workflow['jobs']);
const guard = "github.repository == 'mike-north/toolfab'";

function steps(job: Record<string, unknown>): Record<string, unknown>[] {
  assert.ok(Array.isArray(job['steps']));
  return job['steps'].map((step: unknown) => record(step));
}

/** The one step using `changesets/action/<name>`; each job uses exactly one. */
function actionStep(job: Record<string, unknown>, name: string): Record<string, unknown> {
  const matches = steps(job).filter(step => typeof step['uses'] === 'string' && step['uses'].startsWith(`changesets/action/${name}@`));
  assert.equal(matches.length, 1, `${name} appears once`);
  return record(matches[0]);
}

await test('release runs only for pushes to main, with no authority by default and no stored npm credential', () => {
  assert.deepEqual(record(workflow['on']), { push: { branches: ['main'] } });
  assert.deepEqual(workflow['permissions'], {});
  assert.deepEqual(record(workflow['concurrency']), { group: 'npm-release', 'cancel-in-progress': false });
  assert.doesNotMatch(source, /NPM_TOKEN|NODE_AUTH_TOKEN|npm_config_/i);
  assert.doesNotMatch(source, /changesets\/action@/, 'sub-actions only');
  assert.doesNotMatch(source, /workflow_dispatch/);
});

await test('three jobs split authority: OIDC and the npm environment exist only on publish', () => {
  assert.deepEqual(Object.keys(jobs), ['select-mode', 'version', 'publish']);
  const selectMode = record(jobs['select-mode']);
  assert.equal(selectMode['if'], guard);
  assert.deepEqual(selectMode['permissions'], { contents: 'read' });
  assert.equal(selectMode['environment'], undefined);
  assert.deepEqual(selectMode['outputs'], { mode: '${{ steps.select-mode.outputs.mode }}' });

  const version = record(jobs['version']);
  assert.equal(version['needs'], 'select-mode');
  assert.equal(version['if'], `${guard} && needs.select-mode.outputs.mode == 'version'`);
  // The version commit and pull request need contents and pull-requests; never OIDC.
  assert.deepEqual(version['permissions'], { contents: 'write', 'pull-requests': 'write' });
  assert.equal(version['environment'], undefined);

  const publish = record(jobs['publish']);
  assert.equal(publish['needs'], 'select-mode');
  assert.equal(publish['if'], `${guard} && needs.select-mode.outputs.mode == 'publish'`);
  // npm trusts this environment name; it stays on the publishing job only.
  assert.equal(publish['environment'], 'npm');
  // Tags and GitHub Releases need contents: write; trusted publishing needs the OIDC token.
  assert.deepEqual(publish['permissions'], { contents: 'write', 'id-token': 'write' });
});

await test('the Changesets sub-actions share one full-SHA pin (v2.1.2) and are configured explicitly', () => {
  const select = actionStep(record(jobs['select-mode']), 'select-mode');
  const version = actionStep(record(jobs['version']), 'version');
  const publish = actionStep(record(jobs['publish']), 'publish');
  assert.equal(select['uses'], `changesets/action/select-mode@${SHA}`);
  assert.equal(select['id'], 'select-mode');
  assert.equal(version['uses'], `changesets/action/version@${SHA}`);
  assert.equal(publish['uses'], `changesets/action/publish@${SHA}`);
  assert.equal(source.split(`@${SHA} # v2.1.2`).length - 1, 3, 'each use carries the version comment');
  assert.deepEqual(record(version['with']), {
    'github-token': '${{ secrets.GITHUB_TOKEN }}',
    script: 'pnpm version-packages',
    'commit-message': 'Version Packages',
    'pr-title': 'Version Packages',
    'push-with-git-cli': true,
  });
  assert.deepEqual(record(publish['with']), {
    'github-token': '${{ secrets.GITHUB_TOKEN }}',
    script: 'pnpm release',
    'create-github-releases': true,
    'push-git-tags': true,
  });
});

await test('version commits include the executable plugin CLI, so the version step pushes with the git CLI', () => {
  // The version script rebuilds the CLI bundle shipped in the plugin, so every version commit rewrites it.
  const rewritten = 'plugins/toolfab/scripts/toolfab.mjs';
  const listing = spawnSync('git', ['ls-files', '-s', rewritten], { encoding: 'utf8' });
  assert.equal(listing.status, 0);
  // The changesets/action GitHub API commit path rejects executable files ("Unexpected executable file").
  assert.match(listing.stdout, /^100755 /, `${rewritten} is tracked as executable`);
  assert.equal(record(actionStep(record(jobs['version']), 'version')['with'])['push-with-git-cli'], true);
  // Tags carry no file modes, so the publish step may keep creating them through the API.
  assert.equal(record(actionStep(record(jobs['publish']), 'publish')['with'])['push-with-git-cli'], undefined);
});

await test('every job installs frozen, runs the 0.x gates before its action, and keeps complete history for the plugin gate', () => {
  for (const [name, value] of Object.entries(jobs)) {
    const job = record(value);
    const list = steps(job);
    const commands = list.map(step => step['run']);
    const install = commands.indexOf('pnpm install --frozen-lockfile');
    const gates = commands.indexOf('pnpm check:release');
    const action = list.findIndex(step => typeof step['uses'] === 'string' && step['uses'].startsWith('changesets/action/'));
    assert.ok(install >= 0, `${name}: install is frozen`);
    assert.ok(gates > install, `${name}: gates run visibly`);
    assert.ok(action > gates, `${name}: the action runs after the gates`);
    const checkout = list.find(step => typeof step['uses'] === 'string' && step['uses'].startsWith('actions/checkout@'));
    assert.ok(checkout);
    // Credentials reach the action through its token input, not through .git.
    assert.equal(record(checkout['with'])['persist-credentials'], false, `${name}: checkout drops credentials`);
    // The plugin gate resolves the main baseline from history, and Changesets reads commit history.
    assert.equal(record(checkout['with'])['fetch-depth'], 0, `${name}: complete history`);
    assert.ok(list.some(step => record(step['with'] ?? {})['node-version-file'] === '.nvmrc'), `${name}: Node comes from .nvmrc`);
  }
});

await test('release scripts: versioning rebuilds and advances the plugin between the 0.x gates; release gates then publishes through changeset publish', () => {
  const manifest = record(JSON.parse(readFileSync('package.json', 'utf8')));
  const scripts = record(manifest['scripts']);
  assert.equal(scripts['version-packages'], 'pnpm check:release && changeset version && pnpm install --lockfile-only --no-frozen-lockfile --ignore-scripts && pnpm build && pnpm build:docs && pnpm version:plugin --advance && pnpm check:release');
  assert.equal(scripts['release'], 'pnpm build && pnpm check && pnpm test && pnpm check:release && git diff --exit-code && changeset publish');
  for (const retired of ['version:packages', 'release:plan', 'release:publish']) assert.equal(scripts[retired], undefined, `${retired} is retired`);
  const devDependencies = record(manifest['devDependencies']);
  assert.equal(devDependencies['@changesets/cli'], '3.0.3');
  assert.equal(devDependencies['@changesets/changelog-github'], '0.7.0');
});

await test('changeset configuration publishes the scoped package publicly with GitHub-linked changelogs', () => {
  const config = record(JSON.parse(readFileSync('.changeset/config.json', 'utf8')));
  // @mike-north/toolfab is scoped, and npm publishes scoped packages privately unless told otherwise.
  assert.equal(config['access'], 'public');
  assert.deepEqual(config['changelog'], ['@changesets/changelog-github', { repo: 'mike-north/toolfab' }]);
  const cli = record(JSON.parse(readFileSync('packages/toolfab/package.json', 'utf8')));
  assert.deepEqual(cli['publishConfig'], { access: 'public' });
});

/**
 * A disposable workspace with the real Changesets CLI and a fake registry. `pnpm info` answers
 * from FIXTURE_VERSIONS; any other pnpm or npm call fails or is recorded, so nothing can publish.
 */
async function fixture(run: (root: string, env: NodeJS.ProcessEnv) => Promise<void>): Promise<void> {
  mkdirSync('.tmp', { recursive: true });
  const root = mkdtempSync(resolve('.tmp/publishing-'));
  const bin = join(root, 'bin');
  try {
    mkdirSync(bin);
    mkdirSync(join(root, '.changeset'));
    mkdirSync(join(root, 'packages/toolfab'), { recursive: true });
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.0.0', private: true, packageManager: 'pnpm@11.28.10' }));
    writeFileSync(join(root, 'packages/toolfab/package.json'), JSON.stringify({ name: '@mike-north/toolfab', version: '0.1.0', publishConfig: { access: 'public' } }));
    writeFileSync(join(root, '.changeset/config.json'), readFileSync('.changeset/config.json'));
    writeFileSync(join(bin, 'pnpm'), `#!${process.execPath}\nif (process.argv[2] === '--version') console.log('11.28.10'); else if (process.argv[2] === 'info') console.log(JSON.stringify({versions: JSON.parse(process.env.FIXTURE_VERSIONS), 'dist-tags': {latest: '0.1.0'}})); else { require('node:fs').appendFileSync(process.env.FIXTURE_CALLS, JSON.stringify(['pnpm', ...process.argv.slice(2)])+'\\n'); process.exit(99); }\n`);
    writeFileSync(join(bin, 'npm'), `#!${process.execPath}\nrequire('node:fs').appendFileSync(process.env.FIXTURE_CALLS, JSON.stringify(['npm', ...process.argv.slice(2)])+'\\n');\n`);
    chmodSync(join(bin, 'pnpm'), 0o755);
    chmodSync(join(bin, 'npm'), 0o755);
    await run(root, { ...process.env, PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}`, FIXTURE_CALLS: join(root, 'calls.jsonl') });
  } finally { rmSync(root, { recursive: true, force: true }); }
}

const changesetBin = new URL(import.meta.resolve('@changesets/cli/bin.js')).pathname;

/**
 * The decision of changesets/action select-mode v2.1.2 (dist/select-mode.js), driven with the
 * same Changesets reader and CLI: pending changesets that release something mean `version`; with
 * none pending, a non-empty registry-aware publish plan means `publish`; otherwise `none`.
 */
async function selectMode(root: string, env: NodeJS.ProcessEnv, registryVersions: string[]): Promise<'version' | 'publish' | 'none'> {
  const changesets = await readChangesets(root);
  if (changesets.length > 0) return changesets.some(changeset => changeset.releases.length > 0) ? 'version' : 'none';
  const plan = join(root, 'plan.json');
  const planning = spawnSync(process.execPath, [changesetBin, 'publish-plan', '--output', plan], { cwd: root, encoding: 'utf8', env: { ...env, FIXTURE_VERSIONS: JSON.stringify(registryVersions) } });
  assert.equal(planning.status, 0, planning.stdout + planning.stderr);
  const entries = record(JSON.parse(readFileSync(plan, 'utf8')))['plan'];
  assert.ok(Array.isArray(entries));
  return entries.length === 0 ? 'none' : 'publish';
}

await test('mode selection: a pending changeset versions, an unpublished version publishes, a published one with nothing pending does nothing', async () => {
  await fixture(async (root, env) => {
    // Nothing pending and 0.1.0 already on npm: no pull request, no publication.
    assert.equal(await selectMode(root, env, ['0.1.0']), 'none');
    // Nothing pending and 0.1.0 not on npm (the first publication): publish.
    assert.equal(await selectMode(root, env, []), 'publish');
    // A pending changeset takes precedence over an unpublished version: open the version pull request.
    writeFileSync(join(root, '.changeset/pending.md'), '---\n"@mike-north/toolfab": patch\n---\nChange the CLI.\n');
    assert.equal(await selectMode(root, env, []), 'version');
    assert.equal(await selectMode(root, env, ['0.1.0']), 'version');
    // An empty changeset releases nothing, so no mode is selected.
    writeFileSync(join(root, '.changeset/pending.md'), '---\n---\n');
    assert.equal(await selectMode(root, env, ['0.1.0']), 'none');
  });
});

await test('planning against the registry never invokes a publish client', async () => {
  await fixture(async (root, env) => {
    await selectMode(root, env, []);
    let calls = '';
    try { calls = readFileSync(join(root, 'calls.jsonl'), 'utf8'); } catch { /* no client was invoked at all */ }
    assert.doesNotMatch(calls, /publish/);
  });
});
