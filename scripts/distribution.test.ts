/** Distribution contracts protect installed hooks and the owner-only publication boundary. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { build } from 'esbuild';

await test('every maintained hook has a TypeScript source and a reproducible installed executable', async () => {
  for (const name of ['toolfab-check', 'toolfab-write-check', 'toolfab-history']) {
    const output = await build({ entryPoints: [`plugins/toolfab/src/${name}.ts`], bundle: true, platform: 'node', format: 'esm', target: 'node24', write: false, banner: { js: '#!/usr/bin/env node' }, legalComments: 'none' });
    assert.equal(output.outputFiles[0]?.text, readFileSync(`plugins/toolfab/scripts/${name}.mjs`, 'utf8'));
  }
});

await test('CLI documentation covers every public command and option', () => {
  const docs = readFileSync('docs/cli.md', 'utf8');
  const result = spawnSync(process.execPath, ['plugins/toolfab/scripts/toolfab.mjs', '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  for (const command of ['approve', 'verify', 'lint', 'list', 'analyze', 'revoke']) assert.match(docs, new RegExp(`\\b${command}\\b`));
  for (const option of result.stdout.match(/--[a-z][a-z-]*/g) ?? []) assert.ok(docs.includes(option), option);
});

await test('validation covers feature pushes while release is main-only with environment OIDC', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(ci, /push:/);
  assert.doesNotMatch(ci, /branches:\s*\[main\]/);
  for (const command of ['install --frozen-lockfile', 'pnpm build', 'pnpm check', 'pnpm test']) assert.ok(ci.includes(command), command);
  const release = readFileSync('.github/workflows/release.yml', 'utf8');
  assert.doesNotMatch(release, /\n  push:/);
  assert.match(release, /id-token: write/);
  assert.match(release, /environment: npm/);
  assert.match(release, /refs\/heads\/main/);
  assert.doesNotMatch(release, new RegExp('NPM' + '_TOKEN'));
  assert.match(release, /pnpm check/);
  assert.match(release, /pnpm test/);
  const setup = readFileSync('scripts/setup-trusted-publishing.sh', 'utf8');
  assert.match(setup, /@mike-north\/toolfab/);
  assert.match(setup, /REPO="toolfab"/);
  assert.doesNotMatch(setup, /gh.*api -X|GH api -X/);
});

await test('publication requires owner dispatch on main and skips already-published versions through Changesets', () => {
  const release = readFileSync('.github/workflows/release.yml', 'utf8');
  assert.match(release, /workflow_dispatch:/);
  assert.doesNotMatch(release, /\n  push:/);
  assert.match(release, /github.ref == 'refs\/heads\/main'/);
  assert.match(release, /pnpm exec changeset publish-plan/);
  assert.match(release, /node scripts\/publish.ts/);
  assert.doesNotMatch(release, /run: npm publish/);
});

await test('native publisher refuses local execution before reading a plan or starting npm', () => {
  const result = spawnSync(process.execPath, ['scripts/publish.ts', 'does-not-exist.json'], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', GITHUB_EVENT_NAME: '', GITHUB_REF: '' } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /owner-dispatched main workflow/);
  assert.doesNotMatch(result.stderr, /ENOENT/);
});

await test('generated API pages use canonical LF text', () => {
  for (const path of ['docs/api/index.md', 'docs/api/toolfab.md']) {
    const contents = readFileSync(path, 'utf8');
    assert.ok(!contents.includes('\r'), path);
    assert.ok(contents.endsWith('\n') && !contents.endsWith('\n\n'), path);
  }
});

await test('private-repository release documentation separates OIDC authentication from unsupported attestations', () => {
  const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
  const readme = readFileSync('README.md', 'utf8');
  assert.doesNotMatch(workflow, /supplies provenance|generates? (?:provenance|attestations)/i);
  assert.doesNotMatch(readme, /OIDC and provenance/);
  assert.match(readme, /https:\/\/docs\.npmjs\.com\/trusted-publishers\//);
  assert.match(readme, /private.*repositor/i);
});

await test('the ecosystem map has a unique file-copy boundary independent of founding facts', () => {
  const instructions = readFileSync('AGENTS.md', 'utf8');
  const begin = '<!-- BEGIN ECOSYSTEM RESPONSIBILITIES -->\n';
  const end = '<!-- END ECOSYSTEM RESPONSIBILITIES -->';
  assert.equal(instructions.split(begin).length, 2);
  assert.equal(instructions.split(end).length, 2);
  const body = instructions.split(begin)[1]?.split(end)[0];
  assert.ok(body?.startsWith('## Responsibilities across the ecosystem\n'));
  assert.ok(instructions.indexOf(end) < instructions.indexOf('## Founding toolfab facts'));
});
