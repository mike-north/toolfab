/**
 * Approved replacement prefixes drive the CLI explanation and installed hooks.
 * Fixtures only write to disposable project and home paths.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { _readRegistry } from "../src/lib/registry.js";
import { cleanupTmpDirs, makeTmpDir, newHome, newProj, REPO_ROOT, runCli, sha256Hex, writeLive } from "./helpers.js";

afterAll(cleanupTmpDirs);

const TOOL = "pr-details";
const LIVE = `scripts/use-only-toolfab-to-run/${TOOL}`;
const REPLACES = ["gh pr view", "gh pr checks * --required", "gh api repos/*/pulls/*/comments"];
const GATE = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab-gate.sh");
const CURSOR_SHIM = join(REPO_ROOT, "plugins", "toolfab", "hooks", "cursor-shim.mjs");

/** Exercise the installed gate with the host's payload and project context. */
function pre(host: "claude" | "cursor" | "codex", command: string, proj: string, home: string, gate = GATE, cwd = proj, path = process.env["PATH"]): string {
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
      PATH: path,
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

/** The packaged hooks and the CLI explanation must agree on the same declared prefix. */
function expectReplacement(prefix: string, command: string, redirect: boolean): void {
  const proj = newProj();
  const home = newHome();
  registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: [prefix] }]);
  for (const host of ["claude", "cursor", "codex"] as const) {
    expect.soft(pre(host, command, proj, home).includes(':"deny"'), host).toBe(redirect);
  }
  expect(runCli(["check", command], { proj, home }).stdout.includes("would redirect")).toBe(redirect);
}

