/** Tooling contracts are exercised with invalid programs rather than config snapshots. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Extractor, ExtractorConfig } from "@microsoft/api-extractor";
import { ESLint } from "eslint";
import type { Linter } from "eslint";
import { apiCheckedPackages } from "./api-packages.ts";

/** Tool-owned JSON and ESLint's untyped config result need runtime shape checks. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Assert the semantic policy without trusting ESLint's untyped config return. */
function assertStrictConfig(config: unknown): void {
  assert.ok(isRecord(config) && isRecord(config['rules']));
  const explicitAny: unknown =
    config['rules']["@typescript-eslint/no-explicit-any"];
  assert.ok(Array.isArray(explicitAny));
  assert.equal(explicitAny[0], 2);
  assert.ok(isRecord(config['languageOptions']));
  assert.ok(isRecord(config['languageOptions']['parserOptions']));
  assert.equal(config['languageOptions']['parserOptions']['projectService'], true);
}

/** Use a configured source path so the real project service supplies type information. */
async function diagnostics(source: string): Promise<Linter.LintMessage[]> {
  const eslint = new ESLint();
  const [result] = await eslint.lintText(source, {
    filePath: "scripts/check-release.ts",
  });
  assert.ok(result, "ESLint must return a result for the supplied source");
  return result.messages;
}

await test("explicit any and unsafe use of untyped JSON fail lint", async () => {
  const messages = await diagnostics(
    'const value: any = JSON.parse("{}");\nconsole.log(value.field);\n',
  );
  for (const rule of [
    "no-explicit-any",
    "no-unsafe-assignment",
    "no-unsafe-member-access",
  ]) {
    assert.ok(
      messages.some(
        (message) => message.ruleId === `@typescript-eslint/${rule}`,
      ),
      rule,
    );
  }
});

await test("unsafe calls, arguments, returns, and narrowing assertions fail lint", async () => {
  const messages = await diagnostics(`
const value: unknown = JSON.parse("{}");
console.log(value as { name: string });
const parsed = JSON.parse("{}");
parsed();
function read() { return JSON.parse("{}"); }
function consume(input: string) { console.log(input); }
consume(parsed);
console.log(read());
`);
  for (const rule of [
    "no-unsafe-call",
    "no-unsafe-argument",
    "no-unsafe-return",
    "no-unsafe-type-assertion",
  ]) {
    assert.ok(
      messages.some(
        (message) => message.ruleId === `@typescript-eslint/${rule}`,
      ),
      rule,
    );
  }
});

await test("future workspace TypeScript extensions receive strict rules", async () => {
  const eslint = new ESLint();
  for (const extension of ["ts", "tsx", "mts", "cts"]) {
    const config: unknown = await eslint.calculateConfigForFile(
      `packages/example/src/index.${extension}`,
    );
    assertStrictConfig(config);
  }
});

await test("disable directives need their own descriptions and must be used", async () => {
  const messages = await diagnostics(
    "// eslint-disable-next-line @typescript-eslint/no-explicit-any\nconst value: any = 1;\nconsole.log(value);\n",
  );
  assert.ok(
    messages.some(
      (message) =>
        message.ruleId ===
        "@eslint-community/eslint-comments/require-description",
    ),
  );
  const unused = await diagnostics(
    "// eslint-disable-next-line @typescript-eslint/no-explicit-any -- A deliberate unused suppression.\nconst value: unknown = 1;\nconsole.log(value);\n",
  );
  assert.ok(
    unused.some(
      (message) =>
        message.severity === 2 &&
        (message.ruleId ===
          "@eslint-community/eslint-comments/no-unused-disable" ||
          message.message.includes("Unused eslint-disable directive")),
    ),
  );
});

await test("unknown narrowed before use passes without suppression", async () => {
  assert.deepEqual(
    await diagnostics(
      'const value: unknown = JSON.parse("1");\nif (typeof value === "number") { console.log(value + 1); }\n',
    ),
    [],
  );
});

