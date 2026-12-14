import { registry as registryJson } from '../../../tests/json.js';
/**
 * Regression tests for `toolfab verify` — the read-only integrity-check
 * side of the toolfab proofread-then-allowlist handshake
 * (docs/toolfab/staged-live-split.md). Ported case-for-case from the
 * `--verify` cases of plugins/toolfab/scripts/test-approve.sh (bash),
 * which this file supersedes for the new `toolfab verify [<path>] [--user]`
 * CLI (see plugins/toolfab/scripts/toolfab.mjs). Promotion-side cases
 * live in approve.test.ts.
 *
 * Test-to-acceptance-criteria mapping (docs/toolfab/staged-live-split.md
 * §Acceptance criteria): these cases exercise AC1 (lockout dead — verify
 * must never touch live) and the verify contract in §2 (producer side).
 *
 * @see docs/toolfab/staged-live-split.md
 */
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  chflagsAvailableInTests,
  cleanupTmpDirs,
  makeTmpDir,
  newDraftTool,
  newHome,
  newProj,
  type RegistryToolInit,
  runCli,
  SINCE,
  sha256Hex,
  writeProjectRegistry,
  writeStaged,
  writeUserRegistry,
  writeLive,
  writeUserStaged,
} from "./helpers.js";

afterAll(cleanupTmpDirs);

const DRAFT = "#!/bin/bash\necho hi\n";

interface RegistryFile {
  version: number;
  tools: Record<string, unknown>[];
}

function readRegistryFile(path: string): RegistryFile {
  return registryJson(readFileSync(path, "utf8"));
}

function writeRegistryFile(path: string, registry: RegistryFile): void {
  writeFileSync(path, JSON.stringify(registry, null, 2) + "\n");
}

const regPathOf = (proj: string): string => join(proj, ".claude", "toolfab", "registry.json");
const liveAbsOf = (proj: string, name: string): string => join(proj, "scripts", "agent-tools", name);

function newUserDraftTool(name: string, note = "initial draft"): RegistryToolInit {
  return {
    name,
    path: `use-only-toolfab-to-run/${name}`,
    status: "draft",
    staged: { path: `staging/${name}`, sha256: "advisory-only-not-trusted", note, since: SINCE },
  };
}

const userLiveAbsOf = (home: string, name: string): string => join(home, ".config", "toolfab", "use-only-toolfab-to-run", name);

// A fake project dir so --user runs never fall back to the real cwd project.
const NO_PROJ = "/nonexistent-should-not-be-used";

/** Clear a possible uchg flag (best-effort) before rewriting/removing a
 * promoted live file, mirroring the bash suite's pattern at each mutation. */
function clearImmutable(path: string): void {
  if (chflagsAvailableInTests()) spawnSync("chflags", ["nouchg", path]);
}

// ============================================================================
// verify: OK / DRIFTED / MISSING / draft (unaffected by the staged rewrite —
// verify only ever inspects the LIVE pin, per contract §2).
// ============================================================================
describe("verify: OK / DRIFTED / MISSING after a real promotion", () => {
  const proj = newProj();
  writeStaged(proj, "mytool", DRAFT);
  writeProjectRegistry(proj, [newDraftTool("mytool")]);
  runCli(["approve", "scripts/agent-tools/mytool"], { proj });

  const okOut = runCli(["verify"], { proj });

  it("verify OK when matching", () => {
    expect(okOut.status).toBe(0);
    expect(okOut.stdout).toMatch(/^OK\s/m);
  });

  // Mode is 0555 now (not 0755), so drifting the file requires nouchg first
  // where chflags is available.
  const liveAbs = liveAbsOf(proj, "mytool");
  clearImmutable(liveAbs);
  chmodSync(liveAbs, 0o755);
  writeFileSync(liveAbs, "#!/bin/bash\necho DRIFTED\n");
  const driftOut = runCli(["verify"], { proj });

  it("verify DRIFTED after forced edit", () => {
    expect(driftOut.status).not.toBe(0);
    expect(driftOut.stdout).toMatch(/^DRIFTED\s/m);
  });

  clearImmutable(liveAbs);
  rmSync(liveAbs);
  const missingOut = runCli(["verify"], { proj });

  it("verify MISSING after delete", () => {
    expect(missingOut.status).not.toBe(0);
    expect(missingOut.stdout).toMatch(/^MISSING\s/m);
  });
});

