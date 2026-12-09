/**
 * `toolfab check "<command>"` — explain what the PreToolUse hook would do
 * with a command: whether the effective watchlist watches it, which tools'
 * covers match it, and whether it is redirected. Read-only.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  cleanupTmpDirs,
  newDraftTool,
  newHome,
  newProj,
  REPO_ROOT,
  runCli,
  writeLive,
  writeProjectRegistry,
  writeUserRegistry,
} from "./helpers.js";

afterAll(cleanupTmpDirs);

const PR_LIST = "(^|[|&;( ])gh(_\\w+)?\\s+pr\\s+list\\b";

/** The committed PreToolUse hook whose redirect step `check` describes. */
const HOOK = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab-check.mjs");

/** What the hook tells the agent to run instead of `command`, or null when it lets the command through. */
function hookRedirect(command: string, proj: string, home: string): string | null {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, CLAUDE_PROJECT_DIR: proj, CLAUDE_TOOLFAB_HOOK: undefined };
  const input = JSON.stringify({ tool_name: "Bash", hook_event_name: "PreToolUse", tool_input: { command } });
  const r = spawnSync(process.execPath, [HOOK], { input, env, encoding: "utf8" });
  if (r.error) throw r.error;
  return /Run `([^`]*)`/.exec(r.stdout)?.[1] ?? null;
}

/** What `check` says the hook would redirect `command` to, or null when it says the command passes through. */
function checkRedirect(command: string, proj: string, home: string): string | null {
  const r = runCli(["check", command], { proj, home });
  return /Result: the hook would redirect this command to `([^`]*)`/.exec(r.stdout)?.[1] ?? null;
}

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

  // A registry's `path` is normally written by toolfab itself, but operators
  // edit registries by hand. Whatever form the path takes, check must report
  // the redirect the hook actually performs, including when the hook ignores
  // the tool.
  describe.each([
    ["tools/foo"],
    ["./tools/foo"],
    ["foo"],
    [" tools/foo "],
    ["tools//foo"],
    ["tools/../tools/foo"],
    ["/opt/tools/foo"],
    ["tools"],
    ["tools/foo/"],
    ["tools/./foo"],
    ["./ tools/foo"],
  ])("with a hand-edited path %j", (path) => {
    it.each([["project"], ["user"]])("agrees with the hook for a %s tool", (scope) => {
      const proj = newProj();
      const home = newHome();
      watchInProject(proj, [PR_LIST]);
      const tool = { name: "foo", path, status: "approved", approvedSha256: "0".repeat(64), covers: [PR_LIST], args: "--open" };
      if (scope === "user") writeUserRegistry(home, [tool]);
      else writeProjectRegistry(proj, [tool]);
      const command = "gh pr list";
      expect(checkRedirect(command, proj, home)).toBe(hookRedirect(command, proj, home));
    });
  });

  it("warns when the hook ignores a personal tool because of its path", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeUserRegistry(home, [{ name: "foo", path: "foo", status: "approved", covers: [PR_LIST] }]);
    const r = runCli(["check", "gh pr list"], { proj, home });
    expect(r.stdout).toContain("No tool's covers match");
    expect(r.stdout).toMatch(/Warning: foo: .*"foo".*tools\/<name>/);
  });
});
