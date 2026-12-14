/** Replacement declarations remain staged until approval while existing redirects stay active. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
  expect(result.status).toBe(0);
  expect(result.stdout).toBe(`OK       report\t${path}\n`);
  expect(result.stdout.trimEnd().split("\t")[1]).toBe(path);
  expect(result.stderr).toMatch(/warning.*report.*covers.*replaces/i);
  expect(result.stderr).toContain("npx toolfab draft");
});

it.each([[], null])("does not report migration for empty covers %s", (covers) => {
  const proj = newProj();
  const home = newHome();
  const path = "scripts/agent-tools/report";
  const sha = writeLive(proj, "report", "#!/bin/bash\necho ok\n");
  writeFileSync(join(proj, ".claude/toolfab/registry.json"), JSON.stringify({ version: 1, tools: [{ name: "report", path, status: "approved", approvedSha256: sha, covers }] }));
  const verify = runCli(["verify"], { proj, home });
  const check = runCli(["check", "git status"], { proj, home });
  expect(verify.status).toBe(0);
  expect(check.status).toBe(0);
  expect(verify.stderr).not.toMatch(/covers.*replaces/i);
  expect(verify.stdout).not.toMatch(/covers.*replaces/i);
  expect(check.stdout).not.toMatch(/covers.*replaces/i);
  expect(check.stderr).not.toMatch(/covers.*replaces/i);
});

it("stages optional prefixes alongside covers and publishes them on approval", () => {
  const proj = newProj();
  const home = newHome();
  const options = { proj, home };
  const draft = runCli(["draft", "report", "--example", "npx toolfab run report --help", "--covers", "gh pr list", "--watch", "gh pr list", "--replaces", "gh pr list"], options);
  expect(draft.status, draft.stderr).toBe(0);
  const registry = join(proj, ".claude/toolfab/registry.json");
  const before: unknown = JSON.parse(readFileSync(registry, "utf8"));
  expect(before).toMatchObject({ tools: [{ covers: ["gh pr list"], staged: { replaces: ["gh pr list"] } }] });
  const preview = runCli(["check", "gh pr list"], options);
  expect(preview.stdout).toContain("gh pr list");
  expect(preview.stdout).toMatch(/pending.*replaces|replaces.*pending/i);
  const approved = runCli(["approve", "scripts/use-only-toolfab-to-run/report"], options);
  expect(approved.status, approved.stderr).toBe(0);
  const after: unknown = JSON.parse(readFileSync(registry, "utf8"));
  expect(after).toMatchObject({ tools: [{ covers: ["gh pr list"], replaces: ["gh pr list"], status: "approved" }] });
});

it("reports that a watched command with only a pending replacement passes through", () => {
  const proj = newProj();
  const home = newHome();
  expect(runCli(["draft", "report", "--example", "npx toolfab run report --help", "--watch", "^git status$", "--replaces", "git status"], { proj, home }).status).toBe(0);
  const check = runCli(["check", "git status"], { proj, home });
  expect(check.stdout).toContain("hook currently uses covers");
  expect(check.stdout).toContain("passes through");
  expect(check.stdout).not.toContain("once approved");
});

it("reports legacy covers as a warning while retaining the redirect and successful verification", () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, "report", "#!/bin/bash\necho ok\n");
  writeProjectRegistry(proj, [{ name: "report", path: "scripts/agent-tools/report", status: "approved", approvedSha256: sha, covers: ["gh pr list"] }]);
  writeFileSync(join(proj, ".claude/toolfab/config.json"), JSON.stringify({ watchlist: { add: ["gh pr list"] } }));
  const check = runCli(["check", "gh pr list"], { proj, home });
  expect(check.status).toBe(0);
  expect(check.stderr).toMatch(/warning.*covers.*replaces/i);
  expect(check.stdout).not.toMatch(/warning.*covers.*replaces/i);
  expect(check.stdout).toContain("would redirect");
  const verify = runCli(["verify"], { proj, home });
  expect(verify.status).toBe(0);
  expect(verify.stderr).toMatch(/covers.*replaces/i);
});

it("rejects invalid prefixes without writing a draft", () => {
  const proj = newProj();
  const result = runCli(["draft", "report", "--example", "npx toolfab run report --help", "--replaces", "\n"], { proj, home: newHome() });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("--replaces");
});

it.each(["--user", "-x"])("rejects %s as a missing replacement prefix without writing either scope", (flag) => {
  const proj = newProj();
  const home = newHome();
  const result = runCli(["draft", "report", "--example", "npx toolfab run report --help", "--replaces", flag], { proj, home });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/--replaces.*(?:prefix|value)/i);
  expect(existsSync(join(proj, ".claude/toolfab/registry.json"))).toBe(false);
  expect(existsSync(join(home, ".config/toolfab/registry.json"))).toBe(false);
});

it("keeps a revised declaration pending until approval and preserves active covers", () => {
  const proj = newProj();
  const home = newHome();
  const opts = { proj, home };
  const live = "scripts/use-only-toolfab-to-run/report";
  for (const args of [
    ["draft", "report", "--example", "npx toolfab run report --help", "--covers", "git status", "--watch", "git status", "--replaces", "git status"],
    ["approve", live],
    ["draft", "report", "--replaces", "git branch"],
  ]) {
    const result = runCli(args, opts);
    expect(result.status, result.stderr).toBe(0);
  }
  const path = join(proj, ".claude/toolfab/registry.json");
  const before: unknown = JSON.parse(readFileSync(path, "utf8"));
  expect(before).toMatchObject({ tools: [{ replaces: ["git status"], staged: { replaces: ["git branch"] } }] });
  const check = runCli(["check", "git status"], opts);
  expect(check.stdout).toContain("would redirect");
  expect(check.stdout).toContain("git branch");
  const preview = runCli(["approve", live, "--dry-run"], opts);
  expect(preview.status, preview.stderr).toBe(0);
  expect(preview.stdout).toContain("git branch");
  const approved = runCli(["approve", live], opts);
  expect(approved.status, approved.stderr).toBe(0);
  const after: unknown = JSON.parse(readFileSync(path, "utf8"));
  expect(after).toMatchObject({ tools: [{ replaces: ["git branch"], covers: ["git status"] }] });
  expect(runCli(["check", "git status"], opts).stdout).toContain("would redirect");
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

it("keeps a migration warning while a declaration is only staged", () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, "report", "#!/bin/bash\necho ok\n");
  writeProjectRegistry(proj, [{ name: "report", path: "scripts/agent-tools/report", status: "approved", approvedSha256: sha, covers: ["git status"] }]);
  const drafted = runCli(["draft", "report", "--replaces", "git status"], { proj, home });
  expect(drafted.status, drafted.stderr).toBe(0);
  const verify = runCli(["verify"], { proj, home });
  expect(verify.status).toBe(0);
  expect(verify.stderr).toMatch(/covers.*replaces/i);
});

it.each(["project", "user", "older grant"] as const)("retains the approved name after editing metadata (%s)", (scope) => {
  const proj = newProj();
  const home = newHome();
  const opts = { proj, home };
  const flags = scope === "user" ? ["--user"] : [];
  const state = scope === "user" ? join(home, ".config/toolfab") : join(proj, ".claude/toolfab");
  const live = scope === "user" ? "use-only-toolfab-to-run/report" : "scripts/use-only-toolfab-to-run/report";
  const draft = runCli(["draft", "report", "--example", "npx toolfab run report --help", ...flags, "--replaces", "git status"], opts);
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
  const verification = runCli(["verify", live, ...flags], opts);
  expect(verification.status).toBe(1);
  expect(verification.stdout).toMatch(/^RENAMED\s+report\t/m);
  expect(verification.stderr).toMatch(/revoke.*re.approv/i);
});

it.each(["path grant", "recorded name", "no grant"] as const)("refuses a renamed approval (%s)", (kind) => {
  const proj = newProj();
  const opts = { proj, home: newHome() };
  const live = "scripts/agent-tools/report";
  const sha = writeLive(proj, "report", "#!/bin/bash\necho daily\n");
  writeProjectRegistry(proj, [{ name: "report", path: live, status: "approved", approvedSha256: sha,
    ...(kind !== "no grant" ? { permissionRule: "Bash(scripts/agent-tools/report:*)" } : {}),
    ...(kind === "recorded name" ? { approvedName: "report" } : {}) }]);
  expect(runCli(["draft", "report", "--replaces", "git status"], opts).status).toBe(0);
  const registry = join(proj, ".claude/toolfab/registry.json");
  writeFileSync(registry, readFileSync(registry, "utf8").replace('"name": "report"', '"name": "monthly"'));
  const before = readFileSync(registry, "utf8");
  const byName = runCli(["verify", "--name", "monthly"], opts);
  expect(byName.status).toBe(1);
  expect(byName.stderr).toMatch(/revoke.*re.approv/i);
  const byPath = runCli(["verify", live], opts);
  expect(byPath.status).toBe(1);
  expect(byPath.stdout).toMatch(/^RENAMED\s+report\t/m);
  expect(byPath.stderr).toMatch(/revoke.*re.approv/i);
  for (const flags of [["--dry-run"], []]) {
    const approval = runCli(["approve", live, ...flags], opts);
    expect(approval.status).toBe(1);
    expect(approval.stderr).toMatch(/approved as "report".*revoke/is);
    expect(readFileSync(registry, "utf8")).toBe(before);
  }
});

it.each([true, false])("reserves names within each registry (personal first: %s)", (personalFirst) => {
  const proj = newProj();
  const home = newHome();
  const opts = { proj, home };
  const first = personalFirst ? ["--user"] : [];
  const other = personalFirst ? [] : ["--user"];
  expect(runCli(["draft", "report", "--example", "npx toolfab run report --help", ...first], opts).status).toBe(0);
  const firstLive = personalFirst ? "report" : "scripts/use-only-toolfab-to-run/report";
  const approved = runCli(["approve", firstLive, ...first], opts);
  expect(approved.status, approved.stderr).toBe(0);
  const second = runCli(["draft", "report", "--example", "npx toolfab run report --help", ...other], opts);
  expect(second.status, second.stderr).toBe(0);
  const secondLive = personalFirst ? "scripts/use-only-toolfab-to-run/report" : "report";
  const preview = runCli(["approve", secondLive, ...other, "--dry-run"], opts);
  expect(preview.status, preview.stderr).toBe(0);
});
