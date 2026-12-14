import { registry as registryJson, settings as settingsJson } from '../../../tests/json.js';
import { _required } from '../src/lib/validation.js';
/**
 * Regression tests for `toolfab revoke` — the symmetric demotion/
 * retirement counterpart to `toolfab approve`
 * (docs/toolfab/staged-live-split.md §Promotion, "Demotion/retirement";
 * docs/toolfab/attest-it-admission.md §"Promotion integration"). Mirrors
 * approve.test.ts's fixtures and conventions.
 *
 * Test-to-acceptance-criteria mapping (per the revoke brief this file
 * satisfies):
 *   1. rule removed FIRST, before status/file change  -> "AC1:" cases
 *   2. status -> retired (the de-registration)         -> "AC2:" cases
 *   3. live file removed (chflags nouchg where avail.)  -> "AC3:" cases
 *   4. registry entry kept, not deleted                -> "AC2:" cases (asserted alongside status)
 *   5. idempotent / fail-closed / clean no-op / tears     -> "AC4:" and "AC5:" cases
 *      down orphaned grants+files even with no registry
 *      entry to retire
 *   6. --dry-run writes nothing, reports accurately     -> "AC6:" cases
 *
 * @see docs/toolfab/staged-live-split.md
 * @see docs/toolfab/attest-it-admission.md
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  cleanupTmpDirs,
  CLI,
  fileMode,
  makeTmpDir,
  newHome,
  newProj,
  type RegistryToolInit,
  revisionTool,
  runCli,
  SINCE,
  sha256Hex,
  writeProjectRegistry,
  writeStaged,
  writeUserRegistry,
  writeUserStaged,
} from "./helpers.js";

afterAll(cleanupTmpDirs);

interface RegistryFile {
  version: number;
  tools: Record<string, unknown>[];
}

function readRegistryFile(path: string): RegistryFile {
  return registryJson(readFileSync(path, "utf8"));
}

interface SettingsFile {
  permissions?: { allow?: string[] };
  [key: string]: unknown;
}

function readSettingsFile(path: string): SettingsFile {
  return settingsJson(readFileSync(path, "utf8"));
}

function ruleCount(settingsPath: string, rule: string): number {
  const settings = readSettingsFile(settingsPath);
  return (settings.permissions?.allow ?? []).filter((r) => r === rule).length;
}

const regPathOf = (proj: string): string => join(proj, ".claude", "toolfab", "registry.json");
const settingsPathOf = (proj: string): string => join(proj, ".claude", "settings.json");
const liveAbsOf = (proj: string, name: string): string => join(proj, "scripts", "agent-tools", name);

const RULE = (name: string): string => `Bash(scripts/agent-tools/${name}:*)`;

/** An approved+live, fully-granted tool with no pending staged draft — the
 * baseline fixture for revoke (unlike approve.test.ts's revisionTool, this
 * one has no "staged" field, matching a tool that's simply in service). */
function liveApprovedTool(name: string, liveSha: string): RegistryToolInit {
  return {
    name,
    path: `scripts/agent-tools/${name}`,
    status: "approved",
    approvedSha256: liveSha,
    permissionRule: RULE(name),
  };
}

function writeGrantedSettings(proj: string, rule: string): void {
  writeFileSync(
    settingsPathOf(proj),
    JSON.stringify({ permissions: { allow: [rule] } }, null, 2) + "\n",
  );
}

const LIVE = "#!/bin/bash\necho hi\n";

function seedLiveTool(proj: string, name = "mytool"): { sha: string } {
  writeFileSync(liveAbsOf(proj, name), LIVE);
  const sha = sha256Hex(LIVE);
  writeProjectRegistry(proj, [liveApprovedTool(name, sha)]);
  writeGrantedSettings(proj, RULE(name));
  return { sha };
}