describe("verify: draft entries report without failing", () => {
  const proj = newProj();
  writeProjectRegistry(proj, [{ name: "mytool", path: "scripts/agent-tools/mytool", status: "draft" }]);
  const out = runCli(["verify"], { proj });

  it("verify reports draft without failing", () => {
    expect(out.status).toBe(0);
    expect(out.stdout).toMatch(/^draft\s/m);
  });
});

it.each([false, true])("treats an empty optional filter as absent (user scope: %s)", (userScope) => {
  const proj = newProj();
  const home = newHome();
  const flags = userScope ? ["--user"] : [];
  const tools = [
    { name: "first", path: userScope ? "use-only-toolfab-to-run/first" : "scripts/agent-tools/first", status: "draft" },
    { name: "second", path: userScope ? "use-only-toolfab-to-run/second" : "scripts/agent-tools/second", status: "draft" },
  ];
  if (userScope) writeUserRegistry(home, tools);
  else writeProjectRegistry(proj, tools);
  const unfiltered = runCli(["verify", ...flags], { proj, home });
  const empty = runCli(["verify", "", ...flags], { proj, home });
  expect(empty.status).toBe(0);
  expect(empty.stdout).toBe(unfiltered.stdout);
  expect(empty.stderr).toBe(unfiltered.stderr);
});

// ============================================================================
// verify: a revoked (retired) entry reports "retired", distinct from
// "draft" — this one was live once and no longer is — and does not fail the
// run even though its live file is gone.
// ============================================================================
describe("verify: retired entries report distinctly from draft, without failing", () => {
  const proj = newProj();
  writeProjectRegistry(proj, [
    {
      name: "mytool",
      path: "scripts/agent-tools/mytool",
      status: "retired",
      approvedSha256: "deadbeef",
      permissionRule: "Bash(scripts/agent-tools/mytool:*)",
    },
  ]);
  const out = runCli(["verify"], { proj });

  it("verify reports retired (not draft, not MISSING) without failing", () => {
    expect(out.status).toBe(0);
    expect(out.stdout).toMatch(/^retired\s/m);
    expect(out.stdout).not.toMatch(/^draft\s/m);
    expect(out.stdout).not.toMatch(/^MISSING\s/m);
  });
});

// ============================================================================
// verify: a tampered registry entry with an absolute path or ".." must NOT be
// read/hashed outside the project root — report MISSING and fail the run,
// while a valid sibling entry in the same registry still verifies normally.
// ============================================================================
describe("verify never reads outside project root for absolute/.. registry paths", () => {
  const proj = newProj();
  writeStaged(proj, "mytool", DRAFT);
  writeProjectRegistry(proj, [newDraftTool("mytool")]);
  runCli(["approve", "scripts/agent-tools/mytool"], { proj });

  const outsideDir = makeTmpDir("toolfab-outside-");
  const outsideFile = join(outsideDir, "outside");
  writeFileSync(outsideFile, "not part of this project\n");
  const outsideSha = sha256Hex("not part of this project\n");

  const registry = readRegistryFile(regPathOf(proj));
  registry.tools.push(
    {
      name: "tampered-absolute",
      path: outsideFile,
      purpose: "x",
      args: "",
      scope: "x",
      covers: [],
      status: "approved",
      approvedSha256: outsideSha,
      permissionRule: `Bash(${outsideFile}:*)`,
    },
    {
      name: "tampered-traversal",
      path: "../../../../etc/passwd",
      purpose: "x",
      args: "",
      scope: "x",
      covers: [],
      status: "approved",
      approvedSha256: "deadbeef",
      permissionRule: "Bash(../../../../etc/passwd:*)",
    },
  );
  writeRegistryFile(regPathOf(proj), registry);

  const out = runCli(["verify"], { proj });

  it("verify never reads outside project root for absolute/.. registry paths", () => {
    expect(out.status).not.toBe(0);
    expect(out.stdout).toMatch(/^OK\s+mytool/m);
    expect(out.stdout).toMatch(/^MISSING\s+tampered-absolute/m);
    expect(out.stdout).toMatch(/^MISSING\s+tampered-traversal/m);
  });
});

