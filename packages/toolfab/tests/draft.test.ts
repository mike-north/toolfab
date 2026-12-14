/**
 * `toolfab draft` — scaffold a staged draft and its registry entry so an
 * agent never hand-writes registry JSON. It only ever writes the staging
 * file and a draft registry entry: nothing it produces is executable or
 * granted until a human runs `toolfab approve`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupTmpDirs, CLI, newHome, newProj, runCli, writeLive, writeProjectRegistry, writeUserRegistry } from "./helpers.js";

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
        "pr-list", "--example", "npx toolfab run pr-list --help",
        "--purpose",
        "List open pull requests in acme/widgets",
        "--args",
        "[--state open|closed]",
        "--scope",
        "repo:acme/widgets (read-only)",
        "--covers",
        "(^|[|&;( ])gh(_\\w+)?\\s+pr\\s+list\\b",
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
    expect(entry["covers"]).toEqual(["(^|[|&;( ])gh(_\\w+)?\\s+pr\\s+list\\b"]);
    const staged = asRecord(entry["staged"]);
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
    expect(r.stdout).toContain(`toolfab lint ${join(proj, ".claude", "toolfab", "staging", "pr-list")}`);
    expect(r.stdout).toContain("toolfab approve scripts/use-only-toolfab-to-run/pr-list --dry-run");
    expect(r.stdout).toContain("Use the check command");
  });

  it("never overwrites an existing staged script and keeps other registry entries", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{ name: "other", path: "scripts/agent-tools/other", status: "draft" }]);
    writeFileSync(join(proj, ".claude", "toolfab", "staging", "pr-list"), "#!/usr/bin/env bash\necho mine\n");
    const r = runCli(["draft", "pr-list", "--example", "npx toolfab run pr-list --help", "--purpose", "List PRs"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(readFileSync(join(proj, ".claude", "toolfab", "staging", "pr-list"), "utf8")).toBe(
      "#!/usr/bin/env bash\necho mine\n",
    );
    const names = registryOf(proj).tools.map((t) => t["name"]);
    expect(names).toEqual(["other", "pr-list"]);
    expect(r.stdout).toContain("kept the existing staged script");
  });

  it("keeps a renamed draft and refuses approval when a new draft shares its live path", () => {
    const proj = newProj();
    const opts = { proj, home: newHome() };
    const registry = join(proj, ".claude/toolfab/registry.json");
    const staged = join(proj, ".claude/toolfab/staging/report");
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help", "--purpose", "daily summary"], opts).status).toBe(0);
    const original = readFileSync(staged, "utf8");
    writeFileSync(registry, readFileSync(registry, "utf8").replace('"name": "report"', '"name": "daily-report"'));
    const draft = runCli(["draft", "report", "--example", "npx toolfab run report --help", "--purpose", "monthly summary"], opts);
    expect(draft.status, draft.stderr).toBe(0);
    const tools = registryOf(proj).tools;
    expect(tools).toHaveLength(2);
    expect(tools[0]).toMatchObject({ name: "daily-report", purpose: "daily summary" });
    expect(tools[1]).toMatchObject({ name: "report", purpose: "monthly summary" });
    expect(readFileSync(staged, "utf8")).toBe(original);
    const preview = runCli(["approve", "scripts/use-only-toolfab-to-run/report", "--dry-run"], opts);
    expect(preview.status).toBe(1);
    expect(preview.stderr).toMatch(/more than one registry entry.*path/i);
  });

  it("re-running updates only the fields given and keeps the rest", () => {
    const proj = newProj();
    const home = newHome();
    runCli(["draft", "pr-list", "--example", "npx toolfab run pr-list --help", "--purpose", "List PRs", "--covers", "gh\\s+pr\\s+list"], { proj, home });
    const r = runCli(["draft", "pr-list", "--example", "npx toolfab run pr-list --help", "--args", "<state>"], { proj, home });
    expect(r.status).toBe(0);
    const tools = registryOf(proj).tools;
    expect(tools).toHaveLength(1);
    expect(tools[0]?.["purpose"]).toBe("List PRs");
    expect(tools[0]?.["args"]).toBe("<state>");
    expect(tools[0]?.["covers"]).toEqual(["gh\\s+pr\\s+list"]);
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

  it("drafts a user-scope tool and watchlist under XDG_CONFIG_HOME", () => {
    const proj = newProj();
    const home = newHome();
    const env = { XDG_CONFIG_HOME: join(home, "my-config") };
    const stateDir = join(env.XDG_CONFIG_HOME, "toolfab");
    const r = runCli(["draft", "whoami-gh", "--example", "npx toolfab run whoami-gh --help", "--user", "--purpose", "Show the signed-in GitHub user", "--watch", "^gh auth"], { proj, home, env });
    expect(r.status).toBe(0);
    const entry = registryOf(home, stateDir).tools[0] ?? {};
    expect(entry["path"]).toBe("use-only-toolfab-to-run/whoami-gh");
    expect(asRecord(entry["staged"])["path"]).toBe("staging/whoami-gh");
    expect(existsSync(join(stateDir, "staging", "whoami-gh"))).toBe(true);
    expect(JSON.parse(readFileSync(join(stateDir, "config.json"), "utf8"))).toEqual({ watchlist: { add: ["^gh auth"] } });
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
      const draft = runCli(["draft", "whoami-gh", "--example", "npx toolfab run whoami-gh --help", "--user"], { proj, home, env: { XDG_CONFIG_HOME: xdg } });
      expect(draft.status, draft.stderr).toBe(0);
      const command = /^(`{3,})sh\n(npx toolfab lint .+)\n\1$/m.exec(draft.stdout)?.[2];
      if (!command) throw new Error("draft did not print a lint command");
      mkdirSync(join(proj, "node_modules", ".bin"), { recursive: true });
      symlinkSync(CLI, join(proj, "node_modules", ".bin", "toolfab"));
      const env = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: xdg, PATH: `${proj}${delimiter}${process.env["PATH"] ?? ""}`, npm_config_offline: "true" };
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

  it("rejects a bad name or an invalid covers pattern and writes nothing", () => {
    const proj = newProj();
    for (const args of [
      ["draft", "../evil"],
      ["draft", "Has Space"],
      ["draft", "ok-name", "--example", "npx toolfab run ok-name --help", "--covers", "gh(unclosed"],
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
    const r = runCli(["draft", "pr-list", "--example", "npx toolfab run pr-list --help"], { proj, home: newHome() });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("does not parse");
    expect(readFileSync(join(proj, ".claude", "toolfab", "registry.json"), "utf8")).toBe("{ not json");
  });
});

describe("toolfab draft --watch", () => {
  it("adds watchlist patterns to the project config, keeping what is there", () => {
    const proj = newProj();
    writeFileSync(
      join(proj, ".claude", "toolfab", "config.json"),
      JSON.stringify({ other: true, watchlist: { add: ["kept"], remove: ["x"] } }),
    );
    const r = runCli(["draft", "pr-titles", "--example", "npx toolfab run pr-titles --help", "--covers", "gh\\s+pr\\s+list", "--watch", "gh\\s+pr\\s+list"], {
      proj,
      home: newHome(),
    });
    expect(r.status).toBe(0);
    const config = asRecord(JSON.parse(readFileSync(join(proj, ".claude", "toolfab", "config.json"), "utf8")));
    expect(config["other"]).toBe(true);
    expect(asRecord(config["watchlist"])).toEqual({ add: ["kept", "gh\\s+pr\\s+list"], remove: ["x"] });
    const check = runCli(["check", "gh pr list"], { proj, home: newHome() });
    expect(check.stdout).toContain("Watched: yes");
    expect(check.stdout).toContain("once approved");
  });

  it("puts the documented args in the skeleton's usage line", () => {
    const proj = newProj();
    runCli(["draft", "pr-comments", "--example", "npx toolfab run pr-comments --help", "--args", "<pr-number>"], { proj, home: newHome() });
    expect(readFileSync(join(proj, ".claude", "toolfab", "staging", "pr-comments"), "utf8")).toContain(
      "usage: pr-comments <pr-number>",
    );
  });

  it("tells the author how to watch an unwatched command that a tool covers", () => {
    const proj = newProj();
    runCli(["draft", "pr-titles", "--example", "npx toolfab run pr-titles --help", "--covers", "gh\\s+pr\\s+list"], { proj, home: newHome() });
    const r = runCli(["check", "gh pr list"], { proj, home: newHome() });
    expect(r.stdout).toContain("Watched: no");
    expect(r.stdout).toContain("npx toolfab draft pr-titles --watch 'gh\\s+pr\\s+list'");
  });

  it.each([{ flags: [] }, { flags: ["--covers", "^git status$"] }])("guides authors to configure coverage and watching ($flags)", ({ flags }) => {
    const proj = newProj();
    const home = newHome();
    const result = runCli(["draft", "report", "--example", "npx toolfab run report --help", ...flags], { proj, home });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(flags.length ? 'Watched: yes' : "--covers");
    expect(result.stdout).toContain("--watch");
    expect(result.stdout).toContain("npx toolfab check");
    expect(result.stdout).toContain("npx toolfab draft report");
    expect(result.stdout).toContain("npx toolfab approve scripts/use-only-toolfab-to-run/report --dry-run");
  });

  it("offers npx guidance for a revision while the approved version remains live", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    expect(runCli(["draft", "report", "--example", "npx toolfab run report --help"], opts).status).toBe(0);
    expect(runCli(["approve", "scripts/use-only-toolfab-to-run/report"], opts).status).toBe(0);
    const revision = runCli(["draft", "report", "--replaces", "git status"], opts);
    expect(revision.status, revision.stderr).toBe(0);
    expect(revision.stdout).toMatch(/approved.*remains live/i);
    expect(revision.stdout).not.toMatch(/nothing is live/i);
    expect(revision.stdout).toContain("npx toolfab lint");
    expect(revision.stdout).toContain("npx toolfab approve scripts/use-only-toolfab-to-run/report --dry-run");
    expect(runCli(["check", "git status"], opts).stdout).toContain("Pending replaces");
  });
});

describe("toolfab draft safety", () => {
  it("refuses to change an approved tool's live metadata", () => {
    const proj = newProj();
    const sha = writeLive(proj, "gh-pr-list", "#!/usr/bin/env bash\necho live\n");
    writeProjectRegistry(proj, [
      { name: "gh-pr-list", path: "scripts/agent-tools/gh-pr-list", status: "approved", approvedSha256: sha, covers: ["gh\\s+pr\\s+list"], args: "" },
    ]);
    const before = readFileSync(join(proj, ".claude", "toolfab", "registry.json"), "utf8");
    const r = runCli(["draft", "gh-pr-list", "--example", "npx toolfab run gh-pr-list --help", "--covers", "^git ", "--args", "--evil"], { proj, home: newHome() });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("is approved");
    expect(readFileSync(join(proj, ".claude", "toolfab", "registry.json"), "utf8")).toBe(before);
    expect(existsSync(join(proj, ".claude", "toolfab", "staging", "gh-pr-list"))).toBe(false);
  });

  it("refuses a symlinked staging directory", () => {
    const proj = newProj();
    rmSync(join(proj, ".claude", "toolfab", "staging"), { recursive: true });
    symlinkSync(join(proj, "scripts", "agent-tools"), join(proj, ".claude", "toolfab", "staging"));
    const r = runCli(["draft", "x", "--example", "npx toolfab run x --help"], { proj, home: newHome() });
    expect(r.status).toBe(1);
    expect(existsSync(join(proj, "scripts", "agent-tools", "x"))).toBe(false);
    expect(existsSync(join(proj, ".claude", "toolfab", "registry.json"))).toBe(false);
  });

  it("refuses to replace a symlinked or malformed config", () => {
    const proj = newProj();
    const shared = join(proj, "shared.json");
    writeFileSync(shared, "{}");
    symlinkSync(shared, join(proj, ".claude", "toolfab", "config.json"));
    const r1 = runCli(["draft", "x", "--example", "npx toolfab run x --help", "--watch", "a"], { proj, home: newHome() });
    expect(r1.status).toBe(1);
    expect(lstatSync(join(proj, ".claude", "toolfab", "config.json")).isSymbolicLink()).toBe(true);
    const proj2 = newProj();
    writeFileSync(join(proj2, ".claude", "toolfab", "config.json"), JSON.stringify({ watchlist: { add: "oops" } }));
    const r2 = runCli(["draft", "x", "--example", "npx toolfab run x --help", "--watch", "a"], { proj: proj2, home: newHome() });
    expect(r2.status).toBe(1);
    expect(r2.stderr).toContain("not an array");
  });

  it("notes when a project draft hides a personal tool of the same name", () => {
    const proj = newProj();
    const home = newHome();
    writeUserRegistry(home, [{ name: "foo", path: "tools/foo", status: "approved" }]);
    const r = runCli(["draft", "foo", "--example", "npx toolfab run foo --help"], { proj, home });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("personal tool named \"foo\"");
  });
});
