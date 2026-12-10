/**
 * Approved replacement prefixes drive the CLI explanation and the installed
 * policy surfaces. Fixtures only write to disposable project and home paths.
 *
 * @see https://learn.chatgpt.com/docs/agent-configuration/rules#create-a-rules-file
 * @see https://code.claude.com/docs/en/auto-mode-config#override-the-block-and-allow-rules
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { _isPlainObject, _readRegistry } from "../src/lib/registry.js";
import { _isArray } from "../src/lib/validation.js";
import { cleanupTmpDirs, makeTmpDir, newHome, newProj, REPO_ROOT, runCli, writeLive } from "./helpers.js";

afterAll(cleanupTmpDirs);

const TOOL = "pr-details";
const LIVE = `scripts/use-only-toolfab-to-run/${TOOL}`;
const REPLACES = ["gh pr view", "gh pr checks * --required", "gh api repos/*/pulls/*/comments"];
const GATE = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab-gate.sh");
const CURSOR_SHIM = join(REPO_ROOT, "plugins", "toolfab", "hooks", "cursor-shim.mjs");

/** Exercise the installed gate with the host's payload and project context. */
function pre(host: "claude" | "cursor" | "codex", command: string, proj: string, home: string, gate = GATE, cwd = proj): string {
  const cursor = host === "cursor";
  const result = spawnSync(cursor ? process.execPath : "bash", cursor
    ? [CURSOR_SHIM, "preToolUse", "--", `bash "${gate}"`]
    : [gate], {
    input: JSON.stringify({
      hook_event_name: cursor ? "preToolUse" : "PreToolUse",
      tool_name: cursor ? "Shell" : "Bash",
      tool_input: { command },
      cwd,
      ...(host === "codex" ? { turn_id: "codex-turn" } : {}),
    }),
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: host === "codex" ? undefined : proj,
      CURSOR_PROJECT_DIR: cursor ? proj : undefined,
      CURSOR_PLUGIN_ROOT: undefined,
      CLAUDE_TOOLFAB_HOOK: undefined,
      CODEX_HOME: host === "codex" ? join(home, ".codex") : undefined,
      HOME: home,
      XDG_CONFIG_HOME: "",
    },
    encoding: "utf8",
  });
  expect(result.status, result.stdout + result.stderr).toBe(0);
  return result.stdout;
}

/** Register a fixture without relying on draft or approve for matcher tests. */
function registry(proj: string, tools: readonly object[]): void {
  writeFileSync(join(proj, ".claude/toolfab/registry.json"), JSON.stringify({ version: 1, tools }));
}