/** Temporary workspaces exercise the same compiler and CLIs that CI invokes. */
async function fixture(run: (root: string) => Promise<void>): Promise<void> {
  await mkdir(".tmp", { recursive: true });
  const root = await mkdtemp(resolve(".tmp/tooling-"));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

await test("implicit any fails type checking", async () => {
  await fixture(async (root) => {
    await writeFile(
      join(root, "tsconfig.json"),
      JSON.stringify({
        extends: resolve("tsconfig.json"),
        include: ["index.ts"],
      }),
    );
    await writeFile(
      join(root, "index.ts"),
      "export function identity(value) { return value; }\n",
    );
    const result = spawnSync(
      resolve("node_modules/.bin/tsc"),
      ["--project", root, "--noEmit"],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 2, result.stdout + result.stderr);
    assert.match(result.stdout, /implicitly has an 'any' type/);
  });
});

await test("syncpack catches workspace version drift without changing range style", async () => {
  await fixture(async (root) => {
    await mkdir(join(root, "packages/example"), { recursive: true });
    await copyFile(".syncpackrc.json", join(root, ".syncpackrc.json"));
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        private: true,
        devDependencies: { typescript: "~6.0.3" },
      }),
    );
    const manifest = join(root, "packages/example/package.json");
    const lint = () =>
      spawnSync(resolve("node_modules/.bin/syncpack"), ["lint"], {
        cwd: root,
        encoding: "utf8",
      });
    await writeFile(
      manifest,
      JSON.stringify({ dependencies: { typescript: "~6.0.2" } }),
    );
    assert.equal(lint().status, 1);
    await writeFile(
      manifest,
      JSON.stringify({ dependencies: { typescript: "~6.0.3" } }),
    );
    const result = lint();
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
});

await test("the extractor base detects API drift and produces documenter input", async () => {
  await fixture(async (root) => {
    await mkdir(join(root, "dist"));
    await mkdir(join(root, "api-report"));
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "example", version: "0.1.0" }),
    );
    await writeFile(
      join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { strict: true, noImplicitAny: true },
        include: ["dist/*.d.ts"],
      }),
    );
    const configPath = join(root, "api-extractor.json");
    await writeFile(
      configPath,
      JSON.stringify({ extends: resolve("api-extractor-base.json") }),
    );
    const declaration = join(root, "dist/index.d.ts");
    await writeFile(
      declaration,
      "/** The public greeting. @public */\nexport declare function greet(): string;\n",
    );
    const config = ExtractorConfig.loadFileAndPrepare(configPath);
    const invoke = (localBuild: boolean) =>
      Extractor.invoke(config, {
        localBuild,
        messageCallback: (message) => {
          message.handled = true;
        },
      });
    assert.equal(
      invoke(false).succeeded,
      false,
      "a missing committed report must fail",
    );
    assert.equal(invoke(true).succeeded, true);
    assert.equal(invoke(false).succeeded, true);
    const result = spawnSync(
      fileURLToPath(
        new URL(
          "./bin/api-documenter",
          import.meta.resolve("@microsoft/api-documenter/package.json"),
        ),
      ),
      ["markdown", "-i", join(root, "temp"), "-o", join(root, "docs/api")],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(
      await readFile(join(root, "docs/api/example.greet.md"), "utf8"),
      /greet/,
    );
    await writeFile(
      declaration,
      "/** The public greeting. @public */\nexport declare function greet(name: string): string;\n",
    );
    assert.equal(
      invoke(false).succeeded,
      false,
      "a changed signature must fail without updating the report",
    );
  });
});

await test("ESLint loads the strict TypeScript configuration directly", async () => {
  const eslint = new ESLint({
    overrideConfigFile: resolve("eslint.config.ts"),
  });
  const config: unknown = await eslint.calculateConfigForFile(
    "scripts/check-release.ts",
  );
  assertStrictConfig(config);
});

