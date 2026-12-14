/** Distribution contracts protect installed hooks and the main-only, OIDC-only publication boundary. */
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { build } from 'esbuild';

await test('every maintained hook has a TypeScript source and a reproducible installed executable', async () => {
  for (const name of ['toolfab-check', 'toolfab-write-check', 'toolfab-history']) {
    const output = await build({ entryPoints: [`plugins/toolfab/src/${name}.ts`], bundle: true, platform: 'node', format: 'esm', target: 'node22', write: false, banner: { js: '#!/usr/bin/env node' }, legalComments: 'none' });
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

await test('approval guidance explains that apply rereads the staged file', () => {
  const help = spawnSync(process.execPath, ['plugins/toolfab/scripts/toolfab.mjs', 'approve', '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /gate, suite and signer pin/i);
  assert.match(help.stdout, /rereads the staged file/i);
  assert.match(help.stdout, /not bound to the (?:dry.run|preview)/i);
  for (const path of ['docs/cli.md', 'plugins/toolfab/skills/toolfab/SKILL.md', 'plugins/toolfab/commands/approve.md']) {
    const text = readFileSync(path, 'utf8');
    assert.doesNotMatch(text, /(?:what you review|what is reviewed|user reviews|review surface showing) (?:is |exactly )?exactly what (?:is placed|will be placed|would be placed)/i, path);
  }
});

await test('list help describes registered and unregistered inventory in both formats', () => {
  const help = spawnSync(process.execPath, ['plugins/toolfab/scripts/toolfab.mjs', 'list', '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /unregistered/i);
  assert.match(help.stdout, /--json/);
});

await test('validation covers feature pushes while release is main-only with environment OIDC', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(ci, /push:/);
  assert.doesNotMatch(ci, /branches:\s*\[main\]/);
  for (const command of ['install --frozen-lockfile', 'pnpm build', 'pnpm check', 'pnpm test']) assert.ok(ci.includes(command), command);
  const release = readFileSync('.github/workflows/release.yml', 'utf8');
  assert.match(release, /branches: \[main\]/);
  assert.match(release, /id-token: write/);
  assert.match(release, /environment: npm/);
  assert.doesNotMatch(release, new RegExp('NPM' + '_TOKEN'));
  assert.match(release, /pnpm release/);
  const setup = readFileSync('scripts/setup-trusted-publishing.sh', 'utf8');
  assert.match(setup, /PACKAGE="toolfab"/);
  assert.match(setup, /REPO="toolfab"/);
  // npm requires at least one permission flag, so the printed command must carry --allow-publish.
  const guide = spawnSync('bash', ['scripts/setup-trusted-publishing.sh'], { encoding: 'utf8' });
  assert.equal(guide.status, 0, guide.stderr);
  assert.ok(guide.stdout.includes('npm trust github toolfab --repo mike-north/toolfab --file release.yml --env npm --allow-publish'), guide.stdout);
  assert.doesNotMatch(setup, /gh.*api -X|GH api -X/);
  const manifest: unknown = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.ok(typeof manifest === 'object' && manifest !== null && 'scripts' in manifest && typeof manifest.scripts === 'object' && manifest.scripts !== null && 'release' in manifest.scripts);
  assert.match(String(manifest.scripts.release), /pnpm check && pnpm test/);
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
  const readme = readFileSync('CONTRIBUTING.md', 'utf8');
  assert.doesNotMatch(workflow, /supplies provenance|generates? (?:provenance|attestations)/i);
  assert.doesNotMatch(readme, /OIDC and provenance/);
  assert.match(readme, /https:\/\/docs\.npmjs\.com\/trusted-publishers\//);
  assert.match(readme, /private.*repositor/i);
});

await test('the ecosystem map has a unique file-copy boundary independent of founding facts', () => {
  const instructions = readFileSync('AGENTS.md', 'utf8');
  const begin = '<!-- ecosystem-map:begin -->\n';
  const end = '<!-- ecosystem-map:end -->';
  assert.equal(instructions.split(begin).length, 2);
  assert.equal(instructions.split(end).length, 2);
  const body = instructions.split(begin)[1]?.split(end)[0];
  assert.ok(body?.startsWith('# Ecosystem map\n'));
  assert.ok(instructions.indexOf(end) < instructions.indexOf('## Founding toolfab facts'));
});

await test('all boundary outcomes run in an actual shallow detached checkout while release gates pass', (context) => {
  mkdirSync('.tmp', {recursive: true});
  const temporary = mkdtempSync(resolve('.tmp/boundary-checkout-'));
  const checkout = join(temporary, 'checkout');
  /** Run real tools in the isolated checkout; no fetch can supply an ancestor missing from depth one. */
  const run = (command: string, args: string[]) => spawnSync(command, args, {cwd: checkout, encoding: 'utf8', env: {...process.env, CI: 'true'}});
  try {
    const clone = spawnSync('git', ['clone', '--depth=1', '--no-local', '--no-checkout', pathToFileURL(resolve('.')).href, checkout], {encoding: 'utf8'});
    assert.equal(clone.status, 0, clone.stdout + clone.stderr);
    const detached = run('git', ['checkout', '--detach', 'HEAD']);
    assert.equal(detached.status, 0, detached.stdout + detached.stderr);
    assert.equal(run('git', ['rev-parse', '--is-shallow-repository']).stdout.trim(), 'true');
    assert.equal(run('git', ['rev-list', '--count', 'HEAD']).stdout.trim(), '1');
    assert.equal(run('git', ['symbolic-ref', '-q', 'HEAD']).status, 1);
    assert.notEqual(run('git', ['rev-parse', '--verify', 'HEAD^']).status, 0);
    // Use the candidate's tests and installed executables together. The true
    // depth-one history remains in place for the release and boundary checks.
    for (const file of [
      'tests/registry-boundaries.test.ts',
      'plugins/toolfab/scripts/toolfab.mjs',
      'plugins/toolfab/scripts/toolfab-check.mjs',
      'plugins/toolfab/skills/toolfab/references/watchlist-defaults.json',
    ]) {
      copyFileSync(file, join(checkout, file));
    }
    symlinkSync(resolve('node_modules'), join(checkout, 'node_modules'), 'dir');
    symlinkSync(resolve('packages/toolfab/node_modules'), join(checkout, 'packages/toolfab/node_modules'), 'dir');
    for (const gate of ['changesets', 'versions']) {
      const result = run(process.execPath, ['scripts/check-release.ts', gate]);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.match(result.stdout, /Release gate passed/);
      context.diagnostic(result.stdout.trim());
    }
    // Completion evidence is machine-readable; inherited agent/color settings may change presentation only.
    const reportPath = join(temporary, 'boundary-results.json');
    const suite = run(process.execPath, [resolve('node_modules/vitest/vitest.mjs'), 'run', 'tests/registry-boundaries.test.ts', '--root', checkout, '--reporter=default', '--reporter=json', '--outputFile', reportPath]);
    assert.equal(suite.status, 0, suite.stdout + suite.stderr);
    const report: unknown = JSON.parse(readFileSync(reportPath, 'utf8'));
    assert.ok(typeof report === 'object' && report !== null && !Array.isArray(report), 'Expected a JSON reporter object');
    assert.ok('success' in report && 'numTotalTests' in report && 'numPassedTests' in report && 'numFailedTests' in report && 'numPendingTests' in report, 'JSON reporter must include completion status and all test counts');
    assert.equal(report.success, true);
    assert.equal(report.numTotalTests, 71);
    assert.equal(report.numPassedTests, 71);
    assert.equal(report.numFailedTests, 0);
    assert.equal(report.numPendingTests, 0);
    context.diagnostic('Boundary JSON counts: ' + JSON.stringify({success: report.success, total: report.numTotalTests, passed: report.numPassedTests, failed: report.numFailedTests, pending: report.numPendingTests}));
    context.diagnostic('Depth-one detached checkout: all 71 boundary outcomes passed with no parent object available');
  } finally { rmSync(temporary, {recursive: true, force: true}); }
});
