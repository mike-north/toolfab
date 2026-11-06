/** Offline publication tests use the real Changesets CLI with fake registry transport and native npm. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { test } from 'node:test';

/** A disposable workspace supplies all registry answers locally; no installed credentials are used. */
function fixture(run: (root: string, bin: string) => void): void {
  mkdirSync('.tmp', {recursive: true});
  const root = mkdtempSync(resolve('.tmp/publishing-'));
  const bin = join(root, 'bin');
  try {
    mkdirSync(bin);
    mkdirSync(join(root, '.changeset'));
    mkdirSync(join(root, 'packages/toolfab'), {recursive: true});
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
    writeFileSync(join(root, 'package.json'), JSON.stringify({name: 'fixture', version: '0.0.0', private: true, packageManager: 'pnpm@11.28.10'}));
    writeFileSync(join(root, 'packages/toolfab/package.json'), JSON.stringify({name: '@mike-north/toolfab', version: '0.1.0', publishConfig: {access: 'public'}}));
    writeFileSync(join(root, '.changeset/config.json'), readFileSync('.changeset/config.json'));
    // These fake transports cannot forward to a real package manager.
    writeFileSync(join(bin, 'pnpm'), `#!${process.execPath}\nif (process.argv[2] === '--version') console.log('11.28.10'); else if (process.argv[2] === 'info') console.log(JSON.stringify({versions: JSON.parse(process.env.FIXTURE_VERSIONS), 'dist-tags': {latest: '0.1.0'}})); else process.exit(99);\n`);
    writeFileSync(join(bin, 'npm'), `#!${process.execPath}\nrequire('node:fs').appendFileSync(process.env.FIXTURE_CALLS, JSON.stringify(process.argv.slice(2))+'\\n');\n`);
    chmodSync(join(bin, 'pnpm'), 0o755);
    chmodSync(join(bin, 'npm'), 0o755);
    run(root, bin);
  } finally { rmSync(root, {recursive: true, force: true}); }
}

await test('real Changesets publication planning excludes already-published versions and native npm receives only new releases', () => {
  fixture((root, bin) => {
    const plan = join(root, 'plan.json');
    const calls = join(root, 'calls.jsonl');
    const env = {...process.env, PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}`, FIXTURE_CALLS: calls, GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://oidc.invalid'};
    for (const published of [true, false]) {
      const planning = spawnSync(process.execPath, [new URL(import.meta.resolve('@changesets/cli/bin.js')).pathname, 'publish-plan', '--output', plan], {cwd: root, encoding: 'utf8', env: {...env, FIXTURE_VERSIONS: JSON.stringify(published ? ['0.1.0'] : ['0.0.1'])}});
      assert.equal(planning.status, 0, planning.stdout + planning.stderr);
      const result = spawnSync(process.execPath, [resolve('scripts/publish.ts'), plan], {cwd: root, encoding: 'utf8', env});
      assert.equal(result.status, 0, result.stdout + result.stderr);
      if (published) assert.match(result.stdout, /already published; nothing to do/);
    }
    assert.equal(readFileSync(calls, 'utf8'), JSON.stringify(['publish', '--access', 'public', '--provenance', '--tag', 'latest']) + '\n');
  });
});

await test('publication refuses non-main or non-dispatch execution even with an OIDC URL', () => {
  for (const overrides of [{GITHUB_REF: 'refs/heads/feature'}, {GITHUB_EVENT_NAME: 'push'}]) {
    const result=spawnSync(process.execPath, [resolve('scripts/publish.ts'), 'absent.json'], {encoding: 'utf8', env: {...process.env, GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://oidc.invalid', ...overrides}});
    assert.equal(result.status, 1);
    assert.match(result.stderr, /owner-dispatched main workflow/);
  }
});
