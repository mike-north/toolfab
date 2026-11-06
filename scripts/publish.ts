/** Owner-dispatched publication consumes Changesets' registry-aware plan and delegates OIDC to native npm. */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isRecord, isArray } from '../packages/toolfab/src/lib/validation.ts';

try {
  if (process.env['GITHUB_ACTIONS'] !== 'true' || process.env['GITHUB_EVENT_NAME'] !== 'workflow_dispatch' || process.env['GITHUB_REF'] !== 'refs/heads/main' || !process.env['ACTIONS_ID_TOKEN_REQUEST_URL']) {
    throw new Error('Publication requires the owner-dispatched main workflow and its OIDC environment');
  }
  const path = process.argv[2];
  if (!path || process.argv.length !== 3) throw new Error('Expected the Changesets publish plan path');
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!isRecord(value) || value['version'] !== 1 || !isArray(value['plan'])) throw new Error('Invalid Changesets publish plan');
  const manifest: unknown = JSON.parse(readFileSync('packages/toolfab/package.json', 'utf8'));
  if (!isRecord(manifest) || typeof manifest['version'] !== 'string') throw new Error('Invalid package manifest');
  /** This repository has exactly one publishable CLI; unexpected plan entries must fail closed. */
  const releases: { version: string; tag: string }[] = [];
  for (const chunk of value['plan']) {
    if (!isArray(chunk)) throw new Error('Invalid publish plan chunk');
    for (const release of chunk) {
      if (!isRecord(release) || release['kind'] !== 'publish' || release['name'] !== '@mike-north/toolfab' || release['version'] !== manifest['version'] || typeof release['version'] !== 'string' || !release['version'].startsWith("0.") || release['access'] !== 'public' || typeof release['tag'] !== 'string' || !/^[a-zA-Z][\w.-]*$/.test(release['tag'])) throw new Error('Unexpected publication target');
      releases.push({ version: release['version'], tag: release['tag'] });
    }
  }
  if (releases.length > 1) throw new Error('Duplicate publication target');
  if (releases.length === 0) console.log('All package versions are already published; nothing to do');
  for (const release of releases) {
    const result = spawnSync('npm', ['publish', '--access', 'public', '--provenance', '--tag', release.tag], { cwd: 'packages/toolfab', stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error('npm publication failed');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
