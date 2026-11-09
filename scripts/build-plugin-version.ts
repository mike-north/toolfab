/** Stamp host manifests and the content identity after selecting a plugin version. */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { manifests, pluginDigest, readIdentity, replaceManifestVersion } from './plugin-version.ts';

const root = process.cwd();
const identity = await readIdentity(root);
for (const manifest of manifests) {
  const path = join(root, 'plugins/toolfab', manifest);
  const text = await readFile(path, 'utf8');
  await writeFile(path, replaceManifestVersion(text, identity.version, path));
}
await writeFile(join(root, 'plugins/toolfab/version.json'), `${JSON.stringify({version: identity.version, digest: '<plugin-digest>'}, null, 2)}\n`);
const digest = await pluginDigest(root);
await writeFile(join(root, 'plugins/toolfab/version.json'), `${JSON.stringify({version: identity.version, digest}, null, 2)}\n`);
console.log(`Stamped plugin ${identity.version}: ${digest}`);
