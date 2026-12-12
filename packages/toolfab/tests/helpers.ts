import { _required } from '../src/lib/validation.js';
/**
 * Shared fixtures for the toolfab CLI test suites: isolated temp project
 * roots and HOME dirs, registry writers mirroring
 * plugins/toolfab/scripts/test-approve.sh's fixtures, and a runner that
 * spawns the real committed CLI bundle (plugins/toolfab/scripts/toolfab.mjs)
 * exactly as a human or hook would. dist-sync.test.ts guarantees the bundle
 * matches src/ — so exercising the artifact IS exercising the
 * source.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { computeFingerprintSync, createSeal, generateEd25519KeyPair, writeSealsSync } from "attest-it";

/** All CLI fixtures resolve artifacts within the current worktree rather than an installed user plugin. @internal */
export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
/** The committed plugin executable is the production artifact most suites exercise. @internal */
export const CLI = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab.mjs");

/** A test process builds the optional-dependency npm artifact at most once. */
let distCliBuilt = false;

/** Build the npm artifact independently when optional-dependency setup tests need it.
 * Single-output mode preserves the committed plugin artifact so freshness tests
 * remain meaningful even when a suite runs without a prior workspace build. */
export function ensureDistCliBuilt(): void {
  if (distCliBuilt) return;
  execFileSync(
    process.execPath,
    [join(REPO_ROOT, "packages", "toolfab", "scripts", "build.ts"), "--out", DIST_CLI],
    { stdio: "pipe" },
  );
  distCliBuilt = true;
}

/** Deterministic timestamp used across fixtures (never `new Date()`). */
export const SINCE = "2024-01-15T10:30:00.000Z";

/** Every temporary project/home created by these helpers must be removed after the suite. */
const cleanupDirs: string[] = [];
/** Commands that do not set up user state share an empty, test-owned home. */
let emptyHome: string | undefined;

/** mktemp -d equivalent, tracked for cleanup. */
export function makeTmpDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanupDirs.push(dir);
  return dir;
}

/** Remove all tracked temp dirs, clearing the BSD immutable flag first so
 * uchg'd live files (a successful promotion sets it) don't survive rmSync. */