await test("the tooling test entrypoint is TypeScript and runs through the package script", async () => {
  const source = await readFile("scripts/tooling.test.ts", "utf8");
  assert.match(
    source,
    /ESLint loads the strict TypeScript configuration directly/,
  );
  const manifest: unknown = JSON.parse(await readFile("package.json", "utf8"));
  assert.ok(isRecord(manifest) && isRecord(manifest['scripts']));
  assert.equal(
    manifest['scripts']["test:tooling"],
    "node --test scripts/tooling.test.ts",
  );
  for (const legacy of ["eslint.config.js", "scripts/tooling.test.mjs"]) {
    await assert.rejects(readFile(legacy), { code: "ENOENT" });
  }
});

await test("pnpm check rejects an implicit any in its maintained test helper", async (context) => {
  await fixture(async (root) => {
    const tracked = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8" });
    assert.equal(tracked.status, 0, tracked.stderr);
    // Copy maintained inputs, including pending test edits, without sharing mutable files.
    for (const path of new Set(tracked.stdout.split("\0").filter(Boolean))) {
      if (!existsSync(path)) continue;
      const target = join(root, path);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(path, target);
    }
    await cp("node_modules", join(root, "node_modules"), { recursive: true });
    // Workspace links are relative to each package, so relocate their link trees too.
    await cp('packages/toolfab/node_modules', join(root, 'packages/toolfab/node_modules'), {recursive: true});
    // The release check needs an independent mainline matching the copied tree.
    for (const args of [
      ['init', '-b', 'main'],
      ['add', '.'],
      ['-c', 'user.name=Mike North', '-c', 'user.email=michael.l.north@gmail.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-m', 'Fixture baseline'],
    ]) {
      const result = spawnSync('git', args, {cwd: root, encoding: 'utf8'});
      assert.equal(result.status, 0, result.stdout + result.stderr);
    }
    const path = join(root, "scripts/tooling.test.ts");
    const source = await readFile(path, "utf8");
    const typed =
      "async function fixture(run: (root: string) => Promise<void>): Promise<void>";
    assert.ok(source.includes(typed));
    await writeFile(
      path,
      source.replace(typed, "async function fixture(run): Promise<void>"),
    );
    const invoke = () =>
      spawnSync("pnpm", ["check"], { cwd: root, encoding: "utf8" });
    const invalid = invoke();
    assert.ifError(invalid.error);
    assert.notEqual(invalid.status, 0);
    assert.match(
      invalid.stdout + invalid.stderr,
      /scripts\/tooling\.test\.ts\(\d+,\d+\): error TS7006: Parameter 'run' implicitly has an 'any' type/,
    );
    context.diagnostic(
      (invalid.stdout + invalid.stderr)
        .split("\n")
        .filter((line) => line.includes("TS7006"))
        .join("\n"),
    );
    await writeFile(path, source);
    const valid = invoke();
    assert.ifError(valid.error);
    assert.equal(valid.status, 0, valid.stdout + valid.stderr);
    await writeFile(join(root, 'docs/cli.md'), 'Stale CLI documentation\n');
    const staleDocs = spawnSync('pnpm', ['check:docs'], {cwd: root, encoding: 'utf8'});
    assert.equal(staleDocs.status, 1, staleDocs.stdout + staleDocs.stderr);
    assert.match(staleDocs.stdout + staleDocs.stderr, /Documentation drift/);
  });
});

await test('a used suppression with a semantic explanation passes lint', async () => {
  assert.deepEqual(await diagnostics(`
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Model an external callback's unrestricted input; the implementation only observes its runtime type.
function accepts(value: any): boolean { return typeof value === 'string'; }
console.log(accepts('example'));
`), []);
});

