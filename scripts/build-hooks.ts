/** Installed hooks are bundled from checked TypeScript; hosts keep their existing executable paths. */
import { build } from 'esbuild';
import { chmodSync } from 'node:fs';

/** Each executable remains independent so marketplace installs need no dependencies. */
const hooks = ['toolfab-check', 'toolfab-write-check', 'toolfab-history', 'toolfab-inventory', 'toolfab-session'];
for (const hook of hooks) {
  const outfile = `plugins/toolfab/scripts/${hook}.mjs`;
  await build({ entryPoints: [`plugins/toolfab/src/${hook}.ts`], outfile, bundle: true, platform: 'node', format: 'esm', target: 'node22', banner: { js: '#!/usr/bin/env node' }, legalComments: 'none' });
  chmodSync(outfile, 0o755);
}

// Host event contribution is applied after bundling so installed commands always have a source.
await import('./build-session-hooks.ts');
