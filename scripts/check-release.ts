/**
 * Package contracts stay in the 0.x series until they are declared stable. These fail-closed
 * checks reserve the 1.x boundary and deliberately expose no bypass mechanism.
 * They do not publish, tag, or change tracked release metadata.
 */
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { assembleReleasePlan } from "@changesets/assemble-release-plan";
import { readConfig } from "@changesets/config";
import { readPreState } from "@changesets/pre";
import { readChangesets } from "@changesets/read";
import { getPackages } from "@manypkg/get-packages";
import { createJiti } from "jiti";
import { manifests, pluginDigest, readIdentity } from "./plugin-version.ts";

/** A shared diagnostic makes policy failures actionable in CI and local runs. */
const policy =
  "This project stays in the 0.x series until the package contracts are declared stable. There is no override flag.";

/** Generated dependencies, caches, and isolated test fixtures are not sources. */
const excluded = new Set([
  ".git",
  "node_modules",
  ".pnpm-store",
  ".cache",
  ".tmp",
]);

/** Enumerate maintained release inputs independently of workspace globs.
 * Only the root scratch directory is provenance/evidence; a workspace package
 * named scratch remains governed by the same version policy as every other package. */
async function* files(directory: string, evidenceRoot?: string): AsyncGenerator<string> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (excluded.has(entry.name) || (entry.name === "scratch" && directory === evidenceRoot)) {
      continue;
    }
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      yield* files(path, evidenceRoot);
    } else if (entry.isFile()) {
      yield path;
    } else if (entry.isSymbolicLink()) {
      // Release inputs must be inspectable here rather than resolve outside the tree.
      throw new Error(`Cannot validate symbolic link: ${path}`);
    }
  }
}

/** G1 accepts ordinary Changesets mapping frontmatter; ambiguous YAML fails closed. */
async function checkChangesets(root: string): Promise<void> {
  const directory = join(root, ".changeset");
  for await (const path of files(directory)) {
    if (!path.endsWith(".md") || relative(directory, path) === "README.md") {
      continue;
    }
    const text = (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
    const frontmatter = /^---\n([\s\S]*?)^---\s*$/m.exec(text);
    if (frontmatter?.index !== 0 || frontmatter[1] === undefined) {
      throw new Error(`Invalid changeset frontmatter: ${path}`);
    }
    for (const line of frontmatter[1].split("\n")) {
      if (/^\s*(?:#.*)?$/.test(line)) {
        continue;
      }
      const declaration =
        /^\s*(?:"[^"\n]+"|'[^'\n]+'|[^\s:'"#][^:\n]*):\s*(?:"(major|minor|patch)"|'(major|minor|patch)'|(major|minor|patch))\s*(?:#.*)?$/.exec(
          line,
        );
      if (!declaration) {
        throw new Error(
          `Unrecognized changeset declaration in ${path}: ${line}`,
        );
      }
      if (declaration.slice(1).includes("major")) {
        throw new Error(`Major changeset is forbidden: ${path}: ${line}`);
      }
    }
  }
}

/** JSON release metadata is validated at runtime rather than trusted via a cast. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reserve all nonzero major versions, including prereleases targeting 1.x. */
function assertZeroVersion(version: unknown, source: string): void {
  if (
    typeof version !== "string" ||
    !/^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*))*)?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/.test(
      version,
    )
  ) {
    throw new Error(
      `${source} must have a valid 0.x version; found ${String(version)}`,
    );
  }
}

/**
 * G2 reserves the version boundary for every package, including the private root.
 * Privacy controls publication eligibility; it never exempts a package from the
 * project's stability policy. The Changesets plan independently guards next versions.
 */