await test('internal source analysis records real modules without a package import facade', async () => {
  await fixture(async (root) => {
    for (const path of ['packages/toolfab/src', 'packages/toolfab/tsconfig.api.json', 'packages/toolfab/api-extractor.json', 'packages/toolfab/package.json', 'packages/toolfab/api-report', 'api-extractor-base.json', 'scripts/check-api.ts', 'scripts/api-packages.ts', 'package.json']) {
      await mkdir(dirname(join(root, path)), {recursive: true});
      await cp(path, join(root, path), {recursive: true});
    }
    await cp('node_modules', join(root, 'node_modules'), {recursive: true});
    await cp('packages/toolfab/node_modules', join(root, 'packages/toolfab/node_modules'), {recursive: true});
    const invoke = (local = false) => spawnSync(process.execPath, ['scripts/check-api.ts', ...(local ? ['--local'] : [])], {cwd: root, encoding: 'utf8'});
    const initial = invoke();
    assert.equal(initial.status, 0, initial.stdout + initial.stderr);
    const reportPath = join(root, 'packages/toolfab/api-report/toolfab.api.md');
    const report = await readFile(reportPath, 'utf8');
    const missingSymbols = ['_runApprove', '_runList', '_lintGate', '_unifiedLineDiff', '_readRegistry', '_required', '_defaultWatchlistPath', '_extractTeamPublicKey', '_normalizeCommand', '_normalizePath', '_normalizeStagedProjectPath', '_normalizeUserPath', '_normalizeUserScopedPath', '_normalizeUserStagedPath', '_redactSecrets', '_settingsPathFor', '_userSettingsPath'].filter(symbol => !report.includes(symbol));
    assert.deepEqual(missingSymbols, [], 'all original internal helper signatures must be reviewable');
    for (const symbol of ['_LintFinding', '_SealCheckOk', '_SealCheckFail', '_AttestItSeal']) assert.match(report, new RegExp(`interface ${symbol} \x7b`), symbol);
    const manifest: unknown = JSON.parse(await readFile(join(root, 'packages/toolfab/package.json'), 'utf8'));
    assert.ok(isRecord(manifest));
    assert.deepEqual(manifest['exports'], {});
    assert.equal(manifest['main'], undefined);
    assert.equal(manifest['types'], undefined);
    const sourcePath = join(root, 'packages/toolfab/src/commands/lint.ts');
    const source = await readFile(sourcePath, 'utf8');
    assert.ok(source.includes('export interface _LintOptions {'));
    await writeFile(sourcePath, source.replace('export interface _LintOptions {', 'export interface _LintOptions {\n  analysisOnly?: boolean;'));
    const changed = invoke();
    assert.notEqual(changed.status, 0, 'an internal signature change must fail the real report check');
    assert.match(changed.stdout + changed.stderr, /API report|api-report|signature/i);
    assert.equal(await readFile(reportPath, 'utf8'), report, 'checking must not rewrite the reviewed report');
    const accepted = invoke(true);
    assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
    assert.match(await readFile(reportPath, 'utf8'), /analysisOnly/);
    const documenter = spawnSync(process.execPath, [fileURLToPath(new URL('./bin/api-documenter', import.meta.resolve('@microsoft/api-documenter/package.json'))), 'markdown', '-i', 'packages/toolfab/temp', '-o', 'generated-docs'], {cwd: root, encoding: 'utf8'});
    assert.equal(documenter.status, 0, documenter.stdout + documenter.stderr);
    assert.match(await readFile(join(root, 'generated-docs/toolfab._runlist.md'), 'utf8'), /_runList/);
  });
});