describe("replacement prefixes", () => {
  it("keeps project replacements scoped to the session directory without a host project binding", () => {
    const proj = newProj();
    const home = newHome();
    const cwd = join(proj, "packages/app");
    mkdirSync(join(proj, ".git"));
    mkdirSync(cwd, { recursive: true });
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: REPLACES }]);

    expect(pre("codex", "gh pr view", proj, home)).toContain('"permissionDecision":"deny"');
    const hook = pre("codex", "gh pr view", proj, home, GATE, cwd);
    const cli = runCli(["check", "gh pr view"], { cwd, home, env: { CLAUDE_PROJECT_DIR: undefined } });
    expect(cli.status, cli.stderr).toBe(0);
    expect.soft(hook).toBe("");
    expect.soft(cli.stdout).not.toContain("would redirect");
  });

  it("gives Cursor a project-relative path even when the session is in a subdirectory", () => {
    const proj = newProj();
    const home = newHome();
    const cwd = join(proj, "packages/app");
    mkdirSync(cwd, { recursive: true });
    mkdirSync(dirname(join(proj, LIVE)), { recursive: true });
    writeFileSync(join(proj, LIVE), "#!/bin/bash\nexit 0\n", { mode: 0o755 });
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: REPLACES }]);

    const hook = pre("cursor", "gh pr view", proj, home, GATE, cwd);
    expect(hook).toContain('"permission":"deny"');
    expect(hook).toContain(`Run \`${LIVE}\``);
    expect(spawnSync("bash", ["-c", LIVE], { cwd: proj }).status).toBe(0);
    expect(spawnSync("bash", ["-c", LIVE], { cwd }).status).toBe(127);
  });

  it.each([
    ["gh pr view", true],
    ["gh pr view 42 --json title", true],
    ["env -i gh 'pr' vi\\ew 42", true],
    ["printf hi | gh pr view", true],
    ["gh pr checks 42 --required", true],
    ["gh pr checks 42 43 --required", false],
    ["gh pr checks '42 43' --required", false],
    ["gh pr checks '' --required", false],
    ["gh pr checks --required", false],
    ["gh api 'repos/acme/widgets/pulls/42/comments' --paginate", true],
    ["gh api repos/acme/widgets/pulls/42/reviews", false],
    ["gh pr viewer", false],
    ["printf '%s' 'gh pr view'; gh pr list", false],
  ])("explains the same match the hook makes for %s", (command, matched) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: REPLACES }]);
    const result = runCli(["check", command], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout.includes("would redirect")).toBe(matched);
    expect(pre("claude", command, proj, home).includes("permissionDecision")).toBe(matched);
  });

  it.each([
    ["claude", "permissionDecision", "toolfab run pr-details"],
    ["cursor", "permission", LIVE],
    ["codex", "permissionDecision", LIVE],
  ] as const)("denies in %s with the host's runnable advice", (host, decision, advice) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{
      name: TOOL, path: LIVE, permissionRule: "Bash(toolfab run pr-details:*)", status: "approved", replaces: REPLACES,
    }]);
    const output = pre(host, "gh pr checks 42 --required", proj, home);
    expect(output).toContain(`"${decision}":"deny"`);
    expect(output).toContain(`Run \`${advice}\``);
  });

  it.each([
    ["claude", "missing"], ["cursor", "missing"], ["codex", "missing"],
    ["claude", "unloadable"], ["cursor", "unloadable"], ["codex", "unloadable"],
    ["claude", "incompatible"], ["cursor", "incompatible"], ["codex", "incompatible"],
  ] as const)("lets shell calls through in %s when the parser is %s", (host, asset) => {
    const proj = newProj();
    const home = newHome();
    const scripts = makeTmpDir("toolfab-parser-failure-");
    const gate = join(scripts, "toolfab-gate.sh");
    copyFileSync(GATE, gate);
    copyFileSync(join(REPO_ROOT, "plugins/toolfab/scripts/toolfab-check.mjs"), join(scripts, "toolfab-check.mjs"));
    if (asset === "unloadable") writeFileSync(join(scripts, "sh-ast.wasm"), "broken parser");
    // Valid WebAssembly can still fail during Go initialization if it has no parser ABI.
    if (asset === "incompatible") writeFileSync(join(scripts, "sh-ast.wasm"), Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: REPLACES }]);

    for (const command of ["echo unrelated", "gh pr view"]) {
      const output = pre(host, command, proj, home, gate);
      expect(output).toBe(host === "cursor" ? '{"permission":"allow"}' : "");
    }
  });

  it("warns once per older approved tool and ignores old patterns while keeping its executable usable", () => {
    const proj = newProj();
    const home = newHome();
    const hash = writeLive(proj, TOOL, "#!/bin/bash\nprintf 'ok\\n'\n");
    registry(proj, [
      { name: TOOL, path: `scripts/agent-tools/${TOOL}`, status: "approved", approvedSha256: hash, covers: ["gh pr view"] },
      { name: "other-tool", path: "scripts/agent-tools/other-tool", status: "approved" },
    ]);
    const result = runCli(["check", "gh pr view"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("normal permission flow");
    const notices = (result.stdout + result.stderr).split("\n").filter((line) => line.includes("re-draft"));
    expect(notices).toHaveLength(2);
    expect(notices.find((line) => line.includes(TOOL))).toMatch(/replaces.*re-draft.*covers.*ignored/i);
    expect(notices.find((line) => line.includes("other-tool"))).toMatch(/replaces.*re-draft/i);
    expect(pre("claude", "gh pr view", proj, home)).toBe("");
    expect(pre("claude", `scripts/agent-tools/${TOOL}`, proj, home)).toBe("");
  });

  it("requires a prefix for a new draft and stages changed prefixes until re-approval", () => {
    const proj = newProj();
    const home = newHome();
    expect(runCli(["draft", TOOL], { proj, home }).stderr).toContain("--replaces");
    const hash = writeLive(proj, TOOL, "#!/bin/bash\nprintf 'ok\\n'\n");
    const path = `scripts/agent-tools/${TOOL}`;
    registry(proj, [{ name: TOOL, path, status: "approved", approvedSha256: hash, replaces: ["gh pr diff"] }]);
    const draft = runCli(["draft", TOOL, "--replaces", "gh pr view"], { proj, home });
    expect(draft.status, draft.stderr).toBe(0);
    expect(pre("claude", "gh pr diff", proj, home)).toContain("pr-details");
    expect(pre("claude", "gh pr view", proj, home)).toBe("");
    const approved = runCli(["approve", path], { proj, home });
    expect(approved.status, approved.stderr).toBe(0);
    expect(pre("claude", "gh pr diff", proj, home)).toBe("");
    expect(pre("claude", "gh pr view", proj, home)).toContain("pr-details");
  });
});

describe("replacement prefixes inside wrappers", () => {
  it.each([
    ["sudo env -i git status", "sudo env -i git status --short"],
    ["env -i git status", "sudo env -i git status --short"],
    ["git status", "sudo env -i git status --short"],
    ["git status", "sudo env -i LABEL=ci git status"],
    ["env -i", 'sudo env -i LABEL="$VALUE" git status'],
    ["git status", "command -- git status"],
    ["nohup git status", "nice -n 5 nohup git status"],
    ["git status", "time -p nice -n 5 nohup git status"],
    ["env -S", "sudo env -S 'git status'"],
  ])("matches %s in %s", (prefix, command) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: [prefix] }]);

    const result = runCli(["check", command], { proj, home });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`would redirect this command to \`${LIVE}\``);
    expect(pre("claude", command, proj, home)).toContain(`Run \`${LIVE}\``);
  });

  it.each([
    ["git", "command -v git"],
    ["-S", "sudo env -S 'git status'"],
    ["-c", "sudo bash -c 'git status'"],
  ])("does not treat %s as an invocation in %s", (prefix, command) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: [prefix] }]);

    expect(pre("claude", command, proj, home)).toBe("");
  });
});

describe("replacement matching limits", () => {
  it.each([
    ["an xargs target", "printf '%s\\n' --short | xargs git status"],
    ["a bash -c payload", "bash -c 'git status'"],
    ["an sh -c payload", "sh -c 'git status'"],
    ["a zsh -c payload", "zsh -c 'git status'"],
    ["a sudo long option", "sudo --non-interactive git status"],
    ["a Zsh noglob wrapper", "noglob git status"],
    ["a stdbuf target", "stdbuf -oL git status"],
    ["an env -S payload", "env -S 'git status'"],
    ["any command in a line with Bash-incompatible syntax", "git status; print -l *.ts(N)"],
  ])("does not match %s", (_description, command) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: ["git status"] }]);

    const result = runCli(["check", command], { proj, home });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("passes through to the normal permission flow");
    expect(pre("claude", command, proj, home)).toBe("");
  });

  it("keeps a personal Codex rule active when the hook uses a same-named project tool", () => {
    const proj = newProj();
    const home = newHome();
    const tools = [
      [["--user"], TOOL, "git status"],
      [[], LIVE, "git log"],
    ] as const;
    for (const [flags, , prefix] of tools) {
      const draft = runCli(["draft", TOOL, ...flags, "--replaces", prefix], { proj, home });
      expect(draft.status, draft.stderr).toBe(0);
    }
    for (const [flags, target] of tools) {
      const approved = runCli(["approve", target, ...flags], { proj, home });
      expect(approved.status, approved.stderr).toBe(0);
    }

    const personalRules = join(home, ".codex/rules", `toolfab-user-${TOOL}.rules`);
    expect(readFileSync(personalRules, "utf8")).toContain('prefix_rule(pattern = ["git","status"], decision = "forbidden",');
    expect(pre("codex", "git status", proj, home)).toBe("");
    expect(pre("codex", "git log", proj, home)).toContain(`Run \`${LIVE}\``);
  });
});

