/**
 * Approved replacement prefixes drive the CLI explanation and the installed
 * policy surfaces. Fixtures only write to disposable project and home paths.
 *
 * @see https://learn.chatgpt.com/docs/agent-configuration/rules#create-a-rules-file
 * @see https://code.claude.com/docs/en/auto-mode-config#override-the-block-and-allow-rules
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { _isPlainObject } from "../src/lib/registry.js";
import { _isArray } from "../src/lib/validation.js";
import { cleanupTmpDirs, newHome, newProj, REPO_ROOT, runCli, writeLive } from "./helpers.js";

afterAll(cleanupTmpDirs);

const TOOL = "pr-details";
const LIVE = `scripts/use-only-toolfab-to-run/${TOOL}`;
const REPLACES = ["gh pr view", "gh pr checks * --required", "gh api repos/*/pulls/*/comments"];
const GATE = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab-gate.sh");
const CURSOR_SHIM = join(REPO_ROOT, "plugins", "toolfab", "hooks", "cursor-shim.mjs");

/** Exercise the installed gate with the host's payload and project context. */
function pre(host: "claude" | "cursor" | "codex", command: string, proj: string, home: string): string {
  const cursor = host === "cursor";
  const result = spawnSync(cursor ? process.execPath : "bash", cursor
    ? [CURSOR_SHIM, "preToolUse", "--", `"${GATE}"`]
    : [GATE], {
    input: JSON.stringify({
      hook_event_name: cursor ? "preToolUse" : "PreToolUse",
      tool_name: cursor ? "Shell" : "Bash",
      tool_input: { command },
      cwd: proj,
      ...(host === "codex" ? { turn_id: "codex-turn" } : {}),
    }),
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: proj,
      CURSOR_PROJECT_DIR: cursor ? proj : undefined,
      CURSOR_PLUGIN_ROOT: undefined,
      CLAUDE_TOOLFAB_HOOK: undefined,
      CODEX_HOME: host === "codex" ? join(home, ".codex") : undefined,
      HOME: home,
      XDG_CONFIG_HOME: "",
    },
    encoding: "utf8",
  });
  expect(result.status).toBe(0);
  return result.stdout;
}

/** Register a fixture without relying on draft or approve for matcher tests. */
function registry(proj: string, tools: readonly object[]): void {
  writeFileSync(join(proj, ".claude/toolfab/registry.json"), JSON.stringify({ version: 1, tools }));
}

describe("replacement prefixes", () => {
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

describe("replacement policy lifecycle", () => {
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

  it("keeps project and personal policies independently when the project is rooted at home", () => {
    const home = newHome();
    const opts = { proj: home, home };
    for (const [flags, target, prefix] of [
      [[], LIVE, "gh pr view"],
      [["--user"], TOOL, "gh pr checks"],
    ] as const) {
      const drafted = runCli(["draft", TOOL, ...flags, "--replaces", prefix], opts);
      expect(drafted.status, drafted.stderr).toBe(0);
      const approved = runCli(["approve", target, ...flags], opts);
      expect(approved.status, approved.stderr).toBe(0);
    }
    const settings = join(home, ".claude/settings.json");
    const rulesDir = join(home, ".codex/rules");
    expect(readdirSync(rulesDir)).toHaveLength(2);
    expect(readFileSync(settings, "utf8")).toContain("gh pr view");
    expect(readFileSync(settings, "utf8")).toContain("gh pr checks");
    expect(runCli(["revoke", TOOL, "--user"], opts).status).toBe(0);
    expect(readdirSync(rulesDir)).toHaveLength(1);
    expect(readFileSync(settings, "utf8")).toContain("gh pr view");
    expect(readFileSync(settings, "utf8")).not.toContain("gh pr checks");
  });
});