await test('API Extractor treats every release-tag, underscore and forgotten-export finding as an error', async () => {
  const base: unknown = JSON.parse(await readFile('api-extractor-base.json', 'utf8'));
  assert.ok(isRecord(base));
  const messages = base['messages'];
  assert.ok(isRecord(messages));
  const extractor = messages['extractorMessageReporting'];
  assert.ok(isRecord(extractor));
  for (const id of ['default', 'ae-missing-release-tag', 'ae-internal-missing-underscore', 'ae-incompatible-release-tags', 'ae-forgotten-export', 'ae-different-release-tags', 'ae-internal-mixed-release-tag', 'ae-extra-release-tag', 'ae-unresolved-link', 'ae-wrong-input-file-type']) {
    const entry: unknown = extractor[id];
    assert.ok(isRecord(entry), id);
    assert.equal(entry['logLevel'], 'error', id);
    assert.equal(entry['addToApiReportFile'], false, id);
  }
  for (const section of ['compilerMessageReporting', 'tsdocMessageReporting']) {
    const reporting: unknown = messages[section];
    assert.ok(isRecord(reporting) && isRecord(reporting['default']), section);
    assert.equal(reporting['default']['logLevel'], 'error', section);
  }
  for (const key of ['apiReport', 'docModel']) {
    const section: unknown = base[key];
    assert.ok(isRecord(section), key);
    assert.equal(section['includeForgottenExports'], false, `${key} must not paper over forgotten exports`);
  }
  for (const name of apiCheckedPackages) {
    const config: unknown = JSON.parse(await readFile(`packages/${name}/api-extractor.json`, 'utf8'));
    assert.ok(isRecord(config));
    assert.equal(config['messages'], undefined, `${name} must not relax the shared message levels`);
    assert.equal(config['apiReport'], undefined, `${name} must not override the shared report settings`);
    assert.equal(config['docModel'], undefined, `${name} must not override the shared doc model settings`);
  }
});

await test('package sources get every API Extractor lint rule as an error', async () => {
  const eslint = new ESLint();
  const config: unknown = await eslint.calculateConfigForFile('packages/toolfab/src/commands/lint.ts');
  assert.ok(isRecord(config) && isRecord(config['rules']));
  const rules = config['rules'];
  for (const rule of ['missing-release-tag', 'forgotten-export', 'incompatible-release-tags', 'extra-release-tag', 'public-on-private-member', 'public-on-non-exported', 'override-keyword', 'valid-enum-type']) {
    const setting = rules[`@api-extractor-tools/${rule}`];
    assert.ok(Array.isArray(setting), rule);
    assert.equal(setting[0], 2, `${rule} must be an error`);
  }
});

await test('reviewed internal analysis pages have no trailing whitespace', async () => {
  for (const name of await readdir('docs/api')) {
    const page = await readFile(join('docs/api', name), 'utf8');
    assert.doesNotMatch(page, /[ \t]+$/m, name);
  }
});

/** Read a tool-owned JSON manifest's string-valued record without trusting its shape. */
async function manifestSection(path: string, key: string): Promise<Record<string, unknown>> {
  const manifest: unknown = JSON.parse(await readFile(path, 'utf8'));
  assert.ok(isRecord(manifest), path);
  const section = manifest[key];
  assert.ok(isRecord(section), `${path} must define ${key}`);
  return section;
}

await test('engines.node requires Node 22.18 or later with no upper bound, and .nvmrc satisfies the floor', async () => {
  for (const path of ['package.json', 'packages/toolfab/package.json']) {
    const engines = await manifestSection(path, 'engines');
    assert.equal(engines['node'], '>=22.18', `${path}: an upper bound would reject newer Node releases`);
  }
  const nvmrc = /^v?(\d+)(?:\.(\d+))?(?:\.\d+)?$/.exec((await readFile('.nvmrc', 'utf8')).trim());
  assert.ok(nvmrc?.[1], '.nvmrc must name a Node version');
  const [major, minor] = [Number(nvmrc[1]), nvmrc[2] === undefined ? undefined : Number(nvmrc[2])];
  // A bare major resolves to its latest release, which satisfies the floor for 22 and later.
  assert.ok(major > 22 || (major === 22 && (minor === undefined || minor >= 18)), '.nvmrc must satisfy the engines floor');
});