async function checkVersions(root: string): Promise<void> {
  for await (const path of files(root, root)) {
    if (!path.endsWith("/package.json")) {
      continue;
    }
    const manifest: unknown = JSON.parse(await readFile(path, "utf8"));
    if (!isRecord(manifest)) {
      throw new Error(`Invalid package manifest: ${path}`);
    }
    assertZeroVersion(manifest['version'], path);
  }

  // Use the same supported planner and inputs as Changesets version/status.
  // Status also enforces changed-package eligibility against Git history, which
  // is unrelated to the version boundary and rejects consumed-changeset states.
  // An empty next plan is valid; config, dependency, and prerelease errors are not.
  const packages = await getPackages(root);
  const result = await readConfig(packages.rootDir, packages);
  if (result.errors !== undefined) {
    throw new Error(`Invalid Changesets config: ${result.errors.join("; ")}`);
  }
  for (const warning of result.warnings) {
    console.warn(warning);
  }
  const [changesets, preState] = await Promise.all([
    readChangesets(packages.rootDir),
    readPreState(packages.rootDir),
  ]);
  const plan = assembleReleasePlan(
    changesets,
    packages,
    result.config,
    preState,
  );
  for (const release of plan.releases) {
    assertZeroVersion(
      release.newVersion,
      `Projected version for ${release.name}`,
    );
  }
}

/** Stable plugin releases advance numerically, independently of npm prereleases. */
function newerPluginVersion(next: string, previous: string): boolean {
  const parts = (value: string): readonly bigint[] => {
    if (!/^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) {
      throw new Error(`Plugin version must be stable 0.x.y: ${value}`);
    }
    return value.split('.').map(part => BigInt(part));
  };
  const a = parts(next);
  const b = parts(previous);
  return (a[1] ?? 0n) > (b[1] ?? 0n) || (a[1] === b[1] && (a[2] ?? 0n) > (b[2] ?? 0n));
}

/** Git is required: a missing baseline or incomplete history must never waive the gate. */
function git(root: string, ...args: string[]): string {
  try {
    return execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
  } catch {
    throw new Error(`Plugin release gate needs complete Git history and main baseline: git ${args.join(' ')}`);
  }
}

