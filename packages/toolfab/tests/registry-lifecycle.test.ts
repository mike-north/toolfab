/** Lifecycle identity, shared grants, and publication failure recovery. */
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { _readRegistry } from "../src/lib/registry.js";
import { cleanupTmpDirs, newHome, newProj, runCli } from "./helpers.js";

afterAll(cleanupTmpDirs);
const TOOL = "pr-details";
const LIVE = `scripts/use-only-toolfab-to-run/${TOOL}`;

describe("registry lifecycle", () => {
  it("reports pending settings recovery without changing files during approval preview", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    const settings = join(proj, ".claude/settings.json");
    const dir = join(proj, ".claude/.toolfab-settings-ABC123");
    mkdirSync(dir);
    writeFileSync(join(dir, "original"), '{"env":{"PROJECT":"daily"}}\n');
    const result = runCli(["approve", "scripts/use-only-toolfab-to-run/report", "--dry-run"], opts);
    expect(result.status, result.stderr).toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(/settings.*recover/i);
    expect(existsSync(settings)).toBe(false);
    expect(readFileSync(join(dir, "original"), "utf8")).toBe('{"env":{"PROJECT":"daily"}}\n');
  });
  it("preserves settings after interruption at the settings rename", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settings = join(proj, ".claude/settings.json");
    const preload = join(proj, "interrupt.cjs");
    const original = { permissions: { allow: ["Bash(git status:*)"], deny: ["Bash(rm:*)"] }, env: { PROJECT: "daily" } };
    writeFileSync(settings, JSON.stringify(original));
    writeFileSync(preload, `const fs = require('node:fs');\nconst { syncBuiltinESMExports } = require('node:module');\nconst rename = fs.renameSync;\nfs.renameSync = function (from, to) { rename(from, to); if ((String(from) === process.env.INTERRUPT_SETTINGS && String(to).includes('.toolfab-settings-')) || String(to) === process.env.INTERRUPT_SETTINGS) process.exit(93); };\nsyncBuiltinESMExports();\n`);
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    const live = "scripts/use-only-toolfab-to-run/report";
    const interrupted = runCli(["approve", live], { ...opts, env: { NODE_OPTIONS: `--require=${preload}`, INTERRUPT_SETTINGS: settings } });
    expect(interrupted.status, interrupted.stderr).toBe(93);
    const retry = runCli(["approve", live], opts);
    expect(retry.status, retry.stderr).toBe(0);
    const restored: unknown = JSON.parse(readFileSync(settings, "utf8"));
    expect(restored).toMatchObject({ permissions: { allow: ["Bash(git status:*)", "Bash(toolfab run report:*)"], deny: ["Bash(rm:*)"] }, env: { PROJECT: "daily" } });
  });

  it("keeps a conflicting abandoned settings backup rather than deleting it", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settings = join(proj, ".claude/settings.json");
    const backup = join(proj, ".claude/.toolfab-settings-ABC123/original");
    mkdirSync(join(proj, ".claude/.toolfab-settings-ABC123"));
    writeFileSync(backup, '{"env":{"PROJECT":"daily"}}');
    writeFileSync(settings, '{"env":{"PROJECT":"monthly"}}');
    const result = runCli(["check", "git status"], opts);
    expect(result.status).toBe(1);
    expect(readFileSync(backup, "utf8")).toContain("daily");
    expect(readFileSync(settings, "utf8")).toContain("monthly");
  });

  it("restores a missing settings entry from an interrupted approval before another command", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const dir = join(proj, ".claude/.toolfab-settings-ABC123");
    const settings = join(proj, ".claude/settings.json");
    mkdirSync(dir);
    writeFileSync(join(dir, "original"), '{"env":{"PROJECT":"daily"}}\n');
    const result = runCli(["check", "git status"], opts);
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(settings, "utf8")).toBe('{"env":{"PROJECT":"daily"}}\n');
    expect(existsSync(dir)).toBe(false);
  });

  it("retains the grant and removes an old backup only when its settings are present", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const dir = join(proj, ".claude/.toolfab-settings-ABC123");
    const settings = join(proj, ".claude/settings.json");
    mkdirSync(dir);
    writeFileSync(join(dir, "original"), JSON.stringify({ permissions: { allow: ["Bash(git status:*)"], deny: ["Bash(rm:*)"] }, env: { PROJECT: "daily" } }));
    writeFileSync(settings, JSON.stringify({ permissions: { allow: ["Bash(git status:*)", "Bash(toolfab run report:*)"], deny: ["Bash(rm:*)"] }, env: { PROJECT: "daily" } }));
    const result = runCli(["check", "git status"], opts);
    expect(result.status, result.stderr).toBe(0);
    expect(existsSync(dir)).toBe(false);
    expect(readFileSync(settings, "utf8")).toContain("Bash(toolfab run report:*)");
  });
  it("removes a personal grant when the home project registry cannot be read", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help", "--user"], opts).status).toBe(0);
    expect(runCli(["approve", "report", "--user"], opts).status).toBe(0);
    const registry = join(home, ".claude/toolfab/registry.json");
    mkdirSync(join(home, ".claude/toolfab"), { recursive: true });
    writeFileSync(registry, '{"tools": [],}');
    const result = runCli(["revoke", "report", "--user"], opts);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain(registry);
    expect(result.stderr).toMatch(/warning/i);
    expect(readFileSync(join(home, ".claude/settings.json"), "utf8")).not.toContain("Bash(toolfab run report:*)");
    expect(_readRegistry(join(home, ".config/toolfab/registry.json"))?.tools[0]?.status).toBe("retired");
  });

  it("removes interrupted approval settings backups after retry", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settingsDir = join(proj, ".claude");
    writeFileSync(join(settingsDir, "settings.json"), '{"custom":"private"}\n');
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    const live = "scripts/use-only-toolfab-to-run/report";
    const interrupted = runCli(["approve", live], { ...opts, env: { TOOLFAB_APPROVE_KILL_AFTER: "rule" } });
    expect(interrupted.status).toBe(9);
    const backups = () => readdirSync(settingsDir).filter((entry) => entry.startsWith(".toolfab-settings-"));
    expect(backups()).toHaveLength(0);
    const legacy = join(settingsDir, ".toolfab-settings-ABC123");
    mkdirSync(legacy);
    writeFileSync(join(legacy, "original"), '{"custom":"private"}\n');
    const retry = runCli(["approve", live], opts);
    expect(retry.status, retry.stderr).toBe(0);
    expect(backups()).toEqual([]);
    expect(readFileSync(join(settingsDir, "settings.json"), "utf8")).toContain('"custom": "private"');
  });

  it.skipIf(process.getuid?.() === 0 || process.platform === "win32")("removes interrupted backups after a retry rolls back", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settingsDir = join(proj, ".claude");
    const registryDir = join(settingsDir, "toolfab");
    writeFileSync(join(settingsDir, "settings.json"), '{"custom":true}\n');
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    const live = "scripts/use-only-toolfab-to-run/report";
    expect(runCli(["approve", live], { ...opts, env: { TOOLFAB_APPROVE_KILL_AFTER: "rule" } }).status).toBe(9);
    chmodSync(registryDir, 0o555);
    try {
      const retry = runCli(["approve", live], opts);
      expect(retry.status).toBe(1);
      expect(retry.stderr).toMatch(/could not publish/);
      expect(readdirSync(settingsDir).filter((entry) => entry.startsWith(".toolfab-settings-"))).toEqual([]);
    } finally {
      chmodSync(registryDir, 0o755);
    }
  });

  it("refuses to proceed while an active approval has settings saved aside", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settingsDir = join(proj, ".claude");
    const active = join(settingsDir, `.toolfab-settings-p${String(process.pid)}-ABC123`);
    const target = join(proj, "unrelated");
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    mkdirSync(active);
    mkdirSync(target);
    writeFileSync(join(active, "original"), "active");
    writeFileSync(join(target, "original"), "unrelated");
    symlinkSync(target, join(settingsDir, ".toolfab-settings-ABC123"));
    const result = runCli(["approve", "scripts/use-only-toolfab-to-run/report"], opts);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/approval.*active/i);
    expect(readFileSync(join(active, "original"), "utf8")).toBe("active");
    expect(readFileSync(join(target, "original"), "utf8")).toBe("unrelated");
    expect(lstatSync(join(settingsDir, ".toolfab-settings-ABC123")).isSymbolicLink()).toBe(true);
  });
  it.each([false, true])("leaves an existing settings grant untouched during a revision (read-only directory: %s)", (readOnly) => {
    if (readOnly && (process.getuid?.() === 0 || process.platform === "win32")) return;
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const settings = join(proj, ".claude/settings.json");
    const targetDir = join(proj, "shared-settings");
    const target = join(targetDir, "local.json");
    mkdirSync(targetDir);
    const contents = '{"permissions":{"allow":["Bash(toolfab run report:*)"]},"custom":true}\n';
    writeFileSync(target, contents, { mode: 0o444 });
    symlinkSync("../shared-settings/local.json", settings);
    const live = "scripts/use-only-toolfab-to-run/report";
    const staged = join(proj, ".claude/toolfab/staging/report");
    const first = runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts);
    expect(first.status, first.stderr).toBe(0);
    expect(runCli(["approve", live], opts).status).toBe(0);
    const revision = runCli(["draft", "report"], opts);
    expect(revision.status, revision.stderr).toBe(0);
    writeFileSync(staged, "#!/bin/bash\nprintf 'updated\\n'\n");
    const original = statSync(target);
    if (readOnly) chmodSync(targetDir, 0o555);
    try {
      const approved = runCli(["approve", live], opts);
      expect(approved.status, approved.stderr).toBe(0);
      expect(readFileSync(target, "utf8")).toBe(contents);
      expect(statSync(target).ino).toBe(original.ino);
      expect(statSync(target).mode & 0o777).toBe(0o444);
      expect(readlinkSync(settings)).toBe("../shared-settings/local.json");
      expect(runCli(["run", "report"], opts).stdout).toBe("updated\n");
    } finally {
      if (readOnly) chmodSync(targetDir, 0o755);
    }
  });

  it("replaces a dangling settings link without creating its target", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settings = join(proj, ".claude/settings.json");
    const target = join(proj, ".claude/local-settings.json");
    symlinkSync("local-settings.json", settings);
    const draft = runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts);
    expect(draft.status, draft.stderr).toBe(0);
    const approved = runCli(["approve", "scripts/use-only-toolfab-to-run/report"], opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect(lstatSync(settings).isFile()).toBe(true);
    expect(readFileSync(settings, "utf8")).toContain("Bash(toolfab run report:*)");
    expect(existsSync(target)).toBe(false);
  });

  it("writes settings through a symlinked parent directory", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settings = join(proj, ".claude/settings.json");
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    renameSync(join(proj, ".claude"), join(proj, "shared"));
    symlinkSync("shared", join(proj, ".claude"));
    const approved = runCli(["approve", "scripts/use-only-toolfab-to-run/report"], opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect(readFileSync(settings, "utf8")).toContain("Bash(toolfab run report:*)");
    expect(readlinkSync(join(proj, ".claude"))).toBe("shared");
    const revoked = runCli(["revoke", "scripts/use-only-toolfab-to-run/report"], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(readFileSync(join(proj, "shared/settings.json"), "utf8")).not.toContain("Bash(toolfab run report:*)");
  });

  it.skipIf(process.getuid?.() === 0 || process.platform === "win32")("restores a dangling settings link when publication fails", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settings = join(proj, ".claude/settings.json");
    const target = join(proj, ".claude/local-settings.json");
    const registryDir = join(proj, ".claude/toolfab");
    symlinkSync("local-settings.json", settings);
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    chmodSync(registryDir, 0o555);
    try {
      const approved = runCli(["approve", "scripts/use-only-toolfab-to-run/report"], opts);
      expect(approved.status).toBe(1);
      expect(approved.stderr).toMatch(/could not publish the approval/);
      expect(readlinkSync(settings)).toBe("local-settings.json");
      expect(existsSync(target)).toBe(false);
    } finally {
      chmodSync(registryDir, 0o755);
    }
  });
  it.skipIf(process.getuid?.() === 0 || process.platform === "win32").each(["approve", "revoke"] as const)("replaces a link to read-only settings on %s", (action) => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const settings = join(proj, ".claude/settings.json");
    const targetDir = join(proj, "shared-settings");
    const target = join(targetDir, "settings.json");
    const live = "scripts/use-only-toolfab-to-run/report";
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    if (action === "revoke") expect(runCli(["approve", live], opts).status).toBe(0);
    mkdirSync(targetDir);
    const before = action === "revoke" ? readFileSync(settings, "utf8") : '{"custom":true}\n';
    if (action === "revoke") unlinkSync(settings);
    writeFileSync(target, before, { mode: 0o444 });
    symlinkSync("../shared-settings/settings.json", settings);
    chmodSync(targetDir, 0o555);
    try {
      const result = runCli([action, live], opts);
      expect(result.status, result.stderr).toBe(0);
      expect(lstatSync(settings).isFile()).toBe(true);
      expect(readFileSync(target, "utf8")).toBe(before);
      expect(readFileSync(settings, "utf8").includes("Bash(toolfab run report:*)")).toBe(action === "approve");
    } finally {
      chmodSync(targetDir, 0o755);
    }
  });
  it.each([false, true])("revokes a renamed personal tool at a custom path by its approved name (retry: %s)", (retry) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const state = join(home, ".config/toolfab");
    const registryPath = join(state, "registry.json");
    const settings = join(home, ".claude/settings.json");
    const live = "use-only-toolfab-to-run/custom-report";
    const draft = runCli(["draft", "report", "--example", "npx toolfab run report --help", "--user", "--replaces", "git status"], opts);
    expect(draft.status, draft.stderr).toBe(0);
    writeFileSync(registryPath, readFileSync(registryPath, "utf8").replace('toolfab-to-run/report"', 'toolfab-to-run/custom-report"'));
    const approved = runCli(["approve", live, "--user"], opts);
    expect(approved.status, approved.stderr).toBe(0);
    writeFileSync(registryPath, readFileSync(registryPath, "utf8").replace('"name": "report"', '"name": "edited"'));
    const preview = runCli(["revoke", "report", "--user", "--dry-run"], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toContain(join(state, live));
    expect(preview.stdout).toContain("Bash(toolfab run report:*)");
    if (retry) {
      const interrupted = runCli(["revoke", "report", "--user"], { ...opts, env: { TOOLFAB_REVOKE_KILL_AFTER: "revoke-registry" } });
      expect(interrupted.status, interrupted.stderr).toBe(9);
      expect(existsSync(join(state, live))).toBe(true);
    }
    const revoked = runCli(["revoke", "report", "--user"], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(_readRegistry(registryPath)?.tools[0]?.status).toBe("retired");
    expect(existsSync(join(state, live))).toBe(false);
    expect(readFileSync(settings, "utf8")).not.toContain("Bash(toolfab run report:*)");
  });
  it.each([false, true])("prints rename recovery for the intended root-level script (ambiguous identity: %s)", (ambiguous) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const regPath = join(proj, ".claude/toolfab/registry.json");
    const settings = join(proj, ".claude/settings.json");
    const other = "scripts/use-only-toolfab-to-run/root-script";
    const drafted = runCli(["draft", "report", "--example", "npx toolfab run report --help", "--replaces", "git status"], opts);
    expect(drafted.status, drafted.stderr).toBe(0);
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace('"path": "scripts/use-only-toolfab-to-run/report"', '"path": "root-script"'));
    for (const args of [
      ["approve", "./root-script"],
      ["draft", "root-script", "--example", "npx toolfab run root-script --help", "--replaces", "git branch"],
      ["approve", other],
    ]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }
    const edited = readFileSync(regPath, "utf8").replace('"name": "report"', '"name": "edited"');
    writeFileSync(regPath, ambiguous ? edited.replace('"approvedName": "root-script"', '"approvedName": "report"') : edited);

    const refusal = runCli(["approve", "./root-script", "--dry-run"], opts);
    const advice = /\x60npx toolfab revoke ([^\x60]+)\x60/.exec(refusal.stderr)?.[1];
    expect(refusal.status).toBe(1);
    expect.soft(advice).toBe(ambiguous ? "./root-script" : "report");
    expect(advice).toBeDefined();
    const revoked = runCli(["revoke", advice ?? ""], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect.soft(existsSync(join(proj, "root-script"))).toBe(false);
    expect.soft(existsSync(join(proj, other))).toBe(true);
    expect.soft(readFileSync(settings, "utf8")).toContain("Bash(toolfab run root-script:*)");
    expect.soft(readFileSync(settings, "utf8")).not.toContain("Bash(toolfab run report:*)");
  });

  it.each(["approve", "revoke"] as const)("keeps the personal grant when operating on a retired home-project tool with %s", (operation) => {
    const home = newHome();
    const opts = { proj: home, home };
    const projectLive = "scripts/use-only-toolfab-to-run/report";
    const personalLive = "use-only-toolfab-to-run/report";
    const regPath = join(home, ".claude/toolfab/registry.json");
    const settings = join(home, ".claude/settings.json");
    const reportGrant = "Bash(toolfab run report:*)";
    for (const args of [["draft", "report", "--example", "npx toolfab run report --help", "--replaces", "git status"], ["approve", projectLive]]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace('"name": "report"', '"name": "renamed"'));
    const refusal = runCli(["approve", projectLive], opts);
    const advice = /\x60npx toolfab (revoke [^\x60]+)\x60/.exec(refusal.stderr)?.[1];
    expect(advice).toBeDefined();
    for (const args of [
      (advice ?? "").split(" "),
      ["draft", "report", "--example", "npx toolfab run report --help", "--user", "--replaces", "git branch"],
      ["approve", personalLive, "--user"],
    ]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }
    expect(readFileSync(settings, "utf8")).toContain(reportGrant);
    if (operation === "approve") {
      const revision = runCli(["draft", "renamed", "--example", "npx toolfab run renamed --help", "--replaces", "git status"], opts);
      expect(revision.status, revision.stderr).toBe(0);
    }
    const preview = runCli([operation, projectLive, "--dry-run"], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect.soft(preview.stdout).not.toContain(`Previous rule to remove: ${reportGrant}`);
    expect.soft(preview.stdout).not.toContain("yes (would be removed)");
    const applied = runCli([operation, projectLive], opts);
    expect(applied.status, applied.stderr).toBe(0);
    expect.soft(readFileSync(settings, "utf8")).toContain(reportGrant);
    if (operation === "approve") {
      expect.soft(readFileSync(settings, "utf8")).toContain("Bash(toolfab run renamed:*)");
      expect.soft(applied.stdout).toContain(`Kept the previous rule ${reportGrant} because another approved tool uses it.`);
      expect.soft(applied.stdout).not.toContain("Removed the previous rule");
    }
    expect.soft(runCli(["run", "report", "--help"], opts).stderr).toContain("usage: report");
  });
  it("refuses draft and approve after an approved name is edited and revokes the recorded grant", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const original = "shared-name";
    const renamed = "first-tool";
    const live = `scripts/use-only-toolfab-to-run/${original}`;
    const regPath = join(proj, ".claude/toolfab/registry.json");
    const settings = join(proj, ".claude/settings.json");
    expect(runCli(["draft", original, "--example", `npx toolfab run ${original} --help`, "--replaces", "git status"], opts).status).toBe(0);
    expect(runCli(["approve", live], opts).status).toBe(0);
    expect(runCli(["draft", original, "--replaces", "git branch"], opts).status).toBe(0);
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace(`"name": "${original}"`, `"name": "${renamed}"`));
    const paths = [regPath, settings, join(proj, live)];
    const unchanged = paths.map((path) => readFileSync(path, "utf8"));
    for (const args of [["approve", live, "--dry-run"], ["approve", live]]) {
      const approved = runCli(args, opts);
      expect.soft(approved.status, approved.stdout).toBe(1);
      expect.soft(approved.stderr).toMatch(/revoke.*shared-name.*re-draft/i);
    }
    const drafted = runCli(["draft", original, "--replaces", "git log"], opts);
    expect.soft(drafted.status, drafted.stdout).toBe(1);
    expect.soft(drafted.stderr).toContain(renamed);
    expect.soft(drafted.stderr).toContain(original);
    expect(paths.map((path) => readFileSync(path, "utf8"))).toEqual(unchanged);
    expect(_readRegistry(regPath)?.tools[0]).toMatchObject({ approvedName: original });

    const revoked = runCli(["revoke", live], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(existsSync(join(proj, live))).toBe(false);
    expect(readFileSync(settings, "utf8")).not.toContain(original);
  });
  it("refuses an ambiguous approved name and accepts an explicit personal path", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const state = join(home, ".config/toolfab");
    const registryPath = join(state, "registry.json");
    const liveDir = "use-only-toolfab-to-run";
    mkdirSync(join(state, liveDir), { recursive: true });
    const entries = ["first", "second"].map((name) => ({
      name, approvedName: "report", status: "approved", path: `${liveDir}/${name}`,
    }));
    const original = JSON.stringify({ version: 1, tools: entries });
    writeFileSync(registryPath, original);
    for (const entry of entries) {
      writeFileSync(join(state, entry.path), "#!/bin/bash\nexit 0\n");
    }
    const ambiguous = runCli(["revoke", "report", "--user"], opts);
    expect.soft(ambiguous.status).toBe(1);
    expect.soft(ambiguous.stderr).toContain('more than one user registry entry is named "report"');
    expect.soft(readFileSync(registryPath, "utf8")).toBe(original);
    for (const entry of entries) {
      expect.soft(existsSync(join(state, entry.path))).toBe(true);
    }

    const firstPath = `${liveDir}/first`;
    const explicit = runCli(["revoke", firstPath, "--user"], opts);
    expect(explicit.status, explicit.stderr).toBe(0);
    expect.soft(existsSync(join(state, firstPath))).toBe(false);
    expect.soft(existsSync(join(state, liveDir, "second"))).toBe(true);
  });
  it.skipIf(process.getuid?.() === 0 || process.platform === "win32")(
    "removes settings created by an approval that fails to publish the registry", () => {
      const proj = newProj();
      const opts = { proj, home: newHome() };
      const registryDir = join(proj, ".claude", "toolfab");
      const settings = join(proj, ".claude", "settings.json");
      const drafted = runCli(["draft", TOOL, "--example", `npx toolfab run ${TOOL} --help`, "--replaces", "git status"], opts);
      expect(drafted.status, drafted.stderr).toBe(0);
      expect(existsSync(settings)).toBe(false);

      chmodSync(registryDir, 0o555);
      try {
        const failed = runCli(["approve", LIVE], opts);
        expect(failed.status, failed.stdout).toBe(1);
        expect(failed.stderr).toMatch(/could not publish the approval .*EACCES/);
        expect(existsSync(settings)).toBe(false);
      } finally {
        chmodSync(registryDir, 0o755);
      }
    },
  );

  it.skipIf(process.getuid?.() === 0 || process.platform === "win32").each(["0600 file", "symlink"])(
    "restores the settings entry from a %s after registry publication fails", (kind) => {
      const proj = newProj();
      const home = newHome();
      const opts = { proj, home };
      const settings = join(proj, ".claude", "settings.json");
      const target = kind === "symlink" ? join(proj, ".claude", "actual-settings.json") : settings;
      const registryDir = join(proj, ".claude", "toolfab");
      const before = '{ "permissions": { "allow": ["Bash(git log:*)"] } }\n';
      writeFileSync(target, before, { mode: 0o600 });
      if (kind === "symlink") symlinkSync("actual-settings.json", settings);
      const drafted = runCli(["draft", TOOL, "--example", `npx toolfab run ${TOOL} --help`, "--replaces", "git status"], opts);
      expect(drafted.status, drafted.stderr).toBe(0);

      chmodSync(registryDir, 0o555);
      try {
        const failed = runCli(["approve", LIVE], opts);
        expect(failed.status, failed.stdout).toBe(1);
        expect(failed.stderr).toMatch(/could not publish the approval .*EACCES/);
        expect.soft(readFileSync(settings, "utf8")).toBe(before);
        expect.soft(readFileSync(target, "utf8")).toBe(before);
        if (kind === "symlink") expect.soft(readlinkSync(settings)).toBe("actual-settings.json");
        else expect.soft(statSync(settings).mode & 0o777).toBe(0o600);
      } finally {
        chmodSync(registryDir, 0o755);
      }
      const retried = runCli(["approve", LIVE], opts);
      expect(retried.status, retried.stderr).toBe(0);
      expect(readFileSync(settings, "utf8")).toContain(`Bash(toolfab run ${TOOL}:*)`);
      if (kind === "symlink") expect(readFileSync(target, "utf8")).toBe(before);
    },
  );

});
