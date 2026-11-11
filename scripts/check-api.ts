/** Track internal source signatures for review without creating a runtime facade or package import entrypoint. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { apiCheckedPackages } from './api-packages.ts';
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor';

for (const name of apiCheckedPackages) {
  /** Emit the real maintained modules; the analysis entry exists only among disposable declarations. */
  const declarations = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', `packages/${name}/tsconfig.api.json`], { stdio: 'inherit' });
  if (declarations.status !== 0) process.exit(1);
  /** Every command/lib module participates, including new files; knip models these same analysis consumers as source entrypoints. */
  const modules = ['commands', 'lib'].flatMap(directory => readdirSync(`packages/${name}/src/${directory}`).filter(file => file.endsWith('.ts')).sort().map(file => `export * from './types/${directory}/${file.replace(/\.ts$/, '.js')}';`));
  writeFileSync(`packages/${name}/temp/analysis.d.ts`, '/** Internal source analysis only; no supported package imports. @packageDocumentation */\n' + modules.join('\n') + '\n');
  mkdirSync(`packages/${name}/api-report`, { recursive: true });
  /** Internal analysis retains real module names and includes internal doc-model items; naming advice cannot rename implementation symbols. */
  /** Extractor diagnostics determine success; a missing or changed committed report fails validation. */
  const result = Extractor.invoke(ExtractorConfig.loadFileAndPrepare(`packages/${name}/api-extractor.json`), { localBuild: process.argv.includes('--local') });
  if (!result.succeeded) process.exitCode = 1;
}
