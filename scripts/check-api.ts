/** Track internal source signatures for review without creating a runtime facade or package import entrypoint. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor';

/** Emit the real maintained modules; the analysis entry exists only among disposable declarations. */
const declarations = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'packages/toolfab/tsconfig.api.json'], { stdio: 'inherit' });
if (declarations.status !== 0) process.exit(1);
/** Every command/lib module participates, including new files; knip models these same analysis consumers as source entrypoints. */
const modules = ['commands', 'lib'].flatMap(directory => readdirSync(`packages/toolfab/src/${directory}`).filter(name => name.endsWith('.ts')).sort().map(name => `export * from './types/${directory}/${name.replace(/\.ts$/, '.js')}';`));
writeFileSync('packages/toolfab/temp/analysis.d.ts', '/** Internal source analysis only; no supported package imports. @packageDocumentation */\n' + modules.join('\n') + '\n');
mkdirSync('packages/toolfab/api-report', { recursive: true });
/** Internal analysis retains real module names and includes internal doc-model items; naming advice cannot rename implementation symbols. */
/** Extractor diagnostics determine success; a missing or changed committed report fails validation. */
const result = Extractor.invoke(ExtractorConfig.loadFileAndPrepare('packages/toolfab/api-extractor.json'), { localBuild: process.argv.includes('--local') });
if (!result.succeeded) process.exitCode = 1;