it("uses the scoped executable identity before giving approved-file advice", () => {
  const proj = newProj();
  const home = newHome();
  const file = join(proj, LIVE);
  const content = "#!/bin/bash\nprintf approved\\n\n";
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content, { mode: 0o755 });
  registry(proj, [{ name: TOOL, path: LIVE, status: "approved", approvedSha256: sha256Hex(content),
    permissionRule: `Bash(toolfab run ${TOOL}:*)`, replaces: ["git status"] }]);
  const otherCwd = join(proj, "nested");
  const other = join(otherCwd, LIVE);
  mkdirSync(dirname(other), { recursive: true });
  writeFileSync(other, "#!/bin/bash\nprintf unrelated\\n\n", { mode: 0o755 });
  const alias = join(otherCwd, "alias");
  symlinkSync(file, alias);
  mkdirSync(join(otherCwd, "work"));
  symlinkSync(join(otherCwd, "work"), join(proj, "alias-dir"));

  for (const host of ["claude", "cursor", "codex"] as const) {
    expect.soft(pre(host, `./${LIVE} --version`, proj, home, GATE, otherCwd), host).not.toContain(':"deny"');
    expect.soft(pre(host, `"${other}" --version`, proj, home), host).not.toContain(':"deny"');
    expect.soft(pre(host, `./alias-dir/../${LIVE} --version`, proj, home), host).not.toContain(':"deny"');
  }
  expect(pre("claude", `./${LIVE} --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
  expect(pre("claude", `"${alias}" --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
  expect(pre("claude", `sudo -u postgres ./${LIVE} --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
});
describe("replacement prefixes", () => {
  it.each(["cd web && ./scripts/build-fast", 'cd "$TARGET" && ./scripts/build-fast'])(
    "does not redirect a possibly approved script after a directory change: %s", (command) => {
      const proj = newProj();
      const home = newHome();
      const path = "web/scripts/build-fast";
      const content = "#!/bin/bash\nexit 0\n";
      mkdirSync(dirname(join(proj, path)), { recursive: true });
      writeFileSync(join(proj, path), content, { mode: 0o755 });
      registry(proj, [{ name: "build-fast", path, status: "approved", approvedSha256: sha256Hex(content), replaces: ["./scripts/build-*"] }]);
      for (const host of ["claude", "cursor", "codex"] as const) {
        expect.soft(pre(host, command, proj, home)).not.toContain("A purpose-built, pre-approved tool");
      }
      expect(runCli(["check", command], { proj, home }).stdout).not.toContain("would redirect");
    },
  );
  it("still redirects an unrelated command after a literal directory change", () => {
    const proj = newProj();
    const home = newHome();
    mkdirSync(join(proj, "web"));
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: ["git status"] }]);
    expect(pre("codex", "cd web && git status", proj, home)).toContain("A purpose-built, pre-approved tool");
  });
  it("finds project replacements from a package directory without a host binding", () => {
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
    expect.soft(hook).toContain('"permissionDecision":"deny"');
    expect.soft(cli.stdout).toContain("would redirect");
  });

  it.each(["claude", "cursor", "codex"] as const)("gives %s runnable advice from a package directory", (host) => {
    const proj = newProj();
    const home = newHome();
    const cwd = join(proj, "packages/app");
    mkdirSync(cwd, { recursive: true });
    mkdirSync(dirname(join(proj, LIVE)), { recursive: true });
    const content = "#!/bin/bash\nprintf 'replacement\\n'\n";
    writeFileSync(join(proj, LIVE), content, { mode: 0o755 });
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", approvedSha256: sha256Hex(content), interpreter: "bash", permissionRule: `Bash(toolfab run ${TOOL}:*)`, replaces: REPLACES }]);

    const hook = pre(host, "gh pr view", proj, home, GATE, cwd);
    expect(hook).toContain(':"deny"');
    const advice = host === "claude" ? `toolfab run ${TOOL}` : join(proj, LIVE);
    expect(hook).toContain(`Run \`${advice}\``);
    const execution = host === "claude"
      ? runCli(["run", TOOL], { cwd, home, env: { CLAUDE_PROJECT_DIR: proj } })
      : spawnSync(advice, [], { cwd, encoding: "utf8" });
    expect(execution.status, execution.stderr).toBe(0);
    expect(execution.stdout).toBe("replacement\n");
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
      { name: TOOL, path: `scripts/agent-tools/${TOOL}`, status: "approved", approvedSha256: hash, interpreter: "bash", covers: ["gh pr view"] },
      { name: "other-tool", path: "scripts/agent-tools/other-tool", status: "approved" },
    ]);
    const result = runCli(["check", "gh pr view"], { proj, home });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("normal permission flow");
    const verify = runCli(["verify"], { proj, home });
    expect(verify.status).toBe(1);
    expect(verify.stderr).toMatch(/Error: pr-details:.*covers.*replaces/i);
    const run = runCli(["run", TOOL], { proj, home });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toBe("ok\n");
    const notices = (result.stdout + result.stderr).split("\n").filter((line) => /re-draft|--replaces/.test(line));
    expect(notices).toHaveLength(2);
    expect(notices.find((line) => line.includes(TOOL))).toMatch(/covers.*ignored.*draft.*--replaces/i);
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
  it.each(["", "env LABEL=ci ", "command ", "time ", "nice ", "nohup ", "sudo ", "sudo -u postgres ",
    "sudo -u postgres env LABEL=ci command nice nohup "])("uses consecutive executed arguments after %s", (wrapper) => {
    expectReplacement("git status", `${wrapper}git status --short`, true);
    expectReplacement("git status", `${wrapper}git statusline`, false);
  });

  it("keeps toolfab run out of replacement matching", () => {
    expectReplacement("toolfab run *", "toolfab run unknown-tool", false);
  });

  it.each([
    ["printf report", 'nice --adjustment="$LEVEL" printf report', true],
    ["printf report", 'nice -n"$LEVEL" printf report', true],
    ["./scripts/legacy-*.sh detail", './scripts/legacy-"$TASK".sh detail', true],
    ["./scripts/legacy-*.sh detail", "./scripts/legacy-*.sh detail", true],
    ["./scripts/legacy-*.sh detail", 'env ./scripts/legacy-"$TASK".sh detail', true],
    ["./scripts/legacy-report.sh detail", '"$SCRIPT" detail', true],
    ["./scripts/legacy-*.sh detail", './scripts/current-"$TASK".sh detail', false],
    ["--unknown detail", "env --unknown detail", false],
    ["* detail", 'env --unmodeled="$OPTIONS" detail', false],
    ["* detail", 'env -- --program-"$VARIANT" detail', true],
  ] as const)("consumes options and operands for %s in %s", (prefix, command, redirect) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: [prefix] }]);
    for (const host of ["claude", "cursor", "codex"] as const) {
      expect.soft(pre(host, command, proj, home).includes(':"deny"'), host).toBe(redirect);
    }
    expect(runCli(["check", command], { proj, home }).stdout.includes("would redirect")).toBe(redirect);
  });
  it.each([
    ["repos/*/pulls/*/comments", "repos/acme/widgets/pulls/$PR/comments", true],
    ["repos/*/pulls", "repos/$OWNER/$REPO/pulls", true],
    ["repos/acme/*/pulls", 'repos/acme/"${REPO}"/pulls', true],
    ["repos/acme/*/pulls", 'repos/acme/"${REPO:-widgets}"/pulls', true],
    ["repos/*/pulls/*/comments", "repos/acme/widgets/pulls/$PR/reviews", false],
    ["repos/acme/*/pulls", "repos/$OWNER/widgets/pulls", true],
    ["repos/*/pulls", "repos/$OWNER/pulls/$REPO", true],
    ["repos/*/widgets/*/pulls", "repos/$OWNER/other/$REPO/pulls", true],
    ["repos/acme/widgets/pulls/42/comments", "repos/acme/widgets/pulls/$PR/comments", true],
    ["repos/acme/widgets/pulls/42/comments", "repos/acme/widgets/pulls/$PR/reviews", false],
    ["repos/acme/widgets/pulls/42/comments", "repos/$OWNER/other/$REPO/pulls/$PR/comments", false],
    ["repos/*/pulls", 'repos/"$@"/pulls', true],
    ["repos/*/pulls", 'repos/"${NAMES[@]}"/pulls', true],
    ["repos/*/pulls", "repos/$(printf widgets)/pulls", true],
    ["repos/*/pulls", "repos/${OWNER:-$(printf widgets)}/pulls", true],
    ["repos/*/pulls", "repos/$((1 + 2))/pulls", true],
    ["repos/*/pulls", 'repos/"$((1 + 2))"/pulls', true],
    ["repos/*/pulls", "repos/<(printf widgets)/pulls", true],
    ["repos/*/pulls", "repos/$OWNER*/pulls", true],
  ] as const)("checks that runtime and pattern words share a possible value: %s in %s", (word, argument, redirect) => {
    const proj = newProj();
    const home = newHome();
    const replaces = `gh api ${word}`;
    const command = `gh api ${argument}`;
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: [replaces] }]);
    for (const host of ["claude", "cursor", "codex"] as const) {
      expect.soft(pre(host, command, proj, home).includes(':"deny"'), host).toBe(redirect);
    }
    expect(runCli(["check", command], { proj, home }).stdout.includes("would redirect")).toBe(redirect);
  });

  it.each([
    ["gh pr view * --comments", 'gh pr view "$(gh pr list --json number -q \'.[0].number\')" --comments', true],
    ["gh pr view 42 --comments", 'gh pr view "$(printf %s 42)" --comments', true],
    ["gh pr view * --comments", "gh pr view $(printf %s 42) --comments", true],
    ["gh pr view * --comments", "pr=41; gh pr view $((pr+1)) --comments", true],
    ["gh pr view 42 --comments", "pr=41; gh pr view $((pr+1)) --comments", true],
    ["git add *", "git add docs/*.md", true],
    ["git add docs/README.md", "git add docs/*.md", true],
    ["git add *", 'git add "meeting notes.txt"', false],
    ["git add src/*.ts", "git add src/*.ts", true],
    ["git add src/*.ts", "git add docs/*.ts", false],
    ["git add src/*.ts", "git add src/*.tsx", false],
    ["git add src/*.ts", 'git add "src/"*.ts', true],
    ["git add src/*.ts", 'git add "docs/"*.ts', false],
    ["git add src/*.ts", "git add src/file?.ts", true],
    ["git add src/*.ts", "git add docs/file[ab].ts", false],
    ["git add src/*.ts", 'git add "bad ${SPACE}/path.ts"', false],
    ["git add src/*/fixed.ts", "git add src/*/other.ts", false],
    ["git add src/*/fixed.ts", "git add src/*/${FILE}.ts", true],
    [String.raw`git add src/a\\*.ts`, String.raw`git add src/a\\\\*.ts`, true],
    [String.raw`git add src/a\b*.ts`, String.raw`git add src/a\\\\*.ts`, false],
    ["git add src/*.ts", "git add src/one.ts", true],
    ["git add src/*.ts", 'git add "src/one two.ts"', false],
    ["git add src/*.ts", "git add docs/one.ts", false],
    ["gh api repos/*/pulls", 'gh api "repos/$(printf %s widgets)/pulls"', true],
    ["gh api user", 'env GH_PAGER="$PAGER" gh api user', true],
    ["gh api user", "env GH_PAGER=$PAGER gh api user", true],
    ["gh api user", 'env "GH_PAGER=$PAGER" GH_PROMPT_DISABLED=1 gh api user', true],
    ["gh pr view *", 'env GH_PAGER="$(printf less)" gh pr view 1', true],
    ["gh pr view *", 'GH_PAGER="$PAGER" gh pr view 1', true],
    ["gh pr view *", 'env GH_PAGER "$PAGER" gh pr view 1', false],
    ["curl", "curl http://127.0.0.1:8080/report", false],
    ["curl", 'curl "http://[::1]:3000/health"', false],
    ["curl", "curl http://localhost.example.com/report", true],
    ["curl", "curl http://localhost@example.com/report", true],
  ] as const)("checks %s against %s on each host", (prefix, command, redirect) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: [prefix] }]);
    for (const host of ["claude", "cursor", "codex"] as const) {
      expect.soft(pre(host, command, proj, home).includes(':"deny"'), host).toBe(redirect);
    }
    expect(runCli(["check", command], { proj, home }).stdout.includes("would redirect")).toBe(redirect);
  });

  it.each(["builtin printf report", "command builtin printf report", "builtin -- printf report"])(
    "matches the command under %s on every host", (command) => {
      const proj = newProj();
      const home = newHome();
      registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: ["printf report"] }]);

      for (const host of ["claude", "cursor", "codex"] as const) {
        const denial = host === "cursor" ? '"permission":"deny"' : '"permissionDecision":"deny"';
        expect.soft(pre(host, command, proj, home)).toContain(denial);
      }
    },
  );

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
    ["printf report", "/tmp/builtin printf report"],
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

  it.each(["approvedName", "permissionRule"] as const)("uses the fixed project name from %s for shadowing", (provenance) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: "edited", path: LIVE, status: "approved", replaces: ["git log"],
      [provenance]: provenance === "approvedName" ? TOOL : `Bash(toolfab run ${TOOL}:*)`,
    }]);
    writeFileSync(join(home, ".config/toolfab/registry.json"), JSON.stringify({ tools: [
      { name: TOOL, path: `use-only-toolfab-to-run/${TOOL}`, status: "approved", replaces: ["git status"] },
      { name: "edited", path: "use-only-toolfab-to-run/edited", status: "approved", replaces: ["git diff"] },
    ] }));
    for (const host of ["claude", "cursor", "codex"] as const) {
      expect.soft(pre(host, "git log", proj, home)).toContain('":"deny"');
      expect.soft(pre(host, "git status", proj, home)).not.toContain('":"deny"');
      expect.soft(pre(host, "git diff", proj, home)).toContain('":"deny"');
    }
    expect(runCli(["check", "git status"], { proj, home }).stdout).not.toContain("would redirect");
  });

  it("uses the project tool's prefixes when it shadows a same-named personal tool", () => {
    const proj = newProj();
    const home = newHome();
    // A personal tool approved from a different project can later overlap
    // with an existing approval when both registries are visible.
    const tools = [
      [proj, [], LIVE, "git log"],
      [newProj(), ["--user"], TOOL, "git status"],
    ] as const;
    for (const [approvalProject, flags, target, prefix] of tools) {
      const opts = { proj: approvalProject, home };
      const draft = runCli(["draft", TOOL, ...flags, "--replaces", prefix], opts);
      expect(draft.status, draft.stderr).toBe(0);
      const approved = runCli(["approve", target, ...flags], opts);
      expect(approved.status, approved.stderr).toBe(0);
    }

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
    ["display() { show_status; }; display; show_status() { git status; }", false],
    ["display() { show_status; }; show_status() { git status; }; display", true],
    ["display() { show_status; }; display; show_status() { git status; }; display", true],
    ["f() { git status; }; f() { printf hi; }; f", true],
    ["(git() { command git status; }); git --version", false],
    ["{ git() { command git status; }; } | git --version", false],
    ["printf '' | { git() { command git status; }; }; git --version", false],
    ['printf "%s" "$(git() { command git status; })"; git --version', false],
    ["cat < <(git() { command git status; }); git --version", false],
    ["git() { command git status; } & git --version", false],
    ["coproc { git() { command git status; }; }; git --version", false],
    ["define_git() { git() { command git status; }; }; (define_git); git --version", false],
    ["(git() { command git status; }; git)", true],
    ["git() { command git status; }; (git)", true],
    ["{ git() { command git status; }; }; git", true],
    ["{ git() { command git status; }; git; } | cat", true],
    ['printf "%s" "$(git() { command git status; }; git)"', true],
  ])("checks only reachable function bodies in %s", (command, denied) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: ["git status"] }]);

    const result = runCli(["check", command], { proj, home });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.includes("would redirect")).toBe(denied);
    expect(pre("claude", command, proj, home).includes('"permissionDecision":"deny"')).toBe(denied);
  });

  it.each(["claude", "cursor", "codex"] as const)("uses the function definition order in the %s hook", (host) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: ["git status"] }]);
    const denial = host === "cursor" ? '"permission":"deny"' : '"permissionDecision":"deny"';

    expect.soft(pre(host, "git --version; git() { command git status; }", proj, home)).not.toContain(denial);
    expect.soft(pre(host, "(git() { command git status; }); git --version", proj, home)).not.toContain(denial);
    expect(pre(host, "git() { command git status; }; git", proj, home)).toContain(denial);
  });

  it.each([
    ["if false; then printf() { command printf replaced; }; fi; printf unchanged", true],
    ["for attempt in 1 2; do if declare -F report >/dev/null; then report; else report() { printf replaced; }; fi; done", false],
  ])("matches the source order of function definitions in %s", (command, denied) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: ["printf replaced"] }]);

    for (const host of ["claude", "cursor", "codex"] as const) {
      const denial = host === "cursor" ? '"permission":"deny"' : '"permissionDecision":"deny"';
      expect(pre(host, command, proj, home).includes(denial)).toBe(denied);
    }
  });

  it("visits a function call before commands in its redirect expansion", () => {
    const proj = newProj();
    const home = newHome();
    const command = 'setup() { git() { command git status; }; }; setup > "$(git --version >/dev/null; printf out)"';
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: ["git status"] }]);

    const check = runCli(["check", command], { proj, home });
    expect(check.status, check.stderr).toBe(0);
    expect(check.stdout).toContain("would redirect");
    for (const host of ["claude", "cursor", "codex"] as const) {
      const denial = host === "cursor" ? '"permission":"deny"' : '"permissionDecision":"deny"';
      expect(pre(host, command, proj, home)).toContain(denial);
    }
  });
});

