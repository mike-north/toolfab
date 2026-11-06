/** The CLI entry has no library exports; its empty API report guards against accidental API growth. */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor';

/** Declaration generation inspects the actual entrypoint, never a fabricated library facade. */
const declarations = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'packages/toolfab/tsconfig.api.json'], { stdio: 'inherit' });
if (declarations.status !== 0) process.exit(1);
mkdirSync('packages/toolfab/api-report', { recursive: true });
/** Extractor diagnostics determine success; a missing or changed committed report fails validation. */
const result = Extractor.invoke(ExtractorConfig.loadFileAndPrepare('packages/toolfab/api-extractor.json'), { localBuild: process.argv.includes('--local') });
if (!result.succeeded) process.exitCode = 1;