await test('pnpm check runs the API report and documentation drift checks, and CI runs pnpm check', async () => {
  const scripts = await manifestSection('package.json', 'scripts');
  const check = scripts['check'];
  assert.equal(typeof check, 'string');
  assert.ok(String(check).includes("'/^check:(types|lint-ts|release|knip|syncpack|api)$/'"), 'check must select exactly the type, lint, release, knip, syncpack and api groups');
  assert.equal(scripts['check:api'], 'pnpm check:api-report && pnpm check:docs');
  assert.equal(scripts['check:api-report'], 'node scripts/check-api.ts');
  assert.equal(scripts['check:docs'], 'node scripts/build-docs.ts --check');
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  assert.match(workflow, /^ {2}validate:/m);
  assert.match(workflow, /^ {6}- run: pnpm check$/m);
});

await test('a drifted docs/api page fails the documentation check', async () => {
  await fixture(async (root) => {
    for (const path of ['packages/toolfab', 'plugins/toolfab', 'docs', 'scripts/build-docs.ts', 'scripts/check-api.ts', 'scripts/api-packages.ts', 'api-extractor-base.json', 'package.json']) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await cp(path, join(root, path), { recursive: true });
    }
    await cp('node_modules', join(root, 'node_modules'), { recursive: true });
    const invoke = () => spawnSync(process.execPath, ['scripts/build-docs.ts', '--check'], { cwd: root, encoding: 'utf8' });
    const clean = invoke();
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    const page = join(root, 'docs/api/index.md');
    await writeFile(page, (await readFile(page, 'utf8')) + '\nStale API documentation\n');
    const drifted = invoke();
    assert.notEqual(drifted.status, 0, 'a hand-edited API page must fail the check');
    assert.match(drifted.stdout + drifted.stderr, /Documentation drift/);
  });
});

/**
 * Workspace packages that the API check deliberately does not cover, each with its reason.
 * Empty today: a new package is unchecked until it joins apiCheckedPackages or is exempted here.
 */
const apiCheckExemptions: Readonly<Record<string, string>> = {};

/** Directories under packages/ that are neither in the list scripts/check-api.ts iterates nor exempt. */
async function packagesWithoutApiCheck(root: string): Promise<string[]> {
  const module: unknown = await import(pathToFileURL(join(root, 'scripts/api-packages.ts')).href);
  assert.ok(isRecord(module) && Array.isArray(module['apiCheckedPackages']), 'scripts/api-packages.ts must export apiCheckedPackages');
  const checked = new Set<unknown>(module['apiCheckedPackages']);
  const entries = await readdir(join(root, 'packages'), { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && existsSync(join(root, 'packages', entry.name, 'package.json')))
    .map((entry) => entry.name)
    .filter((name) => !(name in apiCheckExemptions) && !checked.has(name));
}

await test('every workspace package is covered by the API check or explicitly exempt', async () => {
  assert.deepEqual(await packagesWithoutApiCheck('.'), [], 'add the package to apiCheckedPackages or list it in apiCheckExemptions with a reason');
  const checker = await readFile('scripts/check-api.ts', 'utf8');
  assert.match(checker, /for \(const name of apiCheckedPackages\)/, 'check-api.ts must iterate the list the guard reads');
});

await test('a workspace package missing from the API check is reported, even if a comment mentions it', async () => {
  await fixture(async (root) => {
    await mkdir(join(root, 'scripts'));
    await mkdir(join(root, 'packages/toolfab'), { recursive: true });
    await mkdir(join(root, 'packages/added'), { recursive: true });
    await writeFile(join(root, 'scripts/api-packages.ts'), "// packages/added/api-extractor.json is mentioned here only\nexport const apiCheckedPackages: readonly string[] = ['toolfab'];\n");
    await writeFile(join(root, 'packages/toolfab/package.json'), '{}');
    await writeFile(join(root, 'packages/added/package.json'), JSON.stringify({ name: 'added', version: '0.0.0' }));
    assert.deepEqual(await packagesWithoutApiCheck(root), ['added']);
  });
});