describe("replacement lifecycle", () => {
  it.each(["claude", "cursor", "codex"] as const)("allows approved replacement advice in %s even when its executable matches a prefix", (host) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const live = "scripts/use-only-toolfab-to-run/report";
    const initial = runCli(["draft", "report", "--replaces", "scripts/*/report*", "--replaces", "toolfab run report"], opts);
    expect(initial.status, initial.stderr).toBe(0);
    const approved = runCli(["approve", live], opts);
    expect(approved.status, approved.stderr).toBe(0);
    const raw = "scripts/legacy/report-v1";
    const advice = host === "claude" ? "toolfab run report" : live;
    expect(pre(host, raw, proj, home)).toContain(`Run \`${advice}\``);
    expect.soft(pre(host, advice, proj, home)).not.toContain(':"deny"');
    expect.soft(pre(host, "toolfab run report", proj, home)).not.toContain(':"deny"');
    const check = runCli(["check", advice], { ...opts, cwd: proj });
    expect.soft(check.stdout).not.toContain("would redirect");
    if (host !== "claude") {
        expect.soft(pre(host, `${live}; ${raw}`, proj, home)).toContain(`Run \`${advice}\``);
      expect.soft(pre(host, "scripts/legacy/report", proj, home)).toContain(`Run \`${advice}\``);
    }
  });

  it.each(["project", "user"] as const)("enforces a %s replacement through the installed hooks", (scope) => {
    const proj = newProj();
    const home = newHome();
    const user = scope === "user";
    const flags = user ? ["--user"] : [];
    const root = user ? home : proj;
    const state = join(root, user ? ".config/toolfab" : ".claude/toolfab");
    const staged = join(state, "staging", TOOL);
    const target = user ? TOOL : LIVE;
    const directPath = user ? join(state, "use-only-toolfab-to-run", TOOL) : LIVE;
    const settings = join(root, ".claude/settings.json");
    const existing = { permissions: { allow: ["Bash(git log:*)"] }, autoMode: { soft_deny: ["Existing guidance."] } };
    writeFileSync(settings, JSON.stringify(existing));
    const codexHome = join(home, ".codex");
    const rules = join(user ? codexHome : join(proj, ".codex"), "rules");
    mkdirSync(rules, { recursive: true });
    const existingRule = join(rules, "local.rules");
    writeFileSync(existingRule, "# Existing rules\n");
    const opts = { proj, home, env: { CODEX_HOME: codexHome } };
    const prefix = "gh pr view";

    const drafted = runCli(["draft", TOOL, ...flags, "--replaces", prefix], opts);
    expect(drafted.status, drafted.stderr).toBe(0);
    writeFileSync(staged, "#!/bin/bash\nprintf 'replacement\\n'\n");
    const preview = runCli(["approve", target, ...flags, "--dry-run"], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toContain(prefix);
    expect.soft(preview.stdout).not.toMatch(/Codex rules:|Claude Code soft denials:/);
    const approved = runCli(["approve", target, ...flags], opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect.soft(readdirSync(rules)).toEqual(["local.rules"]);
    expect.soft(JSON.parse(readFileSync(settings, "utf8"))).toEqual({
      ...existing, permissions: { allow: [...existing.permissions.allow, `Bash(toolfab run ${TOOL}:*)`] },
    });

    for (const host of ["claude", "cursor", "codex"] as const) {
      const result = pre(host, `${prefix} 42`, proj, home);
      const call = host === "claude" ? `toolfab run ${TOOL}` : directPath;
      expect(result).toContain(host === "cursor" ? '"permission":"deny"' : '"permissionDecision":"deny"');
      expect(result).toContain(`Run \`${call}\``);
      const executed = host === "claude"
        ? runCli(["run", TOOL], opts)
        : spawnSync(call, [], { cwd: proj, encoding: "utf8" });
      expect(executed.status, executed.stderr).toBe(0);
      expect(executed.stdout).toBe("replacement\n");
    }

    const revoked = runCli(["revoke", target, ...flags], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(JSON.parse(readFileSync(settings, "utf8"))).toEqual(existing);
    expect(readdirSync(rules)).toEqual(["local.rules"]);
    expect(readFileSync(existingRule, "utf8")).toBe("# Existing rules\n");
    expect(pre("claude", prefix, proj, home)).toBe("");
    expect(pre("codex", prefix, proj, home)).toBe("");
    expect(pre("cursor", prefix, proj, home)).toBe('{"permission":"allow"}');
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

  it("can still approve a staged revision of an older tool without replaces", () => {
    const proj = newProj();
    const home = newHome();
    const path = `scripts/agent-tools/${TOOL}`;
    const hash = writeLive(proj, TOOL, "#!/bin/bash\nprintf 'ok\\n'\n");
    registry(proj, [{ name: TOOL, path, status: "approved", approvedSha256: hash }]);
    expect(runCli(["draft", TOOL], { proj, home }).status).toBe(0);
    const approved = runCli(["approve", path], { proj, home });
    expect(approved.status, approved.stderr).toBe(0);
    expect(_readRegistry(join(proj, ".claude/toolfab/registry.json"))?.tools[0]?.replaces).toBeUndefined();
  });
});