describe("lifecycle target disambiguation", () => {
  it("prints ambiguity alternatives runnable with npx and no global toolfab", () => {
    const proj = newProj();
    const home = newHome();
    const bin = makeTmpDir("toolfab-ambiguity-bin-");
    writeFileSync(join(proj, "scripts/agent-tools/report"), LIVE);
    writeFileSync(join(proj, "report"), LIVE);
    writeProjectRegistry(proj, [
      { ...liveApprovedTool("report", sha256Hex(LIVE)), approvedName: "report", permissionRule: "Bash(toolfab run report:*)" },
      { ...liveApprovedTool("other", sha256Hex(LIVE)), path: "report", approvedName: "other", permissionRule: "Bash(toolfab run other:*)" },
    ]);
    mkdirSync(join(proj, "node_modules/.bin"), { recursive: true });
    symlinkSync(CLI, join(proj, "node_modules/.bin/toolfab"));
    symlinkSync(process.execPath, join(bin, "node"));
    symlinkSync(realpathSync(execFileSync("which", ["npx"], { encoding: "utf8" }).trim()), join(bin, "npx"));
    const env = { HOME: home, USERPROFILE: home, CLAUDE_PROJECT_DIR: proj, XDG_CONFIG_HOME: "", APPDATA: "", PATH: `${bin}:/usr/bin:/bin`, npm_config_offline: "true", npm_config_yes: "false" };
    expect(spawnSync("/bin/sh", ["-c", "command -v toolfab"], { cwd: proj, env }).status).not.toBe(0);
    const refused = runCli(["verify", "report"], { proj, home });
    expect(refused.status).toBe(1);
    const alternatives = [...refused.stderr.matchAll(/`(npx toolfab [^`]+)`/g)].map((match) => match[1] ?? "");
    expect(alternatives).toHaveLength(2);
    for (const command of alternatives) {
      const result = spawnSync("/bin/sh", ["-c", command], { cwd: proj, env, encoding: "utf8" });
      expect(result.status, `${command}\n${result.stderr}`).toBe(0);
    }
  });
  it.each(["scripts", "docs", "test"])("selects the approved %s tool when a directory has the same name", (name) => {
    const proj = newProj();
    const home = newHome();
    mkdirSync(join(proj, name), { recursive: true });
    const path = `scripts/agent-tools/${name}`;
    writeFileSync(join(proj, path), LIVE);
    writeProjectRegistry(proj, [liveApprovedTool(name, sha256Hex(LIVE))]);
    writeGrantedSettings(proj, `Bash(${name}:*)`);
    const result = runCli(["revoke", name, "--dry-run"], { proj, home });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`Tool: ${name}\n`);
    expect(result.stdout).toContain(`Live path: ${path}\n`);
    expect(result.stderr).not.toContain(`./${name}`);
  });
  it.each(["file and grant", "file only", "grant only"] as const)(
    "refuses a bare name that also selects an orphan with %s",
    (orphanState) => {
      const proj = newProj();
      const opts = { proj, home: newHome() };
      const name = "branch-report";
      const registered = `scripts/agent-tools/${name}`;
      const registeredFile = join(proj, registered);
      const orphan = join(proj, name);
      const legacyGrant = `Bash(${name}:*)`;
      const approvedGrant = `Bash(toolfab run ${name}:*)`;
      writeFileSync(registeredFile, LIVE);
      writeProjectRegistry(proj, [{ ...liveApprovedTool(name, sha256Hex(LIVE)), permissionRule: approvedGrant }]);
      if (orphanState !== "grant only") writeFileSync(orphan, LIVE, { mode: 0o755 });
      writeFileSync(settingsPathOf(proj), JSON.stringify({
        permissions: { allow: orphanState === "file only" ? [approvedGrant] : [approvedGrant, legacyGrant] },
      }));
      const statePaths = [regPathOf(proj), settingsPathOf(proj), registeredFile, orphan];
      const snapshot = () => statePaths.map((path) => existsSync(path) ? readFileSync(path, "utf8") : null);
      const before = snapshot();

      for (const flags of [["--dry-run"], []]) {
        const refused = runCli(["revoke", name, ...flags], opts);
        expect.soft(refused.status, refused.stdout).toBe(1);
        expect.soft(refused.stderr).toContain("toolfab revoke --name branch-report");
        expect.soft(refused.stderr).toContain("toolfab revoke ./branch-report");
        expect(snapshot()).toEqual(before);
      }

      const named = runCli(["revoke", "--name", name, "--dry-run"], opts);
      expect(named.status, named.stderr).toBe(0);
      expect(named.stdout).toContain(`Live path: ${registered}`);
      const removed = runCli(["revoke", `./${name}`], opts);
      expect(removed.status, removed.stderr).toBe(0);
      expect(existsSync(orphan)).toBe(false);
      expect(ruleCount(settingsPathOf(proj), legacyGrant)).toBe(0);
      expect(readFileSync(registeredFile, "utf8")).toBe(LIVE);
      expect(readRegistryFile(regPathOf(proj)).tools[0]?.["status"]).toBe("approved");
      expect(ruleCount(settingsPathOf(proj), approvedGrant)).toBe(1);
    },
  );

  it.each(["report.sh", "report"])("revokes an unambiguous bare path %s", (path) => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const name = "report";
    writeProjectRegistry(proj, [{ ...liveApprovedTool(name, sha256Hex(LIVE)), path }]);
    writeFileSync(join(proj, path), LIVE);
    writeGrantedSettings(proj, RULE(name));

    const preview = runCli(["revoke", path, "--dry-run"], opts);
    expect.soft(preview.status, preview.stderr).toBe(0);
    expect.soft(preview.stdout).toContain(`Tool: ${name}\n`);
    expect.soft(preview.stdout).toContain(`Live path: ${path}\n`);
    const revoked = runCli(["revoke", path], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(existsSync(join(proj, path))).toBe(false);
    expect(ruleCount(settingsPathOf(proj), RULE(name))).toBe(0);
    expect(readRegistryFile(regPathOf(proj)).tools[0]).toMatchObject({ name, path, status: "retired" });
  });

  it.each(["project", "user"] as const)("refuses a %s bare operand that names two approvals", (scope) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const user = scope === "user";
    const flags = user ? ["--user"] : [];
    const state = user ? join(home, ".config/toolfab") : proj;
    const path = user ? "use-only-toolfab-to-run/report" : "report";
    const nested = user ? "use-only-toolfab-to-run/nested/report" : "scripts/use-only-toolfab-to-run/report";
    const stage = user ? "staging" : ".claude/toolfab/staging";
    const registry = user ? join(state, "registry.json") : regPathOf(proj);
    const settings = user ? settingsPathOf(home) : settingsPathOf(proj);
    const entries = [
      { name: "branch-report", path, status: "draft", replaces: ["git branch"], staged: { path: `${stage}/branch-report` } },
      { name: "report", path: nested, status: "draft", replaces: ["git status"], staged: { path: `${stage}/report` } },
    ];
    if (user) writeUserRegistry(home, entries);
    else writeProjectRegistry(proj, entries);
    for (const entry of entries) {
      if (user) writeUserStaged(home, entry.name, LIVE);
      else writeStaged(proj, entry.name, LIVE);
      const approved = runCli(["approve", `./${entry.path}`, ...flags], opts);
      expect(approved.status, approved.stderr).toBe(0);
      const drafted = runCli(["draft", entry.name, ...flags, "--replaces", entry.replaces[0] ?? ""], opts);
      expect(drafted.status, drafted.stderr).toBe(0);
    }
    const targets = [registry, settings, join(state, path), join(state, nested)];
    const before = targets.map((file) => readFileSync(file, "utf8"));
    const scopeFlag = user ? " --user" : "";
    for (const verb of ["approve", "revoke", "verify"] as const) {
      const preview = verb === "verify" ? [] : ["--dry-run"];
      const result = runCli([verb, "report", ...flags, ...preview], opts);
      expect.soft(result.status, result.stdout).toBe(1);
      expect.soft(result.stderr).toContain(`toolfab ${verb} --name report${scopeFlag}`);
      expect.soft(result.stderr).toContain(`toolfab ${verb} ./${path}${scopeFlag}`);
      expect.soft(result.stderr).toContain(scope);
      for (const [target, name] of [[["--name", "report"], "report"], [[`./${path}`], "branch-report"]] as const) {
        const selected = runCli([verb, ...target, ...flags, ...preview], opts);
        expect.soft(selected.status, selected.stderr).toBe(0);
        expect.soft(selected.stdout).toContain(verb === "verify" ? ` ${name}\t` : `Tool: ${name}\n`);
      }
    }
    for (const verb of ["approve", "revoke"]) {
      expect.soft(runCli([verb, "report", ...flags], opts).status).toBe(1);
    }
    expect(targets.map((file) => existsSync(file) ? readFileSync(file, "utf8") : null)).toEqual(before);
    const removed = runCli(["revoke", `./${path}`, ...flags], opts);
    expect(removed.status, removed.stderr).toBe(0);
    expect(existsSync(join(state, path))).toBe(false);
    expect(existsSync(join(state, nested))).toBe(true);
    const named = runCli(["revoke", "--name", "report", ...flags], opts);
    expect(named.status, named.stderr).toBe(0);
    expect(existsSync(join(state, nested))).toBe(false);
  });
});

// ============================================================================
// AC1 (rule removed first): revoking a live, granted, approved tool removes
// the settings.json rule.
// ============================================================================
describe("AC1: revoke removes the permission rule from settings.json", () => {
  const proj = newProj();
  seedLiveTool(proj);

  const out = runCli(["revoke", "scripts/agent-tools/mytool"], { proj });

  it("AC1: revoke exits 0 and reports the rule removed", () => {
    expect(out.status).toBe(0);
    expect(out.stdout).toContain("Removed rule from");
  });

  it("AC1: the rule is gone from settings.json permissions.allow", () => {
    expect(ruleCount(settingsPathOf(proj), RULE("mytool"))).toBe(0);
  });
});

// ============================================================================
// AC2: the registry entry's status becomes "retired" (this IS the steering
// de-registration — steering only honors status:"approved"), and the entry
// is KEPT (not deleted) so approvedSha256/permissionRule survive as an
// auditable record.
// ============================================================================
describe("AC2: registry entry marked retired, kept (not deleted), history intact", () => {
  const proj = newProj();
  const { sha } = seedLiveTool(proj);

  runCli(["revoke", "scripts/agent-tools/mytool"], { proj });
  const registryAfter = readRegistryFile(regPathOf(proj));

  it("AC2: exactly one entry remains (kept, not deleted)", () => {
    expect(registryAfter.tools).toHaveLength(1);
  });

  it("AC2: status is retired", () => {
    expect(_required(registryAfter.tools[0])["status"]).toBe("retired");
  });

  it("AC2: approvedSha256 and permissionRule survive as history", () => {
    expect(_required(registryAfter.tools[0])["approvedSha256"]).toBe(sha);
    expect(_required(registryAfter.tools[0])["permissionRule"]).toBe(RULE("mytool"));
  });
});

// ============================================================================
// AC3: the live file is removed (and, where chflags exists, its immutable
// flag is cleared first so the unlink can succeed at all).
// ============================================================================
describe("AC3: revoke removes the live file", () => {
  const proj = newProj();
  seedLiveTool(proj);
  // Captured immediately (not inside `it`): the revoke call below is a real
  // synchronous statement in this describe body, executed at collection
  // time before ANY `it` callback runs — a lazy existsSync() inside `it`
  // would observe post-revoke state instead of the pre-revoke state under
  // test.
  const liveExistsBeforeRevoke = existsSync(liveAbsOf(proj, "mytool"));

  it("AC3: live file exists before revoke", () => {
    expect(liveExistsBeforeRevoke).toBe(true);
  });

  const out = runCli(["revoke", "scripts/agent-tools/mytool"], { proj });

  it("AC3: revoke reports the live file removed", () => {
    expect(out.status).toBe(0);
    expect(out.stdout).toContain("Live file removed.");
  });

  it("AC3: live file is gone from disk", () => {
    expect(existsSync(liveAbsOf(proj, "mytool"))).toBe(false);
  });
});

// ============================================================================
// AC4 (idempotent / fail-closed): revoking an already-retired tool is a
// clean no-op — exit 0, no error, nothing further changes.
// ============================================================================
describe("AC4: revoking an already-retired tool is a clean no-op", () => {
  const proj = newProj();
  seedLiveTool(proj);
  runCli(["revoke", "scripts/agent-tools/mytool"], { proj });
  const registryAfterFirst = readRegistryFile(regPathOf(proj));

  const secondOut = runCli(["revoke", "scripts/agent-tools/mytool"], { proj });
  const registryAfterSecond = readRegistryFile(regPathOf(proj));

  it("AC4: second revoke exits 0 and reports nothing to do", () => {
    expect(secondOut.status).toBe(0);
    expect(secondOut.stdout.toLowerCase()).toContain("already retired");
  });

  it("AC4: registry entry is unchanged by the second revoke", () => {
    expect(registryAfterSecond).toEqual(registryAfterFirst);
  });

  it("AC4: no rule was re-added by the second revoke", () => {
    expect(ruleCount(settingsPathOf(proj), RULE("mytool"))).toBe(0);
  });
});

// ============================================================================
// AC4 (continued): a missing registry, or a registry with no entry for the
// path, is NOT assumed to imply "nothing granted" — a stale settings.json
// rule or a lingering live file can outlive the registry entry that once
// governed them (manual edit, corruption, a reset registry). revoke must
// still tear those down, in the same safety order, even with no entry to
// flip to "retired". Only when the registry state is absent AND no rule AND
// no live file exist is it a genuine clean no-op.
// ============================================================================
describe("AC4 (continued): revoke tears down orphaned grants/files even with no registry entry", () => {
  it("AC4(a): missing registry file but a stale rule + live file present -> both removed", () => {
    const proj = newProj();
    // Deliberately no registry.json at all.
    writeFileSync(liveAbsOf(proj, "orphan"), LIVE);
    writeGrantedSettings(proj, RULE("orphan"));

    const out = runCli(["revoke", "scripts/agent-tools/orphan"], { proj });

    expect(out.status).toBe(0);
    expect(out.stdout).toContain("Removed rule from");
    expect(out.stdout).toContain("Live file removed.");
    expect(ruleCount(settingsPathOf(proj), RULE("orphan"))).toBe(0);
    expect(existsSync(liveAbsOf(proj, "orphan"))).toBe(false);
  });

  it("AC4(b): entry not found in an existing registry but a stale rule is present -> rule removed", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{ name: "other", path: "scripts/agent-tools/other", status: "draft" }]);
    writeGrantedSettings(proj, RULE("orphan-b"));

    const out = runCli(["revoke", "scripts/agent-tools/orphan-b"], { proj });

    expect(out.status).toBe(0);
    expect(out.stdout).toContain("Removed rule from");
    expect(ruleCount(settingsPathOf(proj), RULE("orphan-b"))).toBe(0);
    // The unrelated entry is untouched.
    expect(readRegistryFile(regPathOf(proj)).tools).toHaveLength(1);
    expect(_required(readRegistryFile(regPathOf(proj)).tools[0])["name"]).toBe("other");
  });

  it("AC4(c): no registry entry, no rule, no live file -> genuine clean no-op", () => {
    const proj = newProj();
    writeProjectRegistry(proj, []);
    const out = runCli(["revoke", "scripts/agent-tools/nope"], { proj });
    expect(out.status).toBe(0);
    expect(out.stdout.toLowerCase()).toContain("nothing to do");
  });

  it("AC4(c continued): no registry file at all, no rule, no live file -> genuine clean no-op", () => {
    const proj = newProj();
    const out = runCli(["revoke", "scripts/agent-tools/nope"], { proj });
    expect(out.status).toBe(0);
    expect(out.stdout.toLowerCase()).toContain("nothing to do");
  });
});

// ============================================================================
// AC5 (fail-closed convergence): a kill immediately after the rule-removal
// step must leave the tool's registration and live file still in place (the
// rule alone is gone) — never a state where the file is deleted but the
// grant remains, or vice versa outside the defined order. A re-run then
// converges to fully retired.
// ============================================================================
describe("AC5: kill after rule removal converges to fully retired on re-run", () => {
  const proj = newProj();
  seedLiveTool(proj);

  const killOut = runCli(["revoke", "scripts/agent-tools/mytool"], {
    proj,
    env: { TOOLFAB_REVOKE_KILL_AFTER: "revoke-rule" },
  });
  const statusAfterKill = _required(readRegistryFile(regPathOf(proj)).tools[0])["status"];
  const ruleAfterKill = ruleCount(settingsPathOf(proj), RULE("mytool"));
  const liveExistsAfterKill = existsSync(liveAbsOf(proj, "mytool"));

  it("AC5: killed right after the rule is removed: rule gone, but status/file untouched yet", () => {
    expect(killOut.status).not.toBe(0);
    expect(ruleAfterKill).toBe(0);
    expect(statusAfterKill).toBe("approved");
    expect(liveExistsAfterKill).toBe(true);
  });

  const convergeOut = runCli(["revoke", "scripts/agent-tools/mytool"], { proj });
  const registryAfterConverge = _required(readRegistryFile(regPathOf(proj)).tools[0]);

  it("AC5: re-running after the kill converges to fully retired", () => {
    expect(convergeOut.status).toBe(0);
    expect(registryAfterConverge["status"]).toBe("retired");
    expect(existsSync(liveAbsOf(proj, "mytool"))).toBe(false);
    expect(ruleCount(settingsPathOf(proj), RULE("mytool"))).toBe(0);
  });
});

// ============================================================================
// AC5 (continued): kill after the registry write (status already retired,
// rule already gone) still leaves the live file in place; re-run removes it
// and reports a clean, idempotent finish (no re-write of an already-retired
// status).
// ============================================================================
describe("AC5 (continued): kill after registry write converges on re-run", () => {
  const proj = newProj();
  seedLiveTool(proj);

  const killOut = runCli(["revoke", "scripts/agent-tools/mytool"], {
    proj,
    env: { TOOLFAB_REVOKE_KILL_AFTER: "revoke-registry" },
  });
  // Captured immediately after the kill (not inside `it`): the converging
  // revoke run below is the very next statement in this describe body and
  // runs at collection time before any `it` callback — a lazy check inside
  // `it` would observe post-convergence state instead.
  const statusAfterKill = _required(readRegistryFile(regPathOf(proj)).tools[0])["status"];
  const ruleCountAfterKill = ruleCount(settingsPathOf(proj), RULE("mytool"));
  const liveExistsAfterKill = existsSync(liveAbsOf(proj, "mytool"));

  it("AC5: killed after the registry write: rule gone, status retired, file still live", () => {
    expect(killOut.status).not.toBe(0);
    expect(ruleCountAfterKill).toBe(0);
    expect(statusAfterKill).toBe("retired");
    expect(liveExistsAfterKill).toBe(true);
  });

  const convergeOut = runCli(["revoke", "scripts/agent-tools/mytool"], { proj });

  it("AC5: re-running removes the now-orphaned live file and finishes cleanly", () => {
    expect(convergeOut.status).toBe(0);
    expect(existsSync(liveAbsOf(proj, "mytool"))).toBe(false);
  });
});

// ============================================================================
// AC6 (--dry-run): writes nothing; reports name, current status, the exact
// rule that would be removed, and whether the live file would be removed.
// ============================================================================
describe("AC6: --dry-run writes nothing and previews accurately", () => {
  const proj = newProj();
  seedLiveTool(proj);
  const regBefore = readFileSync(regPathOf(proj), "utf8");
  const settingsBefore = readFileSync(settingsPathOf(proj), "utf8");

  const out = runCli(["revoke", "scripts/agent-tools/mytool", "--dry-run"], { proj });

  it("AC6: dry-run exits 0 and writes nothing to the registry or settings", () => {
    expect(out.status).toBe(0);
    expect(readFileSync(regPathOf(proj), "utf8")).toBe(regBefore);
    expect(readFileSync(settingsPathOf(proj), "utf8")).toBe(settingsBefore);
  });

  it("AC6: dry-run reports name, current status, rule, and live-file-present", () => {
    expect(out.stdout).toContain("Tool: mytool");
    expect(out.stdout).toContain("Current status: approved");
    expect(out.stdout).toContain(RULE("mytool"));
    expect(out.stdout).toContain("would be removed");
    expect(out.stdout.toLowerCase()).toContain("dry run");
  });

  it("AC6: live file still present after dry-run", () => {
    expect(existsSync(liveAbsOf(proj, "mytool"))).toBe(true);
  });
});

// ============================================================================
// AC6 (continued): --dry-run against an already-retired tool reports it as
// already a no-op, not as pending work.
// ============================================================================
describe("AC6 (continued): --dry-run on an already-retired tool reports no-op", () => {
  const proj = newProj();
  seedLiveTool(proj);
  runCli(["revoke", "scripts/agent-tools/mytool"], { proj });

  const out = runCli(["revoke", "scripts/agent-tools/mytool", "--dry-run"], { proj });

  it("AC6: dry-run on a retired tool reports it's already a clean no-op", () => {
    expect(out.status).toBe(0);
    expect(out.stdout.toLowerCase()).toContain("already fully retired");
  });
});

// ============================================================================
// AC6 (continued): --dry-run against a malformed settings.json must not
// claim the rule is "already absent" — it genuinely cannot be determined
// without a successful parse, and the commit run fails closed on exactly
// this condition. The preview must say so, not overclaim a clean state.
// ============================================================================
describe("AC6 (continued): --dry-run reports the fail-closed condition on malformed settings.json, never 'already absent'", () => {
  const proj = newProj();
  seedLiveTool(proj);
  writeFileSync(settingsPathOf(proj), "not valid json {{{");

  const out = runCli(["revoke", "scripts/agent-tools/mytool", "--dry-run"], { proj });

  it("AC6: dry-run on malformed settings.json reports 'cannot determine', not 'already absent'", () => {
    expect(out.status).toBe(0);
    expect(out.stdout.toLowerCase()).toContain("cannot determine");
    expect(out.stdout.toLowerCase()).toContain("fail closed");
    expect(out.stdout).not.toContain("already absent");
  });

  it("AC6: dry-run on malformed settings.json still writes nothing", () => {
    expect(readFileSync(settingsPathOf(proj), "utf8")).toBe("not valid json {{{");
  });
});

// ============================================================================
// A tool with a pending staged draft is still revocable: revoke only ever
// touches the live path, the settings rule, and status — never the "staged"
// field. This is a distinct concern from AC2 above, so its own describe.
// ============================================================================
describe("revoke leaves an unrelated pending staged draft untouched", () => {
  const proj = newProj();
  writeFileSync(liveAbsOf(proj, "mytool"), LIVE);
  const sha = sha256Hex(LIVE);
  writeProjectRegistry(proj, [revisionTool("mytool", sha)]);
  writeGrantedSettings(proj, RULE("mytool"));

  runCli(["revoke", "scripts/agent-tools/mytool"], { proj });
  const entry = _required(readRegistryFile(regPathOf(proj)).tools[0]);

  it("staged field survives revoke untouched", () => {
    expect(Object.hasOwn(entry, "staged")).toBe(true);
  });

  it("status is still retired", () => {
    expect(entry["status"]).toBe("retired");
  });
});

// ============================================================================
// --user scope: same behavior, resolved against the user registry/settings.
// ============================================================================
describe("--user scope: revoke resolves against the user registry", () => {
  const home = newHome();
  const NO_PROJ = "/nonexistent-should-not-be-used";
  const userLiveAbsOf = (h: string, name: string): string => join(h, ".config", "toolfab", "use-only-toolfab-to-run", name);
  const userRegPathOf = (h: string): string => join(h, ".config", "toolfab", "registry.json");
  const userSettingsPathOf = (h: string): string => join(h, ".claude", "settings.json");

  writeFileSync(userLiveAbsOf(home, "mytool"), LIVE);
  const sha = sha256Hex(LIVE);
  const abs = userLiveAbsOf(home, "mytool");
  const rule = `Bash(${abs}:*)`;
  writeUserRegistry(home, [
    { name: "mytool", path: "use-only-toolfab-to-run/mytool", status: "approved", approvedSha256: sha, permissionRule: rule },
  ]);
  writeFileSync(userSettingsPathOf(home), JSON.stringify({ permissions: { allow: [rule] } }, null, 2) + "\n");

  const out = runCli(["revoke", "mytool", "--user"], { proj: NO_PROJ, home });

  it("--user: revoke removes the rule, retires the entry, and removes the live file", () => {
    expect(out.status).toBe(0);
    expect(existsSync(userLiveAbsOf(home, "mytool"))).toBe(false);
    expect(_required(readRegistryFile(userRegPathOf(home)).tools[0])["status"]).toBe("retired");
    const settings = readSettingsFile(userSettingsPathOf(home));
    expect(settings.permissions?.allow ?? []).not.toContain(rule);
  });
});

// ============================================================================
// negative: malformed settings.json aborts the entire revoke fail-closed —
// nothing written, including no registry change, since the rule-removal
// step runs first and cannot safely prove the rule's absence.
// ============================================================================
describe("negative: malformed settings.json aborts revoke fail-closed", () => {
  const proj = newProj();
  seedLiveTool(proj);
  writeFileSync(settingsPathOf(proj), "not valid json {{{");
  const regBefore = readFileSync(regPathOf(proj), "utf8");

  const out = runCli(["revoke", "scripts/agent-tools/mytool"], { proj });

  it("malformed settings.json: revoke refuses, registry untouched", () => {
    expect(out.status).not.toBe(0);
    expect(out.stderr.toLowerCase()).toContain("not valid json");
    expect(readFileSync(regPathOf(proj), "utf8")).toBe(regBefore);
    expect(existsSync(liveAbsOf(proj, "mytool"))).toBe(true);
  });
});

// ============================================================================
// negative: malformed registry.json is a hard error (distinct from "absent",
// which is a clean no-op) — the tool cannot safely determine the entry's
// current state.
// ============================================================================
describe("negative: malformed registry.json is a hard error, not a no-op", () => {
  const proj = newProj();
  writeFileSync(regPathOf(proj), "not valid json {{{", "utf8");

  const out = runCli(["revoke", "scripts/agent-tools/mytool"], { proj });

  it("malformed registry: revoke refuses with a clear error", () => {
    expect(out.status).not.toBe(0);
    expect(out.stderr.toLowerCase()).toContain("not a valid registry");
  });
});

// ============================================================================
// A live file promoted through the real `approve` flow (mode 0555 + BSD
// immutable flag where available) is still removable by revoke — the
// nouchg-before-unlink step must actually clear the flag that `approve` set,
// not merely handle files that were never protected in the first place.
// ============================================================================
describe("revoke removes a live file protected by a real promotion (mode 0555 + uchg)", () => {
  const proj = newProj();
  writeFileSync(join(proj, ".claude", "toolfab", "staging", "mytool"), LIVE);
  writeProjectRegistry(proj, [
    {
      name: "mytool",
      path: "scripts/agent-tools/mytool",
      status: "draft",
      replaces: ["printf mytool"],
      staged: { path: ".claude/toolfab/staging/mytool", since: SINCE },
    },
  ]);
  runCli(["approve", "scripts/agent-tools/mytool"], { proj });
  // Captured immediately after approve (not inside `it`): the revoke call
  // below is the very next statement in this describe body and runs at
  // collection time before any `it` callback — a lazy fileMode() inside
  // `it` would observe the post-revoke (removed) file instead.
  const modeAfterApprove = fileMode(liveAbsOf(proj, "mytool"));

  it("promoted live file is mode 0555", () => {
    expect(modeAfterApprove).toBe("555");
  });

  const out = runCli(["revoke", "scripts/agent-tools/mytool"], { proj });

  it("revoke clears the write-denial flag and removes the file", () => {
    expect(out.status).toBe(0);
    expect(existsSync(liveAbsOf(proj, "mytool"))).toBe(false);
  });
});

describe("revoke: a hand-edited ./ path is found by its normalized path", () => {
  const proj = newProj();
  writeFileSync(liveAbsOf(proj, "mytool"), LIVE);
  writeProjectRegistry(proj, [
    { ...liveApprovedTool("mytool", sha256Hex(LIVE)), path: "./scripts/agent-tools/mytool" },
  ]);
  writeGrantedSettings(proj, RULE("mytool"));
  const out = runCli(["revoke", "./scripts/agent-tools/mytool"], { proj });

  it("retires the entry and removes its rule", () => {
    expect(out.status).toBe(0);
    expect(_required(registryJson(readFileSync(regPathOf(proj), "utf8")).tools[0])["status"]).toBe("retired");
    expect(ruleCount(settingsPathOf(proj), RULE("mytool"))).toBe(0);
  });
});
