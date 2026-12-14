/**
 * `toolfab check "<command>"` — explain what the PreToolUse hook would do
 * with a command: whether the effective watchlist watches it, which tools'
 * covers match it, and whether it is redirected. Read-only.
 */
import { spawnSync } from "node:child_process";
import { linkSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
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
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: "", APPDATA: "", CLAUDE_PROJECT_DIR: proj, CLAUDE_TOOLFAB_HOOK: undefined };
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
  it("shows pending declarations from both scopes for drafts with the same name", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [{ name: "report", path: "scripts/agent-tools/report", status: "draft", staged: { path: ".claude/toolfab/staging/report", replaces: ["git status"] } }]);
    writeUserRegistry(home, [{ name: "report", path: "use-only-toolfab-to-run/report", status: "draft", staged: { path: "staging/report", replaces: ["git branch"] } }]);
    const result = runCli(["check", "git status"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("report (project): `git status`");
    expect(result.stdout).toContain("report (user): `git branch`");
    expect(result.stdout).not.toContain("would redirect");
  });
  it("keeps covers and the watchlist authoritative when a tool declares replaces", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, ["^git status$", "^git branch$"]);
    writeProjectRegistry(proj, [{
      name: "report", path: "scripts/agent-tools/report", status: "approved",
      covers: ["^git status$"], replaces: ["git branch"],
    }]);
    const registryText = readFileSync(join(proj, ".claude/toolfab/registry.json"), "utf8");
    const registry: unknown = JSON.parse(registryText);
    expect(registry).toMatchObject({ tools: [{ replaces: ["git branch"] }] });
    expect(hookRedirect("git status", proj, home)).not.toBeNull();
    expect(checkRedirect("git status", proj, home)).not.toBeNull();
    expect(hookRedirect("git branch", proj, home)).toBeNull();
    expect(checkRedirect("git branch", proj, home)).toBeNull();
  });

  it("uses the approved name in redirect guidance after an editable name changes", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeProjectRegistry(proj, [{
      name: "edited", approvedName: "report", path: "scripts/agent-tools/report", status: "approved",
      covers: [PR_LIST], permissionRule: "Bash(toolfab run report:*)",
    }]);
    expect(readFileSync(join(proj, ".claude/toolfab/registry.json"), "utf8")).toContain('"approvedName": "report"');
    expect(hookRedirect("gh pr list", proj, home)).toBe("toolfab run report <foo>");
    expect(checkRedirect("gh pr list", proj, home)).toBe("toolfab run report <foo>");
    const result = runCli(["check", "gh pr list"], { proj, home });
    expect(result.stdout).toContain("approved report tool");
    expect(result.stdout).toContain("report (project, approved)");
    expect(result.stdout).not.toContain("edited (project, approved)");
    expect(result.stderr).not.toContain("edited");
    expect(result.stderr).toContain("report (project)");
  });

  it("reports migration for a personal approval hidden by a project entry", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [{ name: "report", path: "scripts/agent-tools/report", status: "draft" }]);
    writeUserRegistry(home, [{ name: "report", path: "use-only-toolfab-to-run/report", status: "approved", covers: [PR_LIST] }]);
    const result = runCli(["check", "gh pr list"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stderr).toMatch(/warning: report \(user\):.*covers.*replaces/i);
    expect(result.stdout).not.toMatch(/warning: report \(user\):.*covers.*replaces/i);
    expect(result.stdout).not.toContain("user, approved");
  });

  it("prints one legacy notice and discovers valid home project entries only", () => {
    const home = newHome();
    watchInProject(home, [PR_LIST]);
    writeProjectRegistry(home, [
      { name: "old-user", path: "tools/old-user", status: "approved", covers: [PR_LIST] },
      { name: "local", path: "scripts/agent-tools/local", status: "approved", covers: [PR_LIST] },
    ]);
    const out = runCli(["check", "gh pr list"], { proj: home, home });
    expect(out.status).toBe(0);
    expect(out.stderr.trim().split("\n").filter((line) => /re-draft.*approv.*--user/i.test(line))).toHaveLength(1);
    expect(out.stderr).toMatch(/re-draft.*approv.*--user/i);
    expect(out.stdout).not.toContain("old-user");
    expect(out.stdout).toContain("local (project, approved)");
    expect(hookRedirect("gh pr list", home, home)).toBe("scripts/agent-tools/local <foo>");
  });

  it("reports the legacy registry once and continues using the configured user state", () => {
    const proj = newProj();
    const home = newHome();
    const configHome = join(home, "custom-config");
    const env = { XDG_CONFIG_HOME: configHome };
    const legacyDir = join(home, ".claude", "toolfab");
    const prior = runCli(["check", "gh pr list"], { proj, home, env });
    mkdirSync(legacyDir, { recursive: true });
    writeFileSync(join(legacyDir, "registry.json"), JSON.stringify({ version: 1, tools: [
      { name: "legacy-prs", path: "tools/legacy-prs", status: "approved", covers: [PR_LIST] },
    ] }));
    const result = runCli(["check", "gh pr list"], { proj, home, env });
    expect(result.status).toBe(prior.status);
    expect(result.status).toBe(0);
    const output = `${result.stdout}\n${result.stderr}`;
    const notices = output.split("\n").filter(line => line.includes(join(configHome, "toolfab")));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatch(/re-draft.*approv.*--user/i);
    expect(output).not.toContain("legacy-prs");
  });

  it("reports legacy config alone and still applies it to a project rooted at home", () => {
    const home = newHome();
    const configHome = join(home, "custom-config");
    const command = "printf legacy-watch";
    watchInProject(home, ["^printf legacy-watch$"]);

    const result = runCli(["check", command], { proj: home, home, env: { XDG_CONFIG_HOME: configHome } });
    expect(result.status).toBe(0);
    expect(result.stderr.trim().split("\n")).toHaveLength(1);
    expect(result.stderr).toContain(`Toolfab now reads user state from ${join(configHome, "toolfab")}.`);
    expect(result.stderr).toContain("Files left in ~/.claude/toolfab act as the home directory's project files.");
    expect(result.stderr).toMatch(/move.*re-draft.*approv.*--user/i);
    expect(result.stdout).toContain("Watched: yes");
  });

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
    writeFileSync(join(home, ".config", "toolfab", "config.json"), JSON.stringify({ watchlist: { add: [PR_LIST] } }));
    writeUserRegistry(home, [{ name: "foo", path: "use-only-toolfab-to-run/foo", status: "approved", covers: [PR_LIST] }]);
    const r = runCli(["check", "gh pr list"], { proj: home, home });
    expect(r.stdout).toContain("(user config)");
    expect(r.stdout).toContain(join(home, ".config", "toolfab", "use-only-toolfab-to-run", "foo"));
    expect(r.stdout).toContain("foo (user, approved)");
  });

  it("ignores a personal tool hidden by a project tool of the same name, as the hook does", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeProjectRegistry(proj, [newDraftTool("foo")]);
    writeUserRegistry(home, [{ name: "foo", path: "use-only-toolfab-to-run/foo", status: "approved", covers: [PR_LIST] }]);
    const r = runCli(["check", "gh pr list"], { proj, home });
    expect(r.stdout).not.toContain("redirect this command");
    expect(r.stdout).toContain("No tool's covers match");
  });

  // A registry's `path` is normally written by toolfab itself, but operators
  // edit registries by hand. Whatever form the path takes, check must report
  // the redirect the hook actually performs, including when the hook ignores
  // the tool.
  describe.each([
    ["use-only-toolfab-to-run/foo"],
    ["./use-only-toolfab-to-run/foo"],
    ["foo"],
    [" use-only-toolfab-to-run/foo "],
    ["use-only-toolfab-to-run//foo"],
    ["use-only-toolfab-to-run/../use-only-toolfab-to-run/foo"],
    ["/opt/use-only-toolfab-to-run/foo"],
    ["tools"],
    ["use-only-toolfab-to-run/foo/"],
    ["use-only-toolfab-to-run/./foo"],
    ["./ use-only-toolfab-to-run/foo"],
    ["./foo"],
    [".//use-only-toolfab-to-run/foo"],
    ["tools/foo"],
    ["use-only-toolfab-to-run"],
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

  it("prints toolfab run <name> for a tool approved with that rule, as the hook does", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeProjectRegistry(proj, [
      { name: "foo", path: "use-only-toolfab-to-run/foo", status: "approved", covers: [PR_LIST], args: "--open", permissionRule: "Bash(toolfab run foo:*)" },
    ]);
    expect(hookRedirect("gh pr list", proj, home)).toBe("toolfab run foo --open");
    expect(checkRedirect("gh pr list", proj, home)).toBe("toolfab run foo --open");
  });

  it("tells the agent to run a project tool by the path its allowlist rule names", () => {
    // approve writes Bash(<normalized path>:*), so a hand-edited ./tools/foo
    // must be printed as tools/foo or running it would still prompt.
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeProjectRegistry(proj, [{ name: "foo", path: "./tools/foo", status: "approved", covers: [PR_LIST], args: "--open" }]);
    expect(hookRedirect("gh pr list", proj, home)).toBe("tools/foo --open");
    expect(checkRedirect("gh pr list", proj, home)).toBe("tools/foo --open");
  });

  // Registry entries edited by hand can hold any JSON. The hook reads each
  // entry on its own, so check must too.
  describe.each([
    ["a junk entry beside a good tool", ["junk", 42, [], { name: "foo", path: "tools/foo", status: "approved", covers: [PR_LIST] }]],
    ["a tool whose path is not a string", [{ name: "foo", path: 42, status: "approved", covers: [PR_LIST] }]],
    ["a tool with no path", [{ name: "foo", status: "approved", covers: [PR_LIST] }]],
    ["a tool whose args are a list", [{ name: "foo", path: "tools/foo", status: "approved", covers: [PR_LIST], args: ["--open"] }]],
    ["a tool whose args are an object", [{ name: "foo", path: "tools/foo", status: "approved", covers: [PR_LIST], args: { open: true } }]],
    ["a tool whose args are a number", [{ name: "foo", path: "tools/foo", status: "approved", covers: [PR_LIST], args: 7 }]],
  ])("with %s", (_label, tools) => {
    it.each([["project"], ["user"]])("agrees with the hook for a %s registry", (scope) => {
      const proj = newProj();
      const home = newHome();
      watchInProject(proj, [PR_LIST]);
      const file = scope === "user" ? join(home, ".config", "toolfab", "registry.json") : join(proj, ".claude", "toolfab", "registry.json");
      writeFileSync(file, JSON.stringify({ version: 1, tools }));
      const command = "gh pr list";
      expect(checkRedirect(command, proj, home)).toBe(hookRedirect(command, proj, home));
    });
  });

  it("redirects to the good tool when another registry entry is junk", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeFileSync(
      join(proj, ".claude", "toolfab", "registry.json"),
      JSON.stringify({ version: 1, tools: ["junk", { name: "foo", path: "tools/foo", status: "approved", covers: [PR_LIST] }] }),
    );
    const r = runCli(["check", "gh pr list"], { proj, home });
    expect(r.stdout).toContain("redirect this command to `tools/foo`");
    expect(r.stdout).toMatch(/Warning: .*tools\[0\] is not a tool record/);
  });

  it("never prints non-string args as part of the runnable command", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeFileSync(
      join(proj, ".claude", "toolfab", "registry.json"),
      JSON.stringify({ version: 1, tools: [{ name: "foo", path: "tools/foo", status: "approved", covers: [PR_LIST], args: { open: true } }] }),
    );
    expect(hookRedirect("gh pr list", proj, home)).toBe("tools/foo");
  });

  it.each([['symlink', symlinkSync], ['hard link', linkSync]] as const)("reads the project config when the registry is shared by %s", (_kind, link) => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeFileSync(
      join(home, ".config", "toolfab", "registry.json"),
      JSON.stringify({ version: 1, tools: [{ name: "foo", path: "use-only-toolfab-to-run/foo", status: "approved", covers: [PR_LIST] }] }),
    );
    link(join(home, ".config", "toolfab", "registry.json"), join(proj, ".claude", "toolfab", "registry.json"));
    const command = "gh pr list";
    expect(hookRedirect(command, proj, home)).toBe(join(home, ".config", "toolfab", "use-only-toolfab-to-run", "foo"));
    expect(checkRedirect(command, proj, home)).toBe(hookRedirect(command, proj, home));
  });

  // After a pin mismatch the hook tells the operator which approve command
  // to run; it must name the tool the way approve finds it and grants it.
  it.each([
    ["project", "./scripts/agent-tools/mytool", "/toolfab:approve scripts/agent-tools/mytool`"],
    ["user", "./use-only-toolfab-to-run/mytool", "/toolfab:approve use-only-toolfab-to-run/mytool --user`"],
  ])("the re-approve hint for a %s tool written as %s names its normalized path", (scope, path, hint) => {
    const proj = newProj();
    const home = newHome();
    const tool = { name: "mytool", path, status: "approved", approvedSha256: "0".repeat(64) };
    let command: string;
    if (scope === "user") {
      mkdirSync(join(home, ".config", "toolfab", "use-only-toolfab-to-run"), { recursive: true });
      writeFileSync(join(home, ".config", "toolfab", "use-only-toolfab-to-run", "mytool"), "#!/bin/sh\n");
      writeFileSync(join(home, ".config", "toolfab", "registry.json"), JSON.stringify({ version: 1, tools: [tool] }));
      command = join(home, ".config", "toolfab", "use-only-toolfab-to-run", "mytool");
    } else {
      writeLive(proj, "mytool", "#!/bin/sh\n");
      writeFileSync(join(proj, ".claude", "toolfab", "registry.json"), JSON.stringify({ version: 1, tools: [tool] }));
      command = "scripts/agent-tools/mytool";
    }
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: "", APPDATA: "", CLAUDE_PROJECT_DIR: proj, CLAUDE_TOOLFAB_HOOK: undefined };
    const input = JSON.stringify({ tool_name: "Bash", hook_event_name: "PreToolUse", tool_input: { command } });
    const r = spawnSync(process.execPath, [HOOK], { input, env, encoding: "utf8" });
    expect(r.stdout).toContain(hint);
  });

  it("warns when the hook ignores a personal tool because of its path", () => {
    const proj = newProj();
    const home = newHome();
    watchInProject(proj, [PR_LIST]);
    writeUserRegistry(home, [{ name: "foo", path: "foo", status: "approved", covers: [PR_LIST] }]);
    const r = runCli(["check", "gh pr list"], { proj, home });
    expect(r.stdout).toContain("No tool's covers match");
    expect(r.stdout).toMatch(/Warning: foo: .*"foo".*use-only-toolfab-to-run\/<name>/);
  });
});
