/**
 * Stamp host manifests and the content identity after selecting a plugin version.
 *
 * With `--advance` the version first moves to the next patch release when the plugin tree no
 * longer matches the digest recorded for its current version; an unchanged tree keeps its version.
 * Versioning a package rebuilds the CLI bundle shipped inside the plugin, so the release
 * flow uses this to give that content a newer identity.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { manifests, nextPatchVersion, pluginDigest, readIdentity, replaceManifestVersion } from './plugin-version.ts';

const args = process.argv.slice(2);
if (args.some(arg => arg !== '--advance') || args.length > 1) {
  console.error('Usage: build-plugin-version.ts [--advance]');
  process.exit(1);
}
const root = process.cwd();
const current = await readIdentity(root);
const changed = args.includes('--advance') && current.digest !== await pluginDigest(root);
const identity = { version: changed ? nextPatchVersion(current.version) : current.version };
for (const manifest of manifests) {
  const path = join(root, 'plugins/toolfab', manifest);
  const text = await readFile(path, 'utf8');
  await writeFile(path, replaceManifestVersion(text, identity.version, path));
}
await writeFile(join(root, 'plugins/toolfab/version.json'), `${JSON.stringify({version: identity.version, digest: '<plugin-digest>'}, null, 2)}\n`);
const digest = await pluginDigest(root);
await writeFile(join(root, 'plugins/toolfab/version.json'), `${JSON.stringify({version: identity.version, digest}, null, 2)}\n`);
console.log(`Stamped plugin ${identity.version}: ${digest}`);