/** Validate the resolved config, host manifests, current content and past version identities. */
async function checkPlugin(root: string): Promise<void> {
  if (git(root, 'rev-parse', '--is-shallow-repository') !== 'false') {
    throw new Error('Plugin release gate needs complete Git history; fetch the main baseline and unshallow the checkout');
  }
  const identity = await readIdentity(root);
  const actual = await pluginDigest(root);
  if (identity.digest !== actual) {
    throw new Error('Plugin content digest differs from its version record; advance the plugin version and stamp it');
  }
  const jiti = createJiti(import.meta.url, {moduleCache: false});
  const loaded: unknown = await jiti.import(join(root, 'plugins/toolfab/aipm.config.ts'));
  if (!isRecord(loaded) || !isRecord(loaded['default']) || loaded['default']['version'] !== identity.version) {
    throw new Error('Plugin resolved config version disagrees with the version source');
  }
  for (const manifest of manifests) {
    const path = join(root, 'plugins/toolfab', manifest);
    const value: unknown = JSON.parse(await readFile(path, 'utf8'));
    if (!isRecord(value) || value['version'] !== identity.version) {
      throw new Error(`Plugin manifest version disagrees with the version source: ${manifest}`);
    }
  }
  const record = 'plugins/toolfab/version.json';
  const resolveRef = (ref: string): string | undefined => {
    try {
      return git(root, 'rev-parse', '--verify', ref);
    } catch {
      return undefined;
    }
  };
  const local = resolveRef('refs/heads/main');
  const remote = resolveRef('refs/remotes/origin/main');
  let baseline = remote ?? local;
  if (local !== undefined && remote !== undefined && local !== remote) {
    try {
      git(root, 'merge-base', '--is-ancestor', local, remote);
      baseline = remote;
    } catch {
      try {
        git(root, 'merge-base', '--is-ancestor', remote, local);
        baseline = local;
      } catch {
        throw new Error('Plugin main baselines diverge; synchronize the accepted baseline');
      }
    }
  }
  if (baseline === undefined) {
    throw new Error('Plugin release gate needs a fetched main baseline');
  }
  git(root, 'merge-base', '--is-ancestor', baseline, 'HEAD');
  // Only accepted mainline snapshots reserve identities. Unreleased feature
  // commits may revise a candidate without consuming another plugin version.
  const history = git(root, 'log', '--first-parent', '--format=%H', baseline, '--', record);
  for (const commit of history ? history.split('\n') : []) {
    const previous: unknown = JSON.parse(git(root, 'show', `${commit}:${record}`));
    if (!isRecord(previous) || typeof previous['version'] !== 'string' || typeof previous['digest'] !== 'string') {
      throw new Error(`Invalid historical plugin version record at ${commit}`);
    }
    if (previous['version'] === identity.version && previous['digest'] !== identity.digest) {
      throw new Error(`Plugin version ${identity.version} already identifies different content at ${commit}`);
    }
    if (previous['version'] !== identity.version && !newerPluginVersion(identity.version, previous['version'])) {
      throw new Error(`Plugin version ${identity.version} precedes accepted version ${previous['version']} at ${commit}`);
    }
  }
  // The first governed record can itself be main's tip. Preserve the legacy
  // host boundary from its first-parent predecessor, while letting a later
  // corrected version repair an already-accepted initial record.
  const firstRecord = history ? history.split('\n').at(-1) : undefined;
  if (firstRecord !== undefined) {
    const [, parent] = git(root, 'rev-list', '--first-parent', '--parents', '-n', '1', firstRecord).split(' ');
    const legacyPath = 'plugins/toolfab/.plugin/plugin.json';
    let hasLegacy = parent !== undefined;
    if (parent !== undefined) {
      try {
        git(root, 'cat-file', '-e', `${parent}:${legacyPath}`);
      } catch {
        hasLegacy = false;
      }
    }
    if (hasLegacy && parent !== undefined) {
      const legacy: unknown = JSON.parse(git(root, 'show', `${parent}:${legacyPath}`));
      if (!isRecord(legacy) || typeof legacy['version'] !== 'string') {
        throw new Error('Invalid legacy plugin baseline version');
      }
      if (!newerPluginVersion(identity.version, legacy['version'])) {
        throw new Error(`Plugin content change requires a version newer than ${legacy['version']}`);
      }
    }
  }
  let hasRecord = true;
  try {
    git(root, 'cat-file', '-e', `${baseline}:${record}`);
  } catch {
    hasRecord = false;
  }
  const baselinePath = hasRecord ? record : 'plugins/toolfab/.plugin/plugin.json';
  const previous: unknown = JSON.parse(git(root, 'show', `${baseline}:${baselinePath}`));
  if (hasRecord && (!isRecord(previous) || typeof previous['digest'] !== 'string')) {
    throw new Error('Invalid plugin baseline digest');
  }
  if (!isRecord(previous) || typeof previous['version'] !== 'string') {
    throw new Error('Invalid plugin baseline version');
  }
  if (identity.version !== previous['version'] && !newerPluginVersion(identity.version, previous['version'])) {
    throw new Error(`Plugin version cannot go backward from ${previous['version']}`);
  }
  if (previous['digest'] !== identity.digest && !newerPluginVersion(identity.version, previous['version'])) {
    throw new Error(`Plugin content change requires a version newer than ${previous['version']}`);
  }
}

try {
  const mode = process.argv[2];
  if (process.argv.length !== 3) {
    throw new Error("Expected exactly one gate name: changesets, versions, or plugin");
  }
  if (mode === "changesets") {
    await checkChangesets(process.cwd());
  } else if (mode === "versions") {
    await checkVersions(process.cwd());
  } else if (mode === "plugin") {
    await checkPlugin(process.cwd());
  } else {
    throw new Error("Unknown gate; expected changesets, versions, or plugin");
  }
  console.log(`Release gate passed: ${mode}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error(policy);
  process.exitCode = 1;
}