export function cleanupTmpDirs(): void {
  emptyHome = undefined;
  while (cleanupDirs.length > 0) {
    const dir = cleanupDirs.pop();
    if (!dir) continue;
    try {
      spawnSync("chflags", ["-R", "nouchg", dir], { stdio: "ignore" });
    } catch {
      // chflags absent (non-macOS) — nothing to clear
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A fresh project fixture with the staging + live directories in place. */
export function newProj(): string {
  const proj = makeTmpDir("toolfab-proj-");
  mkdirSync(join(proj, ".claude", "toolfab", "staging"), { recursive: true });
  mkdirSync(join(proj, "scripts", "agent-tools"), { recursive: true });
  return proj;
}

/** A fresh isolated HOME with the user-scope toolfab namespace in place. */
export function newHome(): string {
  const home = makeTmpDir("toolfab-home-");
  mkdirSync(join(home, ".claude"));
  mkdirSync(join(home, ".config", "toolfab", "staging"), { recursive: true });
  mkdirSync(join(home, ".config", "toolfab", "use-only-toolfab-to-run"), { recursive: true });
  return home;
}

/** Write pending project bytes without granting execution or modifying the live artifact. @internal */
export function writeStaged(proj: string, name: string, content: string): void {
  writeFileSync(join(proj, ".claude", "toolfab", "staging", name), content);
}

/** Write pending user-scope bytes into the isolated test home only. @internal */
export function writeUserStaged(home: string, name: string, content: string): void {
  writeFileSync(join(home, ".config", "toolfab", "staging", name), content);
}

/** Fixture metadata supplies the explicit lifecycle state and optional pending/live pins under test. @internal */
export interface RegistryToolInit {
  name: string;
  path: string;
  status: string;
  approvedName?: string;
  approvedSha256?: string;
  permissionRule?: string;
  staged?: { path: string; sha256?: string; note?: string; since?: string; replaces?: unknown } | undefined;
  covers?: string[];
  replaces?: unknown;
  purpose?: string;
  args?: string;
  scope?: string;
  interpreter?: string;
}

/** Persist only the fixture project registry; never modify a real user registry. @internal */
export function writeProjectRegistry(proj: string, tools: RegistryToolInit[]): void {
  writeFileSync(join(proj, ".claude", "toolfab", "registry.json"), registryJson(tools));
}

/** Persist only the fixture home registry, independent from the project scope. @internal */
export function writeUserRegistry(home: string, tools: RegistryToolInit[]): void {
  writeFileSync(join(home, ".config", "toolfab", "registry.json"), registryJson(tools));
}

/** An unapproved project tool with a staged executable and a replacement declaration. */
export function newDraftTool(name: string, note = "initial draft"): RegistryToolInit {
  return {
    name,
    path: `scripts/agent-tools/${name}`,
    status: "draft",
    replaces: [`printf ${name}`],
    staged: { path: `.claude/toolfab/staging/${name}`, sha256: "advisory-only-not-trusted", note, since: SINCE },
  };
}

/** A revision: approved + live with the given pin, plus a pending staged draft. */
export function revisionTool(name: string, liveSha: string): RegistryToolInit {
  return {
    name,
    path: `scripts/agent-tools/${name}`,
    status: "approved",
    approvedSha256: liveSha,
    permissionRule: `Bash(scripts/agent-tools/${name}:*)`,
    staged: {
      path: `.claude/toolfab/staging/${name}`,
      sha256: "advisory-only-not-trusted",
      note: "proposed revision",
      since: SINCE,
    },
  };
}

/** Use an independent system hash command as the oracle for exact artifact-byte pins. @internal */
export function sha256Hex(content: string | Buffer): string {
  const out = execFileSync("shasum", ["-a", "256"], { input: content });
  return _required(out.toString().split(" ")[0]);
}

/** Write an executable live script and return its sha256. */
export function writeLive(proj: string, name: string, content: string): string {
  const p = join(proj, "scripts", "agent-tools", name);
  writeFileSync(p, content);
  chmodSync(p, 0o755);
  return sha256Hex(content);
}

/** A real executable result preserves exit status and both output streams for behavioral assertions. @internal */
export interface CliResult {
  status: number;
  stdout: string;
  stderr: string;
}

/** Fixture execution explicitly selects project, isolated home, artifact and additional environment. @internal */
export interface RunCliOptions {
  proj?: string;
  home?: string;
  /** An undefined value removes an inherited variable from the child environment. */
  env?: Record<string, string | undefined>;
  /** Working directory of the spawned CLI; defaults to the test process's own. */
  cwd?: string;
  /** Bytes for the spawned CLI's stdin. */
  input?: string;
}

/** Spawn the committed CLI bundle with an isolated project root and HOME. */
/** `attest-it` is a dependency of packages/toolfab, not of the repo root,
 * so its binary only lands in packages/toolfab/node_modules/.bin — which
 * is NOT on PATH when vitest's `--root ../..` puts the spawning process's
 * cwd at the repo root. Prepend it explicitly so the admission gate's
 * `spawnSync("attest-it", ...)` resolves in tests exactly as it would for a
 * human who ran `pnpm install` in packages/toolfab. */
const TOOLFAB_BIN_DIR = join(REPO_ROOT, "packages", "toolfab", "node_modules", ".bin");

/** Run the actual built executable with isolated state roots; optional setup uses the npm artifact. @internal */
export function runCli(args: string[], opts: RunCliOptions = {}): CliResult {
  const home = opts.home ?? (emptyHome ??= makeTmpDir("toolfab-empty-home-"));
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${TOOLFAB_BIN_DIR}:${process.env["PATH"] ?? ""}`,
    CLAUDE_PLUGIN_ROOT: PLUGIN_ROOT,
    ...(opts.proj ? { CLAUDE_PROJECT_DIR: opts.proj } : {}),
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: "",
    APPDATA: "",
    ...opts.env,
  };
  // A Claude Code session with the toolfab plugin exports its own project
  // into every command; tests name their project explicitly.
  if (opts.env?.["TOOLFAB_PROJECT_DIR"] === undefined) delete env["TOOLFAB_PROJECT_DIR"];
  if (opts.env?.["CURSOR_PROJECT_DIR"] === undefined) delete env["CURSOR_PROJECT_DIR"];
  if (!opts.proj && opts.env?.["CLAUDE_PROJECT_DIR"] === undefined) delete env["CLAUDE_PROJECT_DIR"];
  // Never let ambient fault-injection leak between tests.
  if (!opts.env?.["TOOLFAB_APPROVE_KILL_AFTER"]) delete env["TOOLFAB_APPROVE_KILL_AFTER"];
  if (!opts.env?.["TOOLFAB_APPROVE_CORRUPT_REGISTRY_STEP6"]) delete env["TOOLFAB_APPROVE_CORRUPT_REGISTRY_STEP6"];
  const r = spawnSync(process.execPath, [CLI, ...args], {
    env,
    encoding: "utf8",
    ...(opts.cwd ? { cwd: opts.cwd } : {}),
    ...(opts.input !== undefined ? { input: opts.input } : {}),
  });
  if (r.error) throw r.error;
  return { status: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

/** Same as `runCli`, but against the npm-package build (`DIST_CLI`) instead
 * of the committed plugin copy — see `DIST_CLI`'s doc comment. */
export function runDistCli(args: string[], opts: RunCliOptions = {}): CliResult {
  const home = opts.home ?? (emptyHome ??= makeTmpDir("toolfab-empty-home-"));
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${TOOLFAB_BIN_DIR}:${process.env["PATH"] ?? ""}`,
    CLAUDE_PLUGIN_ROOT: PLUGIN_ROOT,
    ...(opts.proj ? { CLAUDE_PROJECT_DIR: opts.proj } : {}),
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: "",
    APPDATA: "",
    ...opts.env,
  };
  const r = spawnSync(process.execPath, [DIST_CLI, ...args], { env, encoding: "utf8" });
  if (r.error) throw r.error;
  return { status: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

/** Octal mode string of a file, e.g. "555". */
export function fileMode(path: string): string {
  const r = spawnSync("stat", ["-f", "%Lp", path], { encoding: "utf8" });
  if (r.status === 0) return r.stdout.trim();
  const gnu = spawnSync("stat", ["-c", "%a", path], { encoding: "utf8" });
  return gnu.stdout.trim();
}

/** Platform capability controls immutable-flag expectations without claiming unsupported filesystem protection. @internal */
export function chflagsAvailableInTests(): boolean {
  try {
    return spawnSync("which", ["chflags"], { stdio: "ignore" }).status === 0;
  } catch {
    return false;
  }
}

/** Admission tests require the installed attest-it executable rather than a fabricated verification service. @internal */
export function attestItAvailableInTests(): boolean {
  try {
    return (
      spawnSync("attest-it", ["--version"], {
        stdio: "ignore",
        env: { ...process.env, PATH: `${TOOLFAB_BIN_DIR}:${process.env["PATH"] ?? ""}` },
      }).status === 0
    );
  } catch {
    return false;
  }
}

/** Init a real git repo at `proj` and commit everything currently on disk —
 * attest-it's admission gate requires a clean, committed tree (AC5), so
 * admission fixtures need real git plumbing, unlike the rest of this suite's
 * bare tmp dirs. */
export function gitCommitAll(proj: string, message = "init"): void {
  spawnSync("git", ["init", "-q"], { cwd: proj });
  spawnSync("git", ["config", "user.email", "toolfab-tests@example.com"], { cwd: proj });
  spawnSync("git", ["config", "user.name", "toolfab-tests"], { cwd: proj });
  spawnSync("git", ["add", "-A"], { cwd: proj });
  spawnSync("git", ["commit", "-q", "-m", message], { cwd: proj });
}

/** A fresh Ed25519 identity + the `.attest-it/config.yaml` +
 * `.attest-it/toolfab-admission-signer.json` this suite's `approve
 * --setup` would produce for it, written directly (setup itself is exercised
 * separately) so admission tests can focus on the SEAL/VERIFY gate. */
export interface AdmissionFixture {
  slug: string;
  privateKeyPem: string;
  publicKeyBase64: string;
}

/** Create a synthetic Ed25519 admission identity for fixture verification; no hardware presence is claimed. @internal */
export function writeAdmissionFixture(proj: string, slug = "testhuman"): AdmissionFixture {
  const kp = generateEd25519KeyPair();
  const configYaml = `version: 1
settings:
  maxAgeDays: 365
  publicKeyPath: .attest-it/pubkey.pem
  attestationsPath: .attest-it/attestations.json
  sealsPath: .attest-it/seals.yaml
team:
  ${slug}:
    name: ${slug}
    publicKey: ${kp.publicKey}
    publicKeyAlgorithm: ed25519
gates:
  toolfab-admission:
    name: Toolfab admission
    description: test fixture
    authorizedSigners:
      - ${slug}
    fingerprint:
      paths:
        - .claude/toolfab
      exclude:
        - "**/history.jsonl"
        - "**/*.local.*"
    maxAge: 365d
suites:
  toolfab-admission:
    gate: toolfab-admission
    description: test fixture
    command: "true"
`;
  mkdirSync(join(proj, ".attest-it"), { recursive: true });
  writeFileSync(join(proj, ".attest-it", "config.yaml"), configYaml);
  writeFileSync(
    join(proj, ".attest-it", "toolfab-admission-signer.json"),
    JSON.stringify({ slug, publicKey: kp.publicKey, pinnedAt: SINCE }, null, 2) + "\n",
  );
  return { slug, privateKeyPem: kp.privateKey, publicKeyBase64: kp.publicKey };
}

/** Compute the CURRENT admission fingerprint for `proj` and write a valid
 * seal for it, signed by `fixture`'s key — simulating a human having just
 * run `attest-it run --suite toolfab-admission` in their own terminal. */
export function sealAdmission(proj: string, fixture: AdmissionFixture): string {
  const fp = computeFingerprintSync({
    packages: [".claude/toolfab"],
    baseDir: proj,
    ignore: ["**/history.jsonl", "**/*.local.*"],
  });
  const seal = createSeal({
    gateId: "toolfab-admission",
    fingerprint: fp.fingerprint,
    sealedBy: fixture.slug,
    privateKey: fixture.privateKeyPem,
  });
  writeSealsSync(proj, { version: 1, seals: { "toolfab-admission": seal } });
  return fp.fingerprint;
}

/** The fixture plugin root supplies shipped defaults and hook assets from this worktree. */
const PLUGIN_ROOT = join(REPO_ROOT, "plugins", "toolfab");

/** The npm-package build (packages/toolfab/dist/), which — unlike the
 * committed, dependency-free plugin copy at `CLI` above — sits under a real
 * node_modules and so CAN resolve `attest-it`'s dynamically-imported
 * programmatic API. Only `approve --setup` needs this distinction (see
 * scripts/build.ts's `external` comment and commands/approve-setup.ts); the
 * SEAL/VERIFY hot path in commands/attestation.ts is CLI-only and works
 * identically from either build. */
const DIST_CLI = join(REPO_ROOT, "packages", "toolfab", "dist", "toolfab.mjs");

/** Serialize fixture metadata with deterministic defaults while preserving each test's explicit lifecycle state. */
function registryJson(tools: RegistryToolInit[]): string {
  return (
    JSON.stringify(
      {
        version: 1,
        tools: tools.map((t) => ({
          name: t.name,
          path: t.path,
          purpose: t.purpose ?? "Do a narrow thing",
          args: t.args ?? "<foo>",
          scope: t.scope ?? "repo (read-only)",
          ...(t.covers !== undefined ? { covers: t.covers } : {}),
          ...(t.replaces !== undefined ? { replaces: t.replaces } : {}),
          status: t.status,
          ...(t.approvedName !== undefined ? { approvedName: t.approvedName } : {}),
          approvedSha256: t.approvedSha256 ?? "",
          permissionRule: t.permissionRule ?? "",
          ...(t.interpreter !== undefined ? { interpreter: t.interpreter } : {}),
          ...(t.staged ? { staged: t.staged } : {}),
        })),
      },
      null,
      2,
    ) + "\n"
  );
}