// ============================================================================
// user scope: --verify --user reports OK / DRIFTED / MISSING
// ============================================================================
describe("user scope: verify --user reports OK / DRIFTED / MISSING", () => {
  const home = newHome();
  writeUserStaged(home, "mytool", DRAFT);
  writeUserRegistry(home, [newUserDraftTool("mytool")]);
  runCli(["approve", "mytool", "--user"], { proj: NO_PROJ, home });

  const okOut = runCli(["verify", "--user"], { proj: NO_PROJ, home });

  it("user --verify OK when matching", () => {
    expect(okOut.status).toBe(0);
    expect(okOut.stdout).toMatch(/^OK\s/m);
  });

  const liveAbs = userLiveAbsOf(home, "mytool");
  clearImmutable(liveAbs);
  chmodSync(liveAbs, 0o755);
  writeFileSync(liveAbs, "#!/bin/bash\necho DRIFTED\n");
  const driftOut = runCli(["verify", "--user"], { proj: NO_PROJ, home });

  it("user --verify DRIFTED after forced edit", () => {
    expect(driftOut.status).not.toBe(0);
    expect(driftOut.stdout).toMatch(/^DRIFTED\s/m);
  });

  clearImmutable(liveAbs);
  rmSync(liveAbs);
  const missingOut = runCli(["verify", "--user"], { proj: NO_PROJ, home });

  it("user --verify MISSING after delete", () => {
    expect(missingOut.status).not.toBe(0);
    expect(missingOut.stdout).toMatch(/^MISSING\s/m);
  });
});

// ============================================================================
// A configuration override can give both scopes the same registry path.
// ============================================================================
describe("verification of a shared registry", () => {
  it("requires --user when XDG_CONFIG_HOME aliases project state", () => {
    const home = newHome();
    const proj = newProj();
    const out = runCli(["verify"], { proj, home, env: { XDG_CONFIG_HOME: join(proj, ".claude") } });
    expect(out.status).not.toBe(0);
    expect(out.stderr.toLowerCase()).toContain("--user");
  });

  it("verifies project entries at home while ignoring legacy-shaped entries", () => {
    const home = newHome();
    mkdirSync(join(home, ".claude", "toolfab"));
    writeProjectRegistry(home, [
      { ...newDraftTool("old-user"), path: "tools/old-user" },
      newDraftTool("local"),
    ]);
    writeUserRegistry(home, [newUserDraftTool("mytool")]);
    const out = runCli(["verify"], { proj: home, home });
    expect(out.status).toBe(0);
    expect(out.stdout).toContain("local");
    expect(out.stdout).not.toContain("old-user");
    expect(out.stdout).not.toContain("mytool");
    const user = runCli(["verify", "--user"], { proj: home, home });
    expect(user.stdout).toContain("mytool");
  });
});

describe("verify: a hand-edited ./ path is found by its normalized path", () => {
  it("verify scripts/agent-tools/mytool reports an entry written as ./scripts/agent-tools/mytool", () => {
    const proj = newProj();
    const sha = writeLive(proj, "mytool", DRAFT);
    writeProjectRegistry(proj, [
      { name: "mytool", path: "./scripts/agent-tools/mytool", status: "approved", approvedSha256: sha },
    ]);
    const out = runCli(["verify", "scripts/agent-tools/mytool"], { proj });
    expect(out.status).toBe(0);
    expect(out.stdout).toMatch(/^OK\s+mytool/m);
  });
});