describe("function call sites", () => {
  it.each([
    ["show_status() { git status; }; declare -f show_status", false],
    ["show_status() { git status; }; display() { show_status; }; declare -f display", false],
    ["show_status() { git status; }; command show_status", false],
    ["show_status() { git status; }; show_status", true],
    ["show_status() { git status; }; display() { show_status; }; display", true],
    ["f() { git status; }; f() { printf hi; }; f", true],
  ])("checks only reachable function bodies in %s", (command, denied) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: ["git status"] }]);

    const result = runCli(["check", command], { proj, home });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.includes("would redirect")).toBe(denied);
    expect(pre("claude", command, proj, home).includes('"permissionDecision":"deny"')).toBe(denied);
  });
});

describe("replacement policy lifecycle", () => {
  it("refuses draft and approve after an approved name is edited, and revokes using the issued artifacts", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const original = "shared-name";
    const renamed = "first-tool";
    const live = `scripts/use-only-toolfab-to-run/${original}`;
    const regPath = join(proj, ".claude/toolfab/registry.json");
    const settings = join(proj, ".claude/settings.json");
    const rules = join(proj, ".codex/rules", `toolfab-project-${original}.rules`);
    expect(runCli(["draft", original, "--replaces", "git status"], opts).status).toBe(0);
    expect(runCli(["approve", live], opts).status).toBe(0);
    expect(runCli(["draft", original, "--replaces", "git branch"], opts).status).toBe(0);
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace(`"name": "${original}"`, `"name": "${renamed}"`));
    const paths = [regPath, settings, rules, join(proj, live)];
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
    expect(existsSync(rules)).toBe(false);
    expect(readFileSync(settings, "utf8")).not.toContain(original);
  });

  it("preserves an approved personal grant when revoking a renamed home-project tool", () => {
    const home = newHome();
    const opts = { proj: home, home };
    const name = "shared-name";
    const live = `scripts/use-only-toolfab-to-run/${name}`;
    const projectRegistry = join(home, ".claude/toolfab/registry.json");
    const userRegistry = join(home, ".config/toolfab/registry.json");
    const settings = join(home, ".claude/settings.json");
    const userRules = join(home, ".codex/rules", `toolfab-user-${name}.rules`);
    // Both drafts predate either approval, as in an existing shared settings file.
    expect(runCli(["draft", name, "--replaces", "git status"], opts).status).toBe(0);
    expect(runCli(["draft", name, "--user", "--replaces", "git log"], opts).status).toBe(0);
    expect(runCli(["approve", live], opts).status).toBe(0);
    writeFileSync(projectRegistry, readFileSync(projectRegistry, "utf8").replace(`"name": "${name}"`, '"name": "first-tool"'));
    expect(runCli(["approve", name, "--user"], opts).status).toBe(0);
    const before = [settings, userRegistry, userRules].map((path) => readFileSync(path, "utf8"));
    expect(before[0]).toContain(`Bash(toolfab run ${name}:*)`);

    const revoked = runCli(["revoke", live], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect([settings, userRegistry, userRules].map((path) => readFileSync(path, "utf8"))).toEqual(before);
    expect(_readRegistry(projectRegistry)?.tools[0]?.status).toBe("retired");
    expect(existsSync(join(home, live))).toBe(false);
  });

  it("keeps the previous personal approval runnable when a revision cannot install its Codex rule", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const state = join(home, ".config/toolfab");
    const live = join(state, "use-only-toolfab-to-run", TOOL);
    const staged = join(state, "staging", TOOL);
    const oldRules = join(home, ".codex/rules", `toolfab-user-${TOOL}.rules`);
    const settings = join(home, ".claude/settings.json");
    const oldBytes = "#!/bin/bash\nprintf 'approved version\\n'\n";
    const newBytes = "#!/bin/bash\nprintf 'revised version\\n'\n";
    const brokenHome = join(home, "blocked-codex");
    writeFileSync(brokenHome, "not a Codex directory\n");
    expect(runCli(["draft", TOOL, "--user", "--replaces", "git log"], opts).status).toBe(0);
    writeFileSync(staged, oldBytes);
    expect(runCli(["approve", TOOL, "--user"], opts).status).toBe(0);
    expect(runCli(["draft", TOOL, "--user", "--replaces", "git status"], opts).status).toBe(0);
    writeFileSync(staged, newBytes);
    const files = [join(state, "registry.json"), oldRules, settings];
    const before = files.map((path) => readFileSync(path, "utf8"));

    const failed = runCli(["approve", TOOL, "--user"], { ...opts, env: { CODEX_HOME: brokenHome } });
    expect(failed.status, failed.stdout).toBe(1);
    expect(failed.stderr).toContain("could not apply host policy");
    const run = runCli(["run", TOOL], opts);
    expect.soft(run.status, run.stderr).toBe(0);
    expect.soft(run.stdout).toBe("approved version\n");
    expect.soft(readFileSync(live, "utf8")).toBe(oldBytes);
    expect.soft(readFileSync(staged, "utf8")).toBe(newBytes);
    expect(files.map((path) => existsSync(path) ? readFileSync(path, "utf8") : null)).toEqual(before);

    expect(runCli(["approve", TOOL, "--user"], opts).status).toBe(0);
    const revised = runCli(["run", TOOL], opts);
    expect(revised.status, revised.stderr).toBe(0);
    expect(revised.stdout).toBe("revised version\n");
  });

  it.each([false, true])("requires replaces on first approval of a registry draft (preview: %s)", (preview) => {
    const proj = newProj();
    const home = newHome();
    const staged = `.claude/toolfab/staging/${TOOL}`;
    registry(proj, [{ name: TOOL, path: LIVE, status: "draft", staged: { path: staged } }]);
    writeFileSync(join(proj, staged), "#!/bin/bash\nprintf ok\\n\n");

    const result = runCli(["approve", LIVE, ...(preview ? ["--dry-run"] : [])], { proj, home });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/requires.*replaces.*toolfab draft/i);
    expect(existsSync(join(proj, LIVE))).toBe(false);
    expect(existsSync(join(proj, ".claude/settings.json"))).toBe(false);
    expect(existsSync(join(proj, staged))).toBe(true);
  });

  it.each(["approve", "revoke"] as const)("%s preserves a same-named Codex file without a recorded policy path", (verb) => {
    const proj = newProj();
    const home = newHome();
    const path = `scripts/agent-tools/${TOOL}`;
    const hash = writeLive(proj, TOOL, "#!/bin/bash\nprintf ok\\n\n");
    const rules = join(proj, ".codex/rules", `toolfab-project-${TOOL}.rules`);
    mkdirSync(dirname(rules), { recursive: true });
    writeFileSync(rules, "# Local Codex policy owned outside this registry entry\n");
    registry(proj, [{ name: TOOL, path, status: "approved", approvedSha256: hash }]);
    if (verb === "approve") expect(runCli(["draft", TOOL], { proj, home }).status).toBe(0);
    const result = runCli([verb, path], { proj, home });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(rules, "utf8")).toBe("# Local Codex policy owned outside this registry entry\n");
  });

  it.each(["Codex", "Claude Code"] as const)("retries a draft after the %s native write fails", (host) => {
    const proj = newProj();
    const home = newHome();
    const codexHome = join(home, "initial-codex");
    const claudeDir = join(home, ".claude");
    const blocked = host === "Codex" ? codexHome : claudeDir;
    if (host === "Claude Code") rmSync(claudeDir, { recursive: true });
    writeFileSync(blocked, "a file in place of a config directory\n");
    const opts = { proj, home, env: { CODEX_HOME: codexHome } };
    const state = join(home, ".config/toolfab");
    expect(runCli(["draft", TOOL, "--user", "--replaces", "gh pr view"], opts).status).toBe(0);
    const failed = runCli(["approve", TOOL, "--user"], opts);
    expect(failed.status, failed.stdout).toBe(1);
    expect(failed.stderr).toContain("could not apply host policy");
    expect(JSON.parse(readFileSync(join(state, "registry.json"), "utf8"))).toMatchObject({
      tools: [{ status: "draft", staged: { path: `staging/${TOOL}` } }],
    });
    expect(existsSync(join(state, "staging", TOOL))).toBe(true);
    expect(existsSync(join(claudeDir, "settings.json"))).toBe(false);
    expect(existsSync(join(codexHome, "rules", `toolfab-user-${TOOL}.rules`))).toBe(false);

    if (host === "Claude Code") {
      rmSync(blocked);
      mkdirSync(claudeDir);
    }
    const after = { proj, home, env: { CODEX_HOME: undefined } };
    const approved = runCli(["approve", TOOL, "--user"], after);
    expect(approved.status, approved.stderr).toBe(0);
    expect(existsSync(join(codexHome, "rules", `toolfab-user-${TOOL}.rules`))).toBe(false);
    expect(existsSync(join(home, ".codex/rules", `toolfab-user-${TOOL}.rules`))).toBe(true);
  });

  it.each([
    ["fails with existing settings", "fail", "none", true],
    ["fails with no settings", "fail", "none", false],
    ["fails after another approval completes at publication", "fail", "at publication", true],
    ["fails after another approval adds policy to the settings it created", "fail", "at publication", false],
    ["succeeds after another approval completes after the Codex write", "succeed", "after Codex", true],
    ["fails after another approval completes after the Codex write", "fail", "after Codex", true],
    ["fails after another approval creates the settings before its own settings write", "fail", "after Codex", false],
  ] as const)("preserves the approval policy when the first approval %s", (_description, outcome, overlap, hasSettings) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const regPath = join(proj, ".claude/toolfab/registry.json");
    const settings = join(proj, ".claude/settings.json");
    const rulesDir = join(proj, ".codex/rules");
    const rules = join(rulesDir, `toolfab-project-${TOOL}.rules`);
    const other = "branch-details";
    const otherPath = `scripts/use-only-toolfab-to-run/${other}`;
    const otherRules = join(rulesDir, `toolfab-project-${other}.rules`);
    const originalSettings = '{ "autoMode": {"soft_deny": ["Existing guidance."]}, "permissions": {"allow": ["Bash(git log:*)"]} }\n';
    const originalRules = "# Pre-existing local rules\n";
    mkdirSync(rulesDir, { recursive: true });
    if (hasSettings) writeFileSync(settings, originalSettings);
    writeFileSync(rules, originalRules);
    expect(runCli(["draft", TOOL, "--replaces", "gh pr view"], opts).status).toBe(0);
    if (overlap !== "none") {
      expect(runCli(["draft", other, "--replaces", "git branch --show-current"], opts).status).toBe(0);
    }

    // Pause A at a native-write boundary and let B complete a real approval
    // against the shared registry and settings before A continues.
    const fault = join(makeTmpDir("toolfab-publish-fault-"), "reject-publish.cjs");
    writeFileSync(fault, `
      const fs = require("node:fs");
      const { syncBuiltinESMExports } = require("node:module");
      const rename = fs.renameSync;
      const approveOther = () => {
        const env = { ...process.env };
        delete env.NODE_OPTIONS;
        require("node:child_process").execFileSync(
          process.execPath, [process.argv[1], "approve", ${JSON.stringify(otherPath)}], { env },
        );
      };
      fs.renameSync = (from, to) => {
        if (to === ${JSON.stringify(rules)} && ${JSON.stringify(overlap)} === "after Codex") {
          rename(from, to);
          if (fs.existsSync(${JSON.stringify(settings)}) &&
              fs.readFileSync(${JSON.stringify(settings)}, "utf8").includes("Bash(toolfab run ${TOOL}:*)")) {
            throw new Error("fixture did not pause before A's settings write");
          }
          approveOther();
          return;
        }
        if (to === ${JSON.stringify(regPath)} && ${JSON.stringify(outcome)} === "fail" &&
            JSON.parse(fs.readFileSync(from, "utf8")).tools.some(tool => tool.name === ${JSON.stringify(TOOL)} && tool.status === "approved")) {
          if (${JSON.stringify(overlap)} === "at publication") approveOther();
          throw new Error("fixture refused to publish approval");
        }
        rename(from, to);
      };
      syncBuiltinESMExports();
    `);
    const result = runCli(["approve", LIVE], { ...opts, env: { NODE_OPTIONS: `--require=${fault}` } });
    const grants = hasSettings ? ["Bash(git log:*)"] : [];
    const softDenials: unknown[] = [hasSettings ? "Existing guidance." : "$defaults"];
    const expectedEntries = [{ name: TOOL, status: outcome === "fail" ? "draft" : "approved" }];
    if (overlap !== "none") {
      grants.push(`Bash(toolfab run ${other}:*)`);
      softDenials.push(expect.stringContaining(`Toolfab (project tool ${other}):`));
      expectedEntries.push({ name: other, status: "approved" });
      expect(readFileSync(otherRules, "utf8")).toContain('["git","branch","--show-current"]');
    }
    if (outcome === "fail") {
      expect(result.status, result.stdout).toBe(1);
      expect(result.stderr).toContain("fixture refused to publish approval");
      expect(readFileSync(rules, "utf8")).toBe(originalRules);
    } else {
      expect(result.status, result.stderr).toBe(0);
      expect(readFileSync(rules, "utf8")).toContain('["gh","pr","view"]');
      grants.push(`Bash(toolfab run ${TOOL}:*)`);
      softDenials.push(expect.stringContaining(`Toolfab (project tool ${TOOL}):`));
    }
    if (outcome === "fail" && !hasSettings && overlap === "none") {
      expect(existsSync(settings)).toBe(false);
    } else {
      expect(JSON.parse(readFileSync(settings, "utf8"))).toMatchObject({
        permissions: { allow: grants },
        autoMode: { soft_deny: softDenials },
      });
    }
    expect(JSON.parse(readFileSync(regPath, "utf8"))).toMatchObject({ tools: expectedEntries });
    if (outcome === "fail") {
      const retry = runCli(["approve", LIVE], opts);
      expect(retry.status, retry.stderr).toBe(0);
    }
  });

  it.each([false, true])("revokes the canonical grant left by an interrupted approval (renamed: %s)", (rename) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const settings = join(proj, ".claude/settings.json");
    const rules = join(proj, ".codex/rules", `toolfab-project-${TOOL}.rules`);
    const rule = `Bash(toolfab run ${TOOL}:*)`;
    const otherRule = "Bash(git log:*)";
    writeFileSync(settings, JSON.stringify({ permissions: { allow: [otherRule] } }));
    expect(runCli(["draft", TOOL, "--replaces", "gh pr view"], opts).status).toBe(0);
    const interrupted = runCli(["approve", LIVE], { ...opts, env: { TOOLFAB_APPROVE_KILL_AFTER: "rule" } });
    expect(interrupted.status, interrupted.stderr).toBe(9);
    const regPath = join(proj, ".claude/toolfab/registry.json");
    const registryBefore = readFileSync(regPath, "utf8");
    expect(registryBefore).toContain('"status": "draft"');
    expect(registryBefore).not.toContain("permissionRule");
    expect(readFileSync(settings, "utf8")).toContain(rule);
    expect(existsSync(rules)).toBe(true);
    if (rename) {
      writeFileSync(regPath, registryBefore.replace(`"name": "${TOOL}"`, '"name": "github-pr-summary"'));
    }

    const preview = runCli(["revoke", LIVE, "--dry-run"], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toContain(rule);
    expect(preview.stdout).toContain("yes (would be removed)");
    const revoked = runCli(["revoke", LIVE], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(JSON.parse(readFileSync(settings, "utf8"))).toMatchObject({
      permissions: { allow: [otherRule] },
      autoMode: { soft_deny: ["$defaults"] },
    });
    expect(existsSync(rules)).toBe(false);
    expect(existsSync(join(proj, LIVE))).toBe(false);
    expect(runCli(["revoke", LIVE], opts).stdout).toContain("Already retired");
  });

  it.each(["project", "user"] as const)("revoke uses the recorded %s policy path after the registry name changes", (scope) => {
    const proj = newProj();
    const home = newHome();
    const user = scope === "user";
    const flags = user ? ["--user"] : [];
    const target = user ? TOOL : LIVE;
    const oldCodexHome = join(home, "previous-codex");
    const originalOpts = { proj, home, env: { CODEX_HOME: oldCodexHome } };
    const opts = { proj, home };
    const renamed = "github-pr-summary";
    const original = join(user ? oldCodexHome : join(proj, ".codex"), "rules", `toolfab-${scope}-${TOOL}.rules`);
    const current = join(user ? home : proj, ".codex/rules", `toolfab-${scope}-${renamed}.rules`);
    const regPath = join(user ? join(home, ".config/toolfab") : join(proj, ".claude/toolfab"), "registry.json");
    const settings = join(user ? home : proj, ".claude/settings.json");
    expect(runCli(["draft", TOOL, ...flags, "--replaces", "gh pr view"], originalOpts).status).toBe(0);
    const first = runCli(["approve", target, ...flags], originalOpts);
    expect(first.status, first.stderr).toBe(0);
    expect(readFileSync(original, "utf8")).toContain("prefix_rule");
    mkdirSync(dirname(current), { recursive: true });
    writeFileSync(current, "# Rule at the renamed path\n");
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace(`"name": "${TOOL}"`, `"name": "${renamed}"`));

    const result = runCli(["revoke", target, ...flags], opts);
    expect(result.status, result.stderr).toBe(0);
    expect(existsSync(original)).toBe(false);
    const written = readFileSync(settings, "utf8");
    expect(written).not.toContain(`Toolfab (${scope} tool ${TOOL}):`);
    expect(written).not.toContain(`Bash(toolfab run ${TOOL}:*)`);
    expect(readFileSync(current, "utf8")).toBe("# Rule at the renamed path\n");
  });

  it.each([
    ["project", "same"], ["user", "same"], ["user", "different"], ["user", "symlink"], ["user", "hard link"],
    ["project", "renamed peer"], ["project", "legacy renamed peer"],
  ] as const)("revoke preserves %s policy owned by another approved entry (Codex locations: %s)", (scope, locations) => {
    const proj = newProj();
    const home = newHome();
    const user = scope === "user";
    const flags = user ? ["--user"] : [];
    const opts = { proj, home };
    const shared = "shared-name";
    const renamed = "first-tool";
    const peerName = locations.endsWith("renamed peer") ? "second-renamed" : shared;
    const sameHome = locations === "same" || peerName !== shared;
    const target = (name: string): string => user ? name : `scripts/use-only-toolfab-to-run/${name}`;
    const root = user ? home : proj;
    const regPath = join(root, user ? ".config/toolfab/registry.json" : ".claude/toolfab/registry.json");
    const rules = join(root, ".codex/rules", `toolfab-${scope}-${shared}.rules`);
    const firstCodexHome = join(home, "first-codex");
    const originalRules = sameHome ? rules : join(firstCodexHome, "rules", `toolfab-${scope}-${shared}.rules`);
    const settings = join(root, ".claude/settings.json");
    if (locations === "symlink") {
      const realHome = join(root, ".codex");
      mkdirSync(realHome, { recursive: true });
      symlinkSync(realHome, firstCodexHome, "dir");
    }

    // Reserve B's distinct live path before changing B's registry name.
    for (const [name, prefix] of [[shared, "git status"], ["second-tool", "git log"]] as const) {
      const drafted = runCli(["draft", name, ...flags, "--replaces", prefix], opts);
      expect(drafted.status, drafted.stderr).toBe(0);
    }
    const first = runCli(["approve", target(shared), ...flags],
      sameHome ? opts : { ...opts, env: { CODEX_HOME: firstCodexHome } });
    expect(first.status, first.stderr).toBe(0);
    expect(readFileSync(originalRules, "utf8")).toContain('["git","status"]');
    const renamedRegistry = readFileSync(regPath, "utf8")
      .replace(`"name": "${shared}"`, `"name": "${renamed}"`)
      .replace('"name": "second-tool"', `"name": "${shared}"`);
    // Earlier versions let B reuse A's issued policy. Build that historical
    // state without asking the current CLI to take over A's artifacts.
    writeFileSync(regPath, renamedRegistry);
    const renamedEntries = _readRegistry(regPath);
    const firstApproval = renamedEntries?.tools[0];
    const secondDraft = renamedEntries?.tools[1];
    if (!renamedEntries || !firstApproval || !secondDraft) throw new Error("fixture lost its renamed entries");
    writeFileSync(regPath, JSON.stringify({ ...renamedEntries, tools: [secondDraft] }));
    rmSync(settings);
    const second = runCli(["approve", target("second-tool"), ...flags], opts);
    expect(second.status, second.stderr).toBe(0);
    const current = _readRegistry(regPath);
    const secondApproval = current?.tools[0];
    if (!current || !secondApproval) throw new Error("fixture lost the second approval");
    const legacy = locations === "legacy renamed peer";
    writeFileSync(regPath, JSON.stringify({
      ...current,
      tools: [
        { ...firstApproval, ...(legacy ? { softDenyRules: undefined, approvedName: undefined } : {}) },
        { ...secondApproval, name: peerName, ...(legacy ? { softDenyRules: undefined, approvedName: undefined } : {}) },
      ],
    }));
    const secondRules = readFileSync(rules, "utf8");
    expect(secondRules).toContain('["git","log"]');
    if (locations === "hard link") {
      rmSync(originalRules);
      linkSync(rules, originalRules);
    }
    const sharedGrant = `Bash(toolfab run ${shared}:*)`;
    const sharedDenial = `Toolfab (${scope} tool ${shared}): Block shell commands whose leading argument words match "git log". Use toolfab run ${shared} instead.`;
    const before = readFileSync(settings, "utf8");
    expect(before).toContain(sharedGrant);
    expect(JSON.parse(before)).toMatchObject({ autoMode: { soft_deny: ["$defaults", sharedDenial] } });

    const preview = runCli(["revoke", target(shared), ...flags, "--dry-run"], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).not.toContain(sharedGrant);
    if (locations !== "different") expect(preview.stdout).not.toContain(`Codex rules to remove: ${originalRules}`);
    const result = runCli(["revoke", target(shared), ...flags], opts);
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(readFileSync(settings, "utf8"))).toMatchObject({
      permissions: { allow: [sharedGrant] },
      autoMode: { soft_deny: ["$defaults", sharedDenial] },
    });
    expect(readFileSync(rules, "utf8")).toBe(secondRules);
    if (locations === "different") {
      expect(existsSync(originalRules)).toBe(false);
    } else {
      expect(readFileSync(originalRules, "utf8")).toBe(secondRules);
    }
    expect(JSON.parse(readFileSync(regPath, "utf8"))).toMatchObject({
      tools: [{ name: renamed, status: "retired" }, { name: peerName, status: "approved" }],
    });
  });

  it.each([
    ["all", "revoke"], ["Codex rules", null],
    ["Claude Code soft denials", null], ["run grant", null],
  ] as const)("refuses a reused name when the renamed owner holds %s (release: %s)", (artifact, release) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const regPath = join(proj, ".claude/toolfab/registry.json");
    const first = "scripts/use-only-toolfab-to-run/shared-name";
    const second = "scripts/use-only-toolfab-to-run/second-tool";
    const rules = join(proj, ".codex/rules/toolfab-project-shared-name.rules");
    const settings = join(proj, ".claude/settings.json");
    expect(runCli(["draft", "shared-name", "--replaces", "git status"], opts).status).toBe(0);
    expect(runCli(["draft", "second-tool", "--replaces", "git log"], opts).status).toBe(0);
    expect(runCli(["approve", first], opts).status).toBe(0);
    const current = _readRegistry(regPath);
    const owner = current?.tools[0];
    const next = current?.tools[1];
    if (!current || !owner || !next) throw new Error("fixture lost the approval or the draft");
    writeFileSync(regPath, JSON.stringify({
      ...current,
      tools: [
        {
          ...owner, name: "first-tool",
          ...(artifact === "all" || artifact === "Codex rules" ? {} : { codexRulesPath: null }),
          ...(artifact === "all" || artifact === "Claude Code soft denials" ? {} : { softDenyRules: [] }),
          ...(artifact === "all" || artifact === "run grant" ? {} : { permissionRule: null }),
        },
        { ...next, name: "shared-name" },
      ],
    }));
    const untouched = [regPath, rules, settings].map((path) => readFileSync(path, "utf8"));
    for (const flags of [["--dry-run"], []]) {
      const refused = runCli(["approve", second, ...flags], opts);
      expect(refused.status, refused.stdout).toBe(1);
      expect(refused.stderr).toContain("first-tool");
      expect(refused.stderr).toMatch(/reapprove or revoke/i);
      if (artifact !== "all") expect(refused.stderr).toContain(artifact);
      expect([regPath, rules, settings].map((path) => readFileSync(path, "utf8"))).toEqual(untouched);
      expect(existsSync(join(proj, second))).toBe(false);
    }
    if (release) {
      const released = runCli([release, first], opts);
      expect(released.status, released.stderr).toBe(0);
      const approved = runCli(["approve", second], opts);
      expect(approved.status, approved.stderr).toBe(0);
      expect(readFileSync(rules, "utf8")).toContain('["git","log"]');
    }
  });

  it.each(["approve", "revoke"] as const)("can %s when a previously recorded rule path has disappeared", (verb) => {
    const proj = newProj();
    const home = newHome();
    const codexHome = join(home, "previous-codex");
    const opts = { proj, home, env: { CODEX_HOME: codexHome } };
    expect(runCli(["draft", TOOL, "--user", "--replaces", "gh pr view"], opts).status).toBe(0);
    expect(runCli(["approve", TOOL, "--user"], opts).status).toBe(0);
    rmSync(codexHome, { recursive: true });
    writeFileSync(codexHome, "the old rules directory is gone\n");
    if (verb === "revoke") {
      const claudeDir = join(home, ".claude");
      renameSync(claudeDir, join(home, "previous-claude"));
      writeFileSync(claudeDir, "the old settings directory is gone\n");
    } else {
      expect(runCli(["draft", TOOL, "--user", "--replaces", "gh pr checks"], opts).status).toBe(0);
    }
    const result = runCli([verb, TOOL, "--user"], { proj, home, env: { CODEX_HOME: undefined } });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(codexHome, "utf8")).toBe("the old rules directory is gone\n");
  });

  it.each(["project", "user"] as const)("installs and removes only the tool's %s policy", (scope) => {
    const proj = newProj();
    const home = newHome();
    const user = scope === "user";
    const opts = { proj, home, env: { CODEX_HOME: "" } };
    const flags = user ? ["--user"] : [];
    const root = user ? home : proj;
    const settings = join(root, ".claude/settings.json");
    const rulesDir = join(root, ".codex/rules");
    const rules = join(rulesDir, `toolfab-${scope}-${TOOL}.rules`);
    const otherRules = join(rulesDir, "default.rules");
    const otherSetting = "Use caution when deploying.";
    mkdirSync(rulesDir, { recursive: true });
    writeFileSync(otherRules, "# existing policy\n");
    writeFileSync(settings, JSON.stringify({ autoMode: { soft_deny: ["$defaults", otherSetting], allow: ["$defaults"] } }));

    const draft = runCli(["draft", TOOL, ...flags, ...REPLACES.flatMap((prefix) => ["--replaces", prefix])], opts);
    expect(draft.status, draft.stderr).toBe(0);
    const target = user ? TOOL : LIVE;
    const preview = runCli(["approve", target, ...flags, "--dry-run"], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toMatch(/Codex rules: .*forbidden/i);
    expect(preview.stdout).toMatch(/Codex.*literal.*asterisk.*hook/i);
    expect(preview.stdout).toMatch(user
      ? /Claude Code.*soft denials.*user.*auto mode/i
      : /Claude Code.*soft denials.*project.*ignored.*hook/i);
    expect(existsSync(rules)).toBe(false);
    expect(readFileSync(settings, "utf8")).not.toContain(TOOL);
    const approved = runCli(["approve", target, ...flags], opts);
    expect(approved.status, approved.stderr).toBe(0);
    const content = readFileSync(rules, "utf8");
    expect(content.match(/prefix_rule\(/g)).toHaveLength(3);
    expect(content.match(/decision = "forbidden"/g)).toHaveLength(3);
    expect(content).toContain('pattern = ["gh","pr","view"]');
    expect(content).toContain('pattern = ["gh","pr","checks","*","--required"]');
    expect(content).toContain(user ? join(home, ".config/toolfab/use-only-toolfab-to-run", TOOL) : LIVE);
    const written = readFileSync(settings, "utf8");
    const settingsValue: unknown = JSON.parse(written);
    const mode = _isPlainObject(settingsValue) ? settingsValue["autoMode"] : null;
    const entries = _isPlainObject(mode) ? mode["soft_deny"] : null;
    if (!_isArray(entries)) throw new Error("Auto mode settings do not contain a soft_deny list");
    expect(mode).toMatchObject({ allow: ["$defaults"] });
    expect(entries.slice(0, 2)).toEqual(["$defaults", otherSetting]);
    expect(entries).toHaveLength(2 + REPLACES.length);
    for (const [index, prefix] of REPLACES.entries()) expect(entries[index + 2]).toContain(prefix);

    const revoked = runCli(["revoke", target, ...flags], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(existsSync(rules)).toBe(false);
    expect(readFileSync(otherRules, "utf8")).toBe("# existing policy\n");
    expect(JSON.parse(readFileSync(settings, "utf8"))).toMatchObject({
      autoMode: { soft_deny: ["$defaults", otherSetting], allow: ["$defaults"] },
    });
  });

  it("revokes the recorded Codex policy after CODEX_HOME is unset", () => {
    const proj = newProj();
    const home = newHome();
    const codexHome = join(home, "nondefault-codex");
    const opts = { proj, home, env: { CODEX_HOME: codexHome } };
    const file = `toolfab-user-${TOOL}.rules`;
    const original = join(codexHome, "rules", file);
    const defaultRules = join(home, ".codex/rules");
    const unrelated = join(defaultRules, file);
    mkdirSync(defaultRules, { recursive: true });
    writeFileSync(unrelated, "# unrelated local file\n");

    const draft = runCli(["draft", TOOL, "--user", "--replaces", "gh pr view"], opts);
    expect(draft.status, draft.stderr).toBe(0);
    const approved = runCli(["approve", TOOL, "--user"], opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect(readFileSync(original, "utf8")).toContain("prefix_rule");

    const after = { proj, home, env: { CODEX_HOME: undefined } };
    const preview = runCli(["revoke", TOOL, "--user", "--dry-run"], after);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toContain(original);
    const revoked = runCli(["revoke", TOOL, "--user"], after);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(existsSync(original)).toBe(false);
    expect(readFileSync(unrelated, "utf8")).toBe("# unrelated local file\n");
  });

  it("moves the recorded policy when a revision is approved in a different CODEX_HOME", () => {
    const proj = newProj();
    const home = newHome();
    const file = `toolfab-user-${TOOL}.rules`;
    const first = join(home, "codex-first");
    const second = join(home, "codex-second");
    for (const [codexHome, prefix] of [[first, "gh pr view"], [second, "gh pr checks"]] as const) {
      const opts = { proj, home, env: { CODEX_HOME: codexHome } };
      const draft = runCli(["draft", TOOL, "--user", "--replaces", prefix], opts);
      expect(draft.status, draft.stderr).toBe(0);
      const approval = runCli(["approve", TOOL, "--user"], opts);
      expect(approval.status, approval.stderr).toBe(0);
    }
    expect(existsSync(join(first, "rules", file))).toBe(false);
    expect(readFileSync(join(second, "rules", file), "utf8")).toContain('["gh","pr","checks"]');
    const revoked = runCli(["revoke", TOOL, "--user"], { proj, home, env: { CODEX_HOME: undefined } });
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(existsSync(join(second, "rules", file))).toBe(false);
  });

  it("uses the hook for home project replacements and writes native rules for personal tools", () => {
    const home = newHome();
    const opts = { proj: home, home };
    const homeProjectRules = join(home, ".codex/rules", `toolfab-project-${TOOL}.rules`);
    const tools = [
      [[], LIVE, "gh pr view"],
      [["--user"], TOOL, "gh pr checks"],
    ] as const;
    for (const [flags, , prefix] of tools) {
      const drafted = runCli(["draft", TOOL, ...flags, "--replaces", prefix], opts);
      expect(drafted.status, drafted.stderr).toBe(0);
    }
    for (const [flags, target] of tools) {
      if (flags.length === 0) {
        const preview = runCli(["approve", target, "--dry-run"], opts);
        expect(preview.status, preview.stderr).toBe(0);
        expect(preview.stdout).toMatch(/Codex.*skip.*home.*hook/i);
        expect(preview.stdout).toMatch(/Claude Code.*soft denials.*skip.*home.*hook/i);
      }
      const approved = runCli(["approve", target, ...flags], opts);
      expect(approved.status, approved.stderr).toBe(0);
      expect(existsSync(homeProjectRules)).toBe(false);
    }
    expect(pre("codex", "gh pr view", home, home)).toContain('"permissionDecision":"deny"');
    const settings = join(home, ".claude/settings.json");
    const rulesDir = join(home, ".codex/rules");
    expect(readdirSync(rulesDir)).toEqual([`toolfab-user-${TOOL}.rules`]);
    expect(readFileSync(settings, "utf8")).not.toContain("gh pr view");
    expect(readFileSync(settings, "utf8")).toContain("gh pr checks");
    expect(runCli(["revoke", TOOL, "--user"], opts).status).toBe(0);
    expect(readdirSync(rulesDir)).toHaveLength(0);
    expect(readFileSync(settings, "utf8")).not.toContain("gh pr view");
    expect(readFileSync(settings, "utf8")).not.toContain("gh pr checks");
  });
});
