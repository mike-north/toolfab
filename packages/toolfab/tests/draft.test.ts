/**
 * `toolfab draft` — scaffold a staged draft and its registry entry so an
 * agent never hand-writes registry JSON. It only ever writes the staging
 * file and a draft registry entry: nothing it produces is executable or
 * granted until a human runs `toolfab approve`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupTmpDirs, CLI, newHome, newProj, runCli, writeLive, writeProjectRegistry, writeUserRegistry, writeUserStaged } from "./helpers.js";

afterAll(cleanupTmpDirs);

/** Narrow parsed JSON to a record so assertions can read named fields. */
function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("expected an object");
  return Object.fromEntries(Object.entries(value));
}

/** Read a fixture registry from the state directory expected by the test. */
function registryOf(root: string, stateDir = join(root, ".claude", "toolfab")): { version: unknown; tools: Record<string, unknown>[] } {
  const parsed = asRecord(JSON.parse(readFileSync(join(stateDir, "registry.json"), "utf8")));
  const tools = Array.isArray(parsed["tools"]) ? parsed["tools"].map(asRecord) : [];
  return { version: parsed["version"], tools };
}

describe("toolfab draft", () => {
  it("creates the registry, a draft entry and a staged skeleton for a new project tool", () => {
    const proj = newProj();
    const r = runCli(
      [
        "draft",
        "pr-list",
        "--purpose",
        "List open pull requests in acme/widgets",
        "--args",
        "[--state open|closed]",
        "--scope",
        "repo:acme/widgets (read-only)",
        "--replaces",
        "gh pr list",
      ],
      { proj, home: newHome() },
    );
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    const reg = registryOf(proj);
    expect(reg.version).toBe(1);
    expect(reg.tools).toHaveLength(1);
    const entry = reg.tools[0] ?? {};
    expect(entry["name"]).toBe("pr-list");
    expect(entry["path"]).toBe("scripts/use-only-toolfab-to-run/pr-list");
    expect(entry["status"]).toBe("draft");
    expect(entry["purpose"]).toBe("List open pull requests in acme/widgets");
    expect(entry["args"]).toBe("[--state open|closed]");
    expect(entry["scope"]).toBe("repo:acme/widgets (read-only)");
    const staged = asRecord(entry["staged"]);
    expect(entry).not.toHaveProperty("replaces");
    expect(staged["replaces"]).toEqual(["gh pr list"]);
    expect(staged["path"]).toBe(".claude/toolfab/staging/pr-list");
    expect(String(staged["since"])).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    const script = readFileSync(join(proj, ".claude", "toolfab", "staging", "pr-list"), "utf8");
    expect(script.startsWith("#!/usr/bin/env bash\n")).toBe(true);
    expect(script).toContain("List open pull requests in acme/widgets");
    // Nothing live, nothing executable: drafting grants nothing.
    expect(existsSync(join(proj, "scripts", "use-only-toolfab-to-run", "pr-list"))).toBe(false);
    expect(existsSync(join(proj, ".claude", "settings.json"))).toBe(false);
    expect(statSync(join(proj, ".claude", "toolfab", "staging", "pr-list")).mode & 0o111).toBe(0);
    // Next steps name the real commands.
    expect(r.stdout).toContain("toolfab lint .claude/toolfab/staging/pr-list");
    expect(r.stdout).toContain("toolfab approve scripts/use-only-toolfab-to-run/pr-list --dry-run");
    expect(r.stdout).toContain("toolfab check");
  });

  it("never overwrites an existing staged script and keeps other registry entries", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{ name: "other", path: "scripts/agent-tools/other", status: "draft" }]);
    writeFileSync(join(proj, ".claude", "toolfab", "staging", "pr-list"), "#!/usr/bin/env bash\necho mine\n");
    const r = runCli(["draft", "pr-list", "--purpose", "List PRs", "--replaces", "gh pr list"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(readFileSync(join(proj, ".claude", "toolfab", "staging", "pr-list"), "utf8")).toBe(
      "#!/usr/bin/env bash\necho mine\n",
    );
    const names = registryOf(proj).tools.map((t) => t["name"]);
    expect(names).toEqual(["other", "pr-list"]);
    expect(r.stdout).toContain("kept the existing staged script");
  });

  it("warns when a new project draft immediately hides an approved personal tool", () => {
    const options = { proj: newProj(), home: newHome() };
    const name = "repo-report";
    const args = ["draft", name, "--replaces", "git status"];
    const personalDraft = runCli([...args, "--user"], options);
    expect(personalDraft.status, personalDraft.stderr).toBe(0);
    writeUserStaged(options.home, name, "#!/bin/bash\nprintf 'personal report\\n'\n");
    const approval = runCli(["approve", name, "--user"], options);
    expect(approval.status, approval.stderr).toBe(0);
    expect(runCli(["run", name], options).stdout).toBe("personal report\n");

    const projectDraft = runCli(args, options);
    expect(projectDraft.status, projectDraft.stderr).toBe(0);
    expect.soft(projectDraft.stdout).toContain('you have a personal tool named "repo-report"; in this project the new tool hides it.');
    expect(runCli(["run", name], options).status).toBe(126);
    expect(runCli(args, options).stdout).not.toContain("the new tool hides it");
  });

  it("re-running updates only the fields given and keeps the rest", () => {
    const proj = newProj();
    const home = newHome();
    runCli(["draft", "pr-list", "--purpose", "List PRs", "--replaces", "gh pr list"], { proj, home });
    const r = runCli(["draft", "pr-list", "--args", "<state>"], { proj, home });
    expect(r.status).toBe(0);
    const tools = registryOf(proj).tools;
    expect(tools).toHaveLength(1);
    expect(tools[0]?.["purpose"]).toBe("List PRs");
    expect(tools[0]?.["args"]).toBe("<state>");
    expect(tools[0]).not.toHaveProperty("replaces");
    expect(asRecord(tools[0]?.["staged"])["replaces"]).toEqual(["gh pr list"]);
  });

  it("stages a revision of an approved tool without touching its pin or status", () => {
    const proj = newProj();
    const sha = writeLive(proj, "pr-list", "#!/usr/bin/env bash\necho live\n");
    writeProjectRegistry(proj, [
      {
        name: "pr-list",
        path: "scripts/agent-tools/pr-list",
        status: "approved",
        approvedSha256: sha,
        permissionRule: "Bash(scripts/agent-tools/pr-list:*)",
      },
    ]);
    const r = runCli(["draft", "pr-list"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    const entry = registryOf(proj).tools[0] ?? {};
    expect(entry["status"]).toBe("approved");
    expect(entry["approvedSha256"]).toBe(sha);
    expect(asRecord(entry["staged"])["path"]).toBe(".claude/toolfab/staging/pr-list");
    // A revision starts from the live bytes, so the dry-run diff shows only the change.
    expect(readFileSync(join(proj, ".claude", "toolfab", "staging", "pr-list"), "utf8")).toBe(
      "#!/usr/bin/env bash\necho live\n",
    );
  });

  it("drafts a user-scope tool under XDG_CONFIG_HOME", () => {
    const proj = newProj();
    const home = newHome();
    const env = { XDG_CONFIG_HOME: join(home, "my-config") };
    const stateDir = join(env.XDG_CONFIG_HOME, "toolfab");
    const r = runCli(["draft", "whoami-gh", "--user", "--purpose", "Show the signed-in GitHub user", "--replaces", "gh auth"], { proj, home, env });
    expect(r.status).toBe(0);
    const entry = registryOf(home, stateDir).tools[0] ?? {};
    expect(entry["path"]).toBe("use-only-toolfab-to-run/whoami-gh");
    expect(asRecord(entry["staged"])["path"]).toBe("staging/whoami-gh");
    expect(existsSync(join(stateDir, "staging", "whoami-gh"))).toBe(true);
    expect(entry).not.toHaveProperty("replaces");
    expect(asRecord(entry["staged"])["replaces"]).toEqual(["gh auth"]);
    expect(existsSync(join(home, ".claude", "toolfab"))).toBe(false);
    expect(existsSync(join(proj, ".claude", "toolfab", "registry.json"))).toBe(false);
    expect(r.stdout).toContain("toolfab approve whoami-gh --user --dry-run");
  });

  it.each(["space config", "config&more", "owner's-config"])(
    "prints a shell-runnable lint command for the user directory %s",
    (configDir) => {
      const proj = newProj();
      const home = newHome();
      const xdg = join(home, configDir);
      const staged = join(xdg, "toolfab", "staging", "whoami-gh");
      const draft = runCli(["draft", "whoami-gh", "--user", "--replaces", "gh auth"], { proj, home, env: { XDG_CONFIG_HOME: xdg } });
      expect(draft.status, draft.stderr).toBe(0);
      const command = /^  2\. (toolfab lint .+)$/m.exec(draft.stdout)?.[1];
      if (!command) throw new Error("draft did not print a lint command");
      symlinkSync(CLI, join(proj, "toolfab"));
      const env = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: xdg, PATH: `${proj}${delimiter}${process.env["PATH"] ?? ""}` };
      const lint = () => spawnSync("/bin/sh", ["-c", command], { cwd: proj, env, encoding: "utf8" });

      writeFileSync(staged, "#!/bin/bash\nprintf 'hello\\n'\n");
      const valid = lint();
      expect(valid.status, valid.stderr).toBe(0);
      expect(valid.stdout).toContain("PASS");
      writeFileSync(staged, "");
      const empty = lint();
      expect(empty.status).toBe(1);
      expect(empty.stdout).toContain(`${staged} is empty`);
    },
  );

  it("rejects a bad name or a blank replacement prefix and writes nothing", () => {
    const proj = newProj();
    for (const args of [
      ["draft", "../evil"],
      ["draft", "Has Space"],
      ["draft", "ok-name", "--replaces", " "],
      ["draft"],
    ]) {
      const r = runCli(args, { proj, home: newHome() });
      expect(r.status).toBe(1);
      expect(r.stderr).toMatch(/Error:/);
    }
    expect(existsSync(join(proj, ".claude", "toolfab", "registry.json"))).toBe(false);
    expect(existsSync(join(proj, ".claude", "toolfab", "staging", "ok-name"))).toBe(false);
  });

  it("refuses to write into a registry that will not parse", () => {
    const proj = newProj();
    writeFileSync(join(proj, ".claude", "toolfab", "registry.json"), "{ not json");
    const r = runCli(["draft", "pr-list"], { proj, home: newHome() });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("does not parse");
    expect(readFileSync(join(proj, ".claude", "toolfab", "registry.json"), "utf8")).toBe("{ not json");
  });
});

