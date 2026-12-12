/** Replacement declarations remain staged until approval while existing redirects stay active. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { cleanupTmpDirs, newHome, newProj, runCli, writeLive, writeProjectRegistry } from "./helpers.js";

afterAll(cleanupTmpDirs);

it("keeps verification path fields unchanged and reports migration on stderr", () => {
  const proj = newProj();
  const home = newHome();
  const path = "scripts/agent-tools/report";
  const sha = writeLive(proj, "report", "#!/bin/bash\necho ok\n");
  writeProjectRegistry(proj, [{ name: "report", path, status: "approved", approvedSha256: sha, covers: ["git status"] }]);
  const result = runCli(["verify", path], { proj, home });
  expect(result.status).toBe(1);
  expect(result.stdout).toBe(`OK       report\t${path}\n`);
  expect(result.stdout.trimEnd().split("\t")[1]).toBe(path);
  expect(result.stderr).toMatch(/Error: report:.*covers.*replaces/i);
});

it("does not report migration for an empty covers list", () => {
  const proj = newProj();
  const home = newHome();
  const path = "scripts/agent-tools/report";
  const sha = writeLive(proj, "report", "#!/bin/bash\necho ok\n");
  writeProjectRegistry(proj, [{ name: "report", path, status: "approved", approvedSha256: sha, covers: [] }]);
  const verify = runCli(["verify", path], { proj, home });
  const check = runCli(["check", "git status"], { proj, home });
  expect(verify.status).toBe(0);
  expect(check.status).toBe(0);
  expect(verify.stderr).not.toMatch(/covers.*replaces/i);
  expect(verify.stdout).not.toMatch(/covers.*replaces/i);
  expect(check.stdout).not.toMatch(/covers.*replaces/i);
});

it("stages replacement prefixes and publishes them on approval", () => {
  const proj = newProj();
  const home = newHome();
  const options = { proj, home };
  const draft = runCli(["draft", "report", "--replaces", "gh pr list"], options);
  expect(draft.status, draft.stderr).toBe(0);
  const registry = join(proj, ".claude/toolfab/registry.json");
  const before: unknown = JSON.parse(readFileSync(registry, "utf8"));
  expect(before).toMatchObject({ tools: [{ staged: { replaces: ["gh pr list"] } }] });
  const preview = runCli(["check", "gh pr list"], options);
  expect(preview.stdout).toContain("gh pr list");
  expect(preview.stdout).toMatch(/will redirect.*once approved/i);
  const approved = runCli(["approve", "scripts/use-only-toolfab-to-run/report"], options);
  expect(approved.status, approved.stderr).toBe(0);
  const after: unknown = JSON.parse(readFileSync(registry, "utf8"));
  expect(after).toMatchObject({ tools: [{ replaces: ["gh pr list"], status: "approved" }] });
});

it("fails check and verification for legacy covers while preserving the approved executable", () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, "report", "#!/bin/bash\necho ok\n");
  writeProjectRegistry(proj, [{ name: "report", path: "scripts/agent-tools/report", status: "approved", approvedSha256: sha, interpreter: "bash", covers: ["gh pr list"] }]);
  writeFileSync(join(proj, ".claude/toolfab/config.json"), JSON.stringify({ watchlist: { add: ["gh pr list"] } }));
  const check = runCli(["check", "gh pr list"], { proj, home });
  expect(check.status).toBe(1);
  expect(check.stdout).toMatch(/covers.*ignored.*replaces/i);
  expect(check.stdout).not.toContain("would redirect");
  expect(runCli(["run", "report"], { proj, home }).stdout).toBe("ok\n");
  const verify = runCli(["verify"], { proj, home });
  expect(verify.status).toBe(1);
  expect(verify.stderr).toMatch(/Error: report:.*covers.*replaces/i);
});

it("rejects invalid prefixes without writing a draft", () => {
  const proj = newProj();
  const result = runCli(["draft", "report", "--replaces", "\n"], { proj, home: newHome() });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("--replaces");
});

it("keeps a revised declaration pending until approval and leaves legacy covers inactive", () => {
  const proj = newProj();
  const home = newHome();
  const opts = { proj, home };
  const live = "scripts/use-only-toolfab-to-run/report";
  for (const args of [
    ["draft", "report", "--replaces", "git status"],
    ["approve", live],
  ]) {
    const result = runCli(args, opts);
    expect(result.status, result.stderr).toBe(0);
  }
  const path = join(proj, ".claude/toolfab/registry.json");
  const registered = readFileSync(path, "utf8");
  writeFileSync(path, registered.replace('"status": "approved"', '"status": "approved", "covers": ["git status"]'));
  expect(runCli(["draft", "report", "--replaces", "git branch"], opts).status).toBe(0);
  const before: unknown = JSON.parse(readFileSync(path, "utf8"));
  expect(before).toMatchObject({ tools: [{ replaces: ["git status"], staged: { replaces: ["git branch"] } }] });
  const check = runCli(["check", "git status"], opts);
  expect(check.stdout).toContain("would redirect");
  expect(runCli(["check", "git branch"], opts).stdout).toContain("will redirect");
  const preview = runCli(["approve", live, "--dry-run"], opts);
  expect(preview.status, preview.stderr).toBe(0);
  expect(preview.stdout).toContain("git branch");
  const approved = runCli(["approve", live], opts);
  expect(approved.status, approved.stderr).toBe(0);
  const after: unknown = JSON.parse(readFileSync(path, "utf8"));
  expect(after).toMatchObject({ tools: [{ replaces: ["git branch"], covers: ["git status"] }] });
  expect(runCli(["check", "git status"], opts).stdout).not.toContain("would redirect");
});

it.each([{ replaces: [] }, { replaces: [""] }, { replaces: ["git\nstatus"] }, { replaces: [42] }])("refuses an invalid recorded declaration $replaces at approval", ({ replaces }) => {
  const proj = newProj();
  const home = newHome();
  const live = "scripts/use-only-toolfab-to-run/report";
  writeProjectRegistry(proj, [{ name: "report", path: live, status: "draft", staged: { path: ".claude/toolfab/staging/report", replaces } }]);
  writeFileSync(join(proj, ".claude/toolfab/staging/report"), "#!/bin/bash\necho ok\n");
  const result = runCli(["approve", live], { proj, home });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/replaces.*non-empty/i);
});

it("keeps a migration failure while a declaration is only staged", () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, "report", "#!/bin/bash\necho ok\n");
  writeProjectRegistry(proj, [{ name: "report", path: "scripts/agent-tools/report", status: "approved", approvedSha256: sha, covers: ["git status"] }]);
  const drafted = runCli(["draft", "report", "--replaces", "git status"], { proj, home });
  expect(drafted.status, drafted.stderr).toBe(0);
  const verify = runCli(["verify"], { proj, home });
  expect(verify.status).toBe(1);
  expect(verify.stderr).toMatch(/Error: report:.*covers.*replaces/i);
});

it.each(["project", "user", "older grant"] as const)("retains the approved name after editing metadata (%s)", (scope) => {
  const proj = newProj();
  const home = newHome();
  const opts = { proj, home };
  const flags = scope === "user" ? ["--user"] : [];
  const state = scope === "user" ? join(home, ".config/toolfab") : join(proj, ".claude/toolfab");
  const live = scope === "user" ? "use-only-toolfab-to-run/report" : "scripts/use-only-toolfab-to-run/report";
  const draft = runCli(["draft", "report", ...flags, "--replaces", "git status"], opts);
  expect(draft.status, draft.stderr).toBe(0);
  writeFileSync(join(state, "staging/report"), "#!/bin/bash\nprintf 'approved\\n'\n");
  const approved = runCli(["approve", live, ...flags], opts);
  expect(approved.status, approved.stderr).toBe(0);
  const path = join(state, "registry.json");
  let edited = readFileSync(path, "utf8").replace('"name": "report"', '"name": "renamed"');
  if (scope === "older grant") edited = edited.replace('      "approvedName": "report",\n', "");
  writeFileSync(path, edited);
  expect(runCli(["run", "report"], opts).stdout).toBe("approved\n");
  expect(runCli(["run", "renamed"], opts).status).not.toBe(0);
  expect(runCli(["list"], opts).stdout).toContain("| report |");
  expect(runCli(["verify", live, ...flags], opts).stdout).toMatch(/^OK\s+report\t/m);
});

it.each([true, false])("reserves names within each registry (personal first: %s)", (personalFirst) => {
  const proj = newProj();
  const home = newHome();
  const opts = { proj, home };
  const first = personalFirst ? ["--user"] : [];
  const other = personalFirst ? [] : ["--user"];
  expect(runCli(["draft", "report", ...first, "--replaces", "git status"], opts).status).toBe(0);
  const firstLive = personalFirst ? "report" : "scripts/use-only-toolfab-to-run/report";
  const approved = runCli(["approve", firstLive, ...first], opts);
  expect(approved.status, approved.stderr).toBe(0);
  const second = runCli(["draft", "report", ...other, "--replaces", "git status"], opts);
  expect(second.status, second.stderr).toBe(0);
  const secondLive = personalFirst ? "scripts/use-only-toolfab-to-run/report" : "report";
  const preview = runCli(["approve", secondLive, ...other, "--dry-run"], opts);
  expect(preview.status, preview.stderr).toBe(0);
});
