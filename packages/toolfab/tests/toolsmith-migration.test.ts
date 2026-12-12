/** Replay the project and personal migration steps in disposable registries. */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { cleanupTmpDirs, newHome, newProj, REPO_ROOT, runCli, writeUserStaged } from "./helpers.js";

afterAll(cleanupTmpDirs);

const GUIDE = readFileSync(join(REPO_ROOT, "docs/migrating-from-toolsmith.md"), "utf8");
const SCRIPT = "#!/bin/bash\nprintf 'migrated\\n'\n";

/** Git needs an index for the guide's git mv, even when the fixture has no commits. */
function projectGit(proj: string, ...args: string[]): void {
  const result = spawnSync("git", args, { cwd: proj, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
}

it("declares a prefix and approves a project draft moved from the old registry", () => {
  const proj = newProj();
  const opts = { proj, home: newHome() };
  const oldState = ".claude/toolsmith";
  const newState = ".claude/toolfab";
  const name = "branch-report";
  const path = "scripts/agent-tools/branch-report";
  const [_, steps] = GUIDE.split("## Project repositories");
  const projectSteps = steps ?? "";
  for (const command of [
    "git mv .claude/toolsmith/registry.json .claude/toolfab/registry.json",
    "toolfab draft <name> --replaces '<prefix>'",
    "toolfab approve <live-path> --dry-run",
    "toolfab approve <live-path>",
  ]) expect.soft(projectSteps).toContain(command);

  mkdirSync(join(proj, oldState, "staging"), { recursive: true });
  const draft = { name, path, status: "draft", covers: ["legacy"], staged: { path: `${oldState}/staging/${name}` } };
  const legacy = { version: 1, tools: [draft] };
  writeFileSync(join(proj, oldState, "registry.json"), JSON.stringify(legacy));
  writeFileSync(join(proj, draft.staged.path), SCRIPT);
  projectGit(proj, "init", "--quiet");
  projectGit(proj, "add", "-f", `${oldState}/registry.json`);
  projectGit(proj, "mv", `${oldState}/registry.json`, `${newState}/registry.json`);
  const stagedPath = `${newState}/staging/${name}`;
  renameSync(join(proj, draft.staged.path), join(proj, stagedPath));
  draft.staged.path = stagedPath;
  writeFileSync(join(proj, newState, "registry.json"), JSON.stringify(legacy));
  for (const args of [
    ["draft", name, "--replaces", "git branch"],
    ["approve", path, "--dry-run"],
    ["approve", path],
  ]) {
    const out = runCli(args, opts);
    expect(out.status, out.stderr).toBe(0);
  }
  expect(runCli(["verify"], opts).stdout).toContain(`OK       ${name}\t${path}`);
  expect(runCli(["run", name], opts).stdout).toBe("migrated\n");
});

it("declares a prefix before drafting and approving a personal tool", () => {
  const opts = { proj: newProj(), home: newHome() };
  const personalSteps = (GUIDE.split("## 2.")[1] ?? "").split("## 3.")[0];
  for (const command of [
    "toolfab draft <name> --user --replaces '<prefix>'",
    "toolfab approve <name> --user --dry-run",
    "toolfab approve <name> --user",
  ]) expect.soft(personalSteps).toContain(command);

  const name = "branch-report";
  const draft = runCli(["draft", name, "--user", "--replaces", "git branch"], opts);
  expect(draft.status, draft.stderr).toBe(0);
  writeUserStaged(opts.home, name, SCRIPT);
  for (const flags of [["--dry-run"], []]) {
    const approved = runCli(["approve", name, "--user", ...flags], opts);
    expect(approved.status, approved.stderr).toBe(0);
  }
  const verified = runCli(["verify", "--user"], opts);
  expect(verified.status, verified.stderr).toBe(0);
  expect(verified.stdout).toContain(`OK       ${name}\tuse-only-toolfab-to-run/${name}`);
  expect(runCli(["run", name], opts).stdout).toBe("migrated\n");
});

it("describes shared-grant retention in revoke help and the command references", () => {
  const help = runCli(["revoke", "--help"], { proj: newProj(), home: newHome() });
  expect(help.status, help.stderr).toBe(0);
  const docs = [
    "docs/cli.md", "README.md", "plugins/toolfab/commands/approve.md", "plugins/toolfab/commands/approve.toml",
    "plugins/toolfab/README.md", "plugins/toolfab/docs/architecture.md", "docs/toolfab/cli-surface.md",
  ].map((file) => readFileSync(join(REPO_ROOT, file), "utf8"));
  for (const text of [help.stdout, ...docs]) {
    expect.soft(text.replace(/\s+/g, " ")).toContain("unless another approved entry still uses it");
  }
});