it("puts the documented args in the skeleton's usage line", () => {
    const proj = newProj();
    runCli(["draft", "pr-comments", "--args", "<pr-number>", "--replaces", "gh pr view"], { proj, home: newHome() });
    expect(readFileSync(join(proj, ".claude", "toolfab", "staging", "pr-comments"), "utf8")).toContain(
      "usage: pr-comments <pr-number>",
    );
  });


describe("toolfab draft safety", () => {
  it.each(["project", "user"] as const)("updates the real draft when an approved record's edited field duplicates its name (%s)", (scope) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const user = scope === "user";
    const flags = user ? ["--user"] : [];
    const root = user ? home : proj;
    const state = user ? join(home, ".config", "toolfab") : join(proj, ".claude", "toolfab");
    const dir = user ? "use-only-toolfab-to-run" : "scripts/use-only-toolfab-to-run";
    const regPath = join(state, "registry.json");
    for (const args of [
      ["draft", "report", ...flags, "--replaces", "git status"],
      ["approve", `${dir}/report`, ...flags],
      ["draft", "other", ...flags, "--replaces", "git branch"],
    ]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace('"name": "report"', '"name": "other"'));
    const [reportBefore] = registryOf(root, state).tools;

    const result = runCli(["draft", "other", ...flags, "--replaces", "git log"], opts);
    expect(result.status, result.stderr).toBe(0);
    const entries = registryOf(root, state).tools;
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual(reportBefore);
    expect(entries[1]).toMatchObject({ name: "other", path: `${dir}/other`, status: "draft" });
    expect(entries[1]?.["staged"]).toMatchObject({ replaces: ["git log"] });
    const approved = runCli(["approve", `${dir}/other`, ...flags], opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect(registryOf(root, state).tools.map((tool) => tool["approvedName"])).toEqual(["report", "other"]);

    const peerFlags = user ? [] : ["--user"];
    const peer = runCli(["draft", "report", ...peerFlags, "--replaces", "git status"], opts);
    expect(peer.status, peer.stderr).toBe(0);
    const reserved = runCli(["draft", "report", ...flags, "--replaces", "git status"], opts);
    expect(reserved.status, reserved.stdout).toBe(1);
    expect(reserved.stderr).toContain(`toolfab revoke report${user ? " --user" : ""}`);
  });

  it("refuses to change an approved tool's live metadata", () => {
    const proj = newProj();
    const sha = writeLive(proj, "gh-pr-list", "#!/usr/bin/env bash\necho live\n");
    writeProjectRegistry(proj, [
      { name: "gh-pr-list", path: "scripts/agent-tools/gh-pr-list", status: "approved", approvedSha256: sha, replaces: ["gh pr list"], args: "" },
    ]);
    const before = readFileSync(join(proj, ".claude", "toolfab", "registry.json"), "utf8");
    const r = runCli(["draft", "gh-pr-list", "--args", "--evil"], { proj, home: newHome() });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("is approved");
    expect(readFileSync(join(proj, ".claude", "toolfab", "registry.json"), "utf8")).toBe(before);
    expect(existsSync(join(proj, ".claude", "toolfab", "staging", "gh-pr-list"))).toBe(false);
  });

  it("refuses a symlinked staging directory", () => {
    const proj = newProj();
    rmSync(join(proj, ".claude", "toolfab", "staging"), { recursive: true });
    symlinkSync(join(proj, "scripts", "agent-tools"), join(proj, ".claude", "toolfab", "staging"));
    const r = runCli(["draft", "x", "--replaces", "gh pr list"], { proj, home: newHome() });
    expect(r.status).toBe(1);
    expect(existsSync(join(proj, "scripts", "agent-tools", "x"))).toBe(false);
    expect(existsSync(join(proj, ".claude", "toolfab", "registry.json"))).toBe(false);
  });

  it.each([false, true])("lets draft and approve reuse a name held by an approval in the other scope (user draft: %s)", (userDraft) => {
    const proj = newProj();
    const home = newHome();
    const flags = userDraft ? ["--user"] : [];
    const draftArgs = ["draft", "foo", ...flags, "--replaces", "gh pr list"];
    const firstDraft = runCli(draftArgs, { proj, home });
    expect(firstDraft.status, firstDraft.stderr).toBe(0);
    const owner = { name: "changed-foo", path: "scripts/agent-tools/foo", status: "approved", permissionRule: "Bash(toolfab run foo:*)" };
    if (userDraft) writeProjectRegistry(proj, [owner]);
    else writeUserRegistry(home, [{ ...owner, path: "use-only-toolfab-to-run/foo" }]);
    const r = runCli(draftArgs, { proj, home });
    expect(r.status, r.stderr).toBe(0);
    const path = userDraft ? "foo" : "scripts/use-only-toolfab-to-run/foo";
    const approved = runCli(["approve", path, ...flags, "--dry-run"], { proj, home });
    expect(approved.status, approved.stderr).toBe(0);
  });

  it("lets a personal draft reuse the name of an approval quarantined in the home project registry", () => {
    const proj = newProj();
    const home = newHome();
    const name = "branch-report";
    mkdirSync(join(home, ".claude", "toolfab"), { recursive: true });
    writeProjectRegistry(home, [
      { name, path: `tools/${name}`, status: "approved", replaces: ["git status"] },
    ]);

    const drafted = runCli(["draft", name, "--user", "--replaces", "git branch"], { proj, home });
    expect(drafted.status, drafted.stderr).toBe(0);
    expect(registryOf(home, join(home, ".config", "toolfab")).tools).toEqual([
      expect.objectContaining({ name, status: "draft", path: `use-only-toolfab-to-run/${name}` }),
    ]);
  });

  it("refuses to create a personal draft over an invalid stored record of the same name", () => {
    const proj = newProj();
    const home = newHome();
    const name = "branch-report";
    const state = join(home, ".config", "toolfab");
    const regPath = join(state, "registry.json");
    writeUserRegistry(home, [{ name, path: name, status: "approved" }]);
    const before = readFileSync(regPath, "utf8");
    const opts = { proj, home };
    const drafted = runCli(["draft", name, "--user", "--replaces", "git status"], opts);

    expect.soft(drafted.status, drafted.stdout).toBe(1);
    expect.soft(drafted.stderr).toMatch(/path.*invalid|invalid path/);
    expect.soft(readFileSync(regPath, "utf8")).toBe(before);
    expect(existsSync(join(state, "staging", name))).toBe(false);
  });

  it("refuses to approve a valid personal draft beside an invalid stored record of the same name", () => {
    const proj = newProj();
    const home = newHome();
    const name = "branch-report";
    const path = `use-only-toolfab-to-run/${name}`;
    const state = join(home, ".config", "toolfab");
    const regPath = join(state, "registry.json");
    writeUserRegistry(home, [
      { name, path: name, status: "draft" },
      { name, path, status: "draft", replaces: ["git status"], staged: { path: `staging/${name}` } },
    ]);
    writeFileSync(join(state, "staging", name), "#!/bin/bash\nprintf 'ready\\n'\n");
    const before = readFileSync(regPath, "utf8");
    const opts = { proj, home };
    const refused = runCli(["approve", path, "--user"], opts);

    expect.soft(refused.status, refused.stdout).toBe(1);
    expect.soft(refused.stderr).toMatch(/path.*invalid|invalid path/);
    expect.soft(readFileSync(regPath, "utf8")).toBe(before);
    expect.soft(existsSync(join(state, path))).toBe(false);
    expect(runCli(["run", name], opts).status).toBe(126);
  });
});
