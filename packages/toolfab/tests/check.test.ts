/**
 * `toolfab check "<command>"` — explain what the PreToolUse hook would do
 * with a command: whether the effective watchlist watches it, which tools'
 * covers match it, and whether it is redirected. Read-only.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupTmpDirs, newDraftTool, newHome, newProj, runCli, writeLive, writeProjectRegistry, writeUserRegistry } from "./helpers.js";

afterAll(cleanupTmpDirs);

const PR_LIST = "(^|[|&;( ])gh(_\\w+)?\\s+pr\\s+list\\b";

/** Add project watchlist patterns the way an operator would. */
function watchInProject(proj: string, patterns: string[]): void {
  mkdirSync(join(proj, ".claude", "toolfab"), { recursive: true });
  writeFileSync(join(proj, ".claude", "toolfab", "config.json"), JSON.stringify({ watchlist: { add: patterns } }));
}

describe("toolfab check", () => {
  it("reports a watched command with no covering tool as passing through", () => {
    const r = runCli(["check", "curl https://example.com"], { proj: newProj(), home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Watched: yes");
    expect(r.stdout).toContain("shipped default");
    expect(r.stdout).toContain("No tool's covers match");
    expect(r.stdout).toMatch(/Result: .*normal permission flow/);
  });

  it("reports an unwatched command, and a covering draft, as not redirected", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{ ...newDraftTool("pr-list"), covers: [PR_LIST] }]);
    const r = runCli(["check", "gh pr list --state open"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Watched: no");
    expect(r.stdout).toContain("pr-list");
    expect(r.stdout).toContain("draft");
    expect(r.stdout).toContain("toolfab draft pr-list --watch");
  });

  it("explains that a watched command covered only by a draft redirects once approved", () => {
    const proj = newProj();
    watchInProject(proj, [PR_LIST]);
    writeProjectRegistry(proj, [{ ...newDraftTool("pr-list"), covers: [PR_LIST] }]);
    const r = runCli(["check", "gh pr list --state open"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Watched: yes");
    expect(r.stdout).toContain("project config");
    expect(r.stdout).toContain("once approved");
    expect(r.stdout).toContain("scripts/agent-tools/pr-list");
  });

  it("names the tool the hook would redirect to when an approved tool covers a watched command", () => {
    const proj = newProj();
    watchInProject(proj, [PR_LIST]);
    const sha = writeLive(proj, "pr-list", "#!/usr/bin/env bash\necho ok\n");
    writeProjectRegistry(proj, [
      {
        name: "pr-list",
        path: "scripts/agent-tools/pr-list",
        status: "approved",
        approvedSha256: sha,
        covers: [PR_LIST],
        args: "[--state open|closed]",
      },
    ]);
    const r = runCli(["check", "cd repo && gh pr list"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Result: .*redirect/i);
    expect(r.stdout).toContain("scripts/agent-tools/pr-list [--state open|closed]");
  });

  it("flags a covers pattern that is not a valid regular expression", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{ ...newDraftTool("pr-list"), covers: ["gh(unclosed"] }]);
    const r = runCli(["check", "gh pr list"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("not a valid regular expression");
  });

  it("requires exactly one command argument", () => {
    const r = runCli(["check"], { proj: newProj(), home: newHome() });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("expected exactly one");
  });

  it("in a session rooted at $HOME, reports user tools with the absolute path the hook prints", () => {
    const home = newHome();
    writeFileSync(join(home, ".claude", "toolfab", "config.json"), JSON.stringify({ watchlist: { add: [PR_LIST] } }));
    writeUserRegistry(home, [{ name: "foo", path: "tools/foo", status: "approved", covers: [PR_LIST] }]);
    const r = runCli(["check", "gh pr list"], { proj: home, home });
    expect(r.stdout).toContain("(user config)");
    expect(r.stdout).toContain(join(home, ".claude", "toolfab", "tools", "foo"));
    expect(r.stdout).toContain("foo (user, approved)");
  });

  it("ignores a personal tool hidden by a project tool of the same name, as the hook does", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeProjectRegistry(proj, [newDraftTool("foo")]);
    writeUserRegistry(home, [{ name: "foo", path: "tools/foo", status: "approved", covers: [PR_LIST] }]);
    const r = runCli(["check", "gh pr list"], { proj, home });
    expect(r.stdout).not.toContain("redirect this command");
    expect(r.stdout).toContain("No tool's covers match");
  });
});
