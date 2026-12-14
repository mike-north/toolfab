/**
 * Approved replacement prefixes drive the CLI explanation and installed hooks.
 * Fixtures only write to disposable project and home paths.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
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

describe("documented sudo invocations", () => {
  it.each([
    ["sudo -iu postgres psql --list", true],
    ["sudo -Eu postgres psql --list", true],
    ["sudo -upostgres psql --list", true],
    ["sudo -nT20 psql --list", true],
    ["sudo --close-from=4 --command-timeout 20 --user postgres psql --list", true],
    ["sudo --preserve-env=TERM --non-interactive --user=postgres -- psql --list", true],
    ["sudo --preserve-env psql --list", true],
    ["sudo -k psql --list", true],
    ["sudo -v psql --list", false],
    ["sudo -l", false],
    ["sudo -nll psql --list", false],
    ["sudo --list psql --list", false],
    ["sudo -ne psql --list", false],
    ["sudo --edit -- psql --list", false],
    ["sudoedit -- psql --list", false],
  ] as const)("recognizes the command operand in %s", (command, redirect) => {
    expectReplacement("psql --list", command, redirect);
  });
});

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
    expect.soft(pre(host, `sudo -ne ./${LIVE}`, proj, home), host).not.toContain(':"deny"');
    expect.soft(pre(host, `sudo --list ./${LIVE}`, proj, home), host).not.toContain(':"deny"');
    expect.soft(pre(host, `node -e '0' ./${LIVE}`, proj, home), host).not.toContain(':"deny"');
    expect.soft(pre(host, `command -v ./${LIVE}`, proj, home), host).not.toContain(':"deny"');
  }
  expect(pre("claude", `./${LIVE} --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
  expect(pre("claude", `"${alias}" --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
  expect(pre("claude", `sudo -iu postgres ./${LIVE} --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
});

/** Each runner owns the placement of its option boundary and the meaning of its command operand. */
const launcherCases = {
  "pnpm exec": [
    ["pnpm -s --dir project exec -- eslint .", "eslint .", true],
    ["pnpm exec --silent --filter-prod=web eslint .", "eslint .", true],
    ["pnpm --filter web exec --reporter append-only eslint --help", "eslint --help", true],
    ["pnpm exec eslint -- --help", "eslint -- --help", true],
    ["pnpm --help exec eslint .", "eslint .", false],
    ["pnpm exec --help eslint .", "eslint .", false],
    ["pnpm exec eslint@3.5.3 .", "eslint .", false],
  ],
  "pnpm dlx": [
    ["pnpm -s --reporter=silent dlx --os darwin --cpu=arm64 eslint@3.5.3 .", "eslint .", true],
    ["pnpm dlx --allow-build=tool -- @scope/eslint@next .", "eslint .", true],
    ['pnpm dlx @scope/eslint@"$VERSION" .', "eslint .", true],
    ["pnpm dlx --package=tool -- eslint --help", "eslint --help", true],
    ["pnpm dlx --package tool -- eslint@3.5.3 .", "eslint .", false],
    ["pnpm dlx --version eslint .", "eslint .", false],
  ],
  npx: [
    ["npx --quiet --yes prettier@3.5.3 --write x", "prettier --write", true],
    ["npx -q -y -- @scope/eslint@3.5.3 .", "eslint .", true],
    ['npx prettier@"$VERSION" --write x', "prettier --write", true],
    ["npx --shell bash --package=x eslint --help", "eslint --help", true],
    ["npx -p x -- eslint --package=argument", "eslint --package=argument", true],
    ["npx eslint -- --help", "eslint -- --help", true],
    ["npx --help eslint .", "eslint .", false],
    ["npx -c 'echo value' eslint .", "eslint .", false],
  ],
  "npm exec": [
    ["npm -q exec --yes -- prettier@3.5.3 --write x", "prettier --write", true],
    ["npm exec --offline -- @scope/prettier@next --write x", "prettier --write", true],
    ["npm exec prettier -- --write x", "prettier --write", true],
    ["npm exec prettier -- -- --write x", "prettier -- --write", true],
    ["npm exec prettier --loglevel=silent --package prettier -- --write x", "prettier --write", true],
    ["npm exec prettier --write x", "prettier --write", false],
    ["npm --fetch-retries 1 exec eslint --color=false -- .", "eslint .", true],
    ["npm exec --workspace web --package=x -- eslint --help", "eslint --help", true],
    ["npm exec eslint --help", "eslint --help", false],
    ["npm exec eslint --version", "eslint --version", false],
    ["npm exec -c 'echo value' eslint .", "eslint .", false],
    ["npm exec -p eslint -- eslint .", "eslint .", false],
    ["npm exec -p -- eslint .", "eslint .", true],
  ],
  "yarn exec": [
    ["yarn --cwd project exec -- eslint --help", "eslint --help", true],
    ["yarn --cwd=project exec eslint -- --help", "eslint -- --help", true],
    ["yarn exec eslint --help", "eslint --help", true],
    ["yarn exec --help eslint .", "eslint .", false],
    ["yarn exec eslint@3.5.3 .", "eslint .", false],
  ],
  "yarn dlx": [
    ["yarn --cwd project dlx -q -- eslint@3.5.3 .", "eslint .", true],
    ['yarn --cwd="$WORKSPACE" dlx eslint@3.5.3 .', "eslint .", true],
    ["yarn dlx --quiet @scope/eslint@3.5.3 --help", "eslint --help", true],
    ["yarn dlx -p tool --package=other eslint --help", "eslint --help", true],
    ["yarn dlx --help eslint .", "eslint .", false],
  ],
  bunx: [
    ["bunx --no-install --silent --min-release-age=3600 eslint@3.5.3 .", "eslint .", true],
    ["bunx --no-install --silent --minimum-release-age=3600 eslint@3.5.3 .", "eslint .", true],
    ["bunx -- @scope/eslint@3.5.3 --help", "eslint --help", true],
    ["bunx --cwd project -p tool -- eslint --help", "eslint --help", true],
    ["bunx -- --registry https://registry.npmjs.org --cafile cert.pem --ignore-scripts eslint@next .", "eslint .", true],
    ["bunx --version eslint .", "eslint .", true],
    ["bunx --help eslint .", "eslint .", false],
  ],
  "bun x": [
    ["bun x --cwd project --bun -- eslint@3.5.3 .", "eslint .", true],
    ["bun -- x --no-install eslint .", "eslint .", true],
    ["bun --cwd project x eslint .", "eslint .", false],
    ["bun x --env-file=custom.env --package=tool -- eslint --help", "eslint --help", true],
    ["bun x --silent @scope/eslint@3.5.3 .", "eslint .", true],
    ["bun x --help eslint .", "eslint .", false],
  ],
} as const;

for (const [launcher, cases] of Object.entries(launcherCases)) {
  describe(`launcher grammar for ${launcher}`, () => {
    for (const [command, prefix, redirect] of cases) {
      it(command, () => { expectReplacement(prefix, command, redirect); });
    }
  });
}

describe("Node file operands", () => {
  it.each([
    ['node "$ROOT/scripts/status.js" --json', "*/scripts/status.js --json", true],
    ['node "$ROOT/scripts/status.js" --json', "*/scripts/other.js --json", false],
    ['node --require "$PRELOAD" "$ROOT/scripts/status.js" --json', "*/scripts/status.js --json", true],
    ['node inspect "$ROOT/scripts/status.js" --json', "*/scripts/status.js --json", true],
    ['node --test scripts/a.test.mjs scripts/b.test.mjs', "scripts/b.test.mjs", true],
    ['node --test scripts/a.test.mjs scripts/b.test.mjs', "scripts/a.test.mjs *", false],
    ['node --test --no-test scripts/a.test.mjs scripts/b.test.mjs', "scripts/a.test.mjs *", true],
    ['node --test --no-test --test scripts/a.test.mjs scripts/b.test.mjs', "scripts/b.test.mjs", true],
    ['node --test --test-reporter dot -- scripts/a.test.mjs "$ROOT/scripts/b.test.mjs"', "*/scripts/b.test.mjs", true],
    ['node --test --test-name-pattern demo scripts/a.test.mjs scripts/b.test.mjs', "demo", false],
    ['node scripts/a.test.mjs --test scripts/b.test.mjs', "scripts/b.test.mjs", false],
    ['node --test --help scripts/b.test.mjs', "scripts/b.test.mjs", false],
  ] as const)("projects %s", (command, prefix, redirect) => {
    expectReplacement(prefix, command, redirect);
  });
});

describe("batched command launchers", () => {
  it.each([
    ["printf 'file.ts\\0' | xargs -0 prettier --write", "prettier --write", true],
    ["xargs -0tn4 -P2 -- prettier --write", "prettier --write", true],
    ['xargs --arg-file="$FILE" --delimiter="," --max-args 2 -- prettier --write', "prettier --write", true],
    ["xargs -E prettier -L 1 -s 4096 -o -p -- prettier --write", "prettier --write", true],
    ["xargs -0 --ignore-unknown prettier --write", "prettier --write", false],
    ["xargs --version prettier --write", "prettier --write", false],
    ["xargs --show-limits prettier --write", "prettier --write", true],
    ["xargs -I '{}' prettier --write '{}'", "prettier --write", true],
    ["xargs -I '{}' prettier '{}' --write", "prettier --write", false],
    ["xargs --replace=FILE prettier --write FILE", "prettier --write", true],
    ['xargs -I "$MARKER" prettier --write', "prettier --write", true],
    ["xargs -I @ -R 2 -S 1024 prettier --write @", "prettier --write", true],
    ["xargs -J @ prettier --write @", "prettier --write", true],
    ["xargs -J @ prettier @ --write", "prettier --write", false],
    ["xargs -i@ prettier --write @", "prettier --write", true],
    ["xargs -e -l prettier --write", "prettier --write", true],
    ["xargs -n1 echo prettier --write", "prettier --write", false],
    ["env xargs -0 pnpm exec -- prettier --write", "prettier --write", true],
    ["find src -exec prettier --write {} +", "prettier --write", true],
    [String.raw`find src -type f -name '*.ts' -execdir prettier --write '{}' \;`, "prettier --write", true],
    [String.raw`find src \( -name '*.ts' -o -name '*.tsx' \) -exec env prettier --write {} \;`, "prettier --write", true],
    [String.raw`find src -exec printf '%s' {} \; -execdir prettier --write {} +`, "prettier --write", true],
    [String.raw`find src -exec prettier + --write {} \;`, "prettier + --write", true],
    [String.raw`find src -exec echo -exec prettier --write {} \;`, "prettier --write", false],
    [String.raw`find src -name -exec -name prettier -name --write -name '{}' -name \;`, "prettier --write", false],
    [String.raw`find src -exec prettier '{}' --write \;`, "prettier --write", false],
    [String.raw`find src -exec '{}prettier' --write \;`, "prettier --write", false],
    ["find src -exec prettier --write ;", "prettier --write", false],
    ["find src -exec prettier --write +", "prettier --write", false],
    ["find src -exec prettier --write {} {} +", "prettier --write", false],
    ["find src -exec echo prettier --write {} +", "prettier --write", false],
  ] as const)("identifies the selected command in %s", (command, prefix, redirect) => {
    expectReplacement(prefix, command, redirect);
  });
});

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

  it.each(["claude", "cursor", "codex"] as const)("matches interpreter-run script files in %s", (host) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{
      name: TOOL, path: LIVE, status: "approved",
      replaces: ["./status.sh detail", "./status.mjs detail"],
    }]);
    const denial = host === "cursor" ? '"permission":"deny"' : '"permissionDecision":"deny"';
    for (const command of [
      "./status.sh detail",
      "./status.mjs detail",
      "bash ./status.sh detail",
      "sh ./status.sh detail",
      "zsh ./status.sh detail",
      "source ./status.sh detail",
      ". ./status.sh detail",
      "node ./status.mjs detail",
      "env -i bash -x -- ./status.sh detail",
      "sh -x ./status.sh detail",
      "source -- ./status.sh detail",
      ". -- ./status.sh detail",
      "node -r ./preload.cjs ./status.mjs detail",
      "node --require=./preload.cjs ./status.mjs detail",
      "node -- ./status.mjs detail",
    ]) {
      expect.soft(pre(host, command, proj, home), command).toContain(denial);
    }
    for (const command of [
      "bash ./status.sh summary",
      "cat ./status.sh detail",
      "bash -c 'printf %s' ./status.sh detail",
      "bash -s ./status.sh detail",
      "node -e 'console.log(0)' ./status.mjs detail",
      "node -r ./status.mjs detail",
    ]) {
      expect.soft(pre(host, command, proj, home), command).not.toContain(denial);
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
    ["printf report", "timeout 5 printf report", true],
    ["kubectl get pods", "gtimeout 15s kubectl get pods", true],
    ["printf report", '"/opt/homebrew/bin/gtimeout" --kill-after="$AFTER" "$LIMIT" printf report', true],
    ["printf report", 'genv --split-string= gnice -n"$LEVEL" printf report', true],
    ["printf report", "gnohup printf report", true],
    ["printf report", 'gtime -o "$LOG" printf report', true],
    ["git status", "/usr/bin/time -h git status", true],
    ["git status", "/usr/bin/time -l git status", true],
    ["git status", "/usr/bin/time -p git status", true],
    ["git status", "/usr/bin/time -alhp git status", true],
    ["git status", '/usr/bin/time -alho "$LOG" git status', true],
    ["git status", "/usr/bin/time -Z git status", false],
    ["git status", "gtime -l git status", false],
    ["git status", "gtime --help git status", false],
    ["printf report", "gcommand printf report", false],
    ["printf report", 'SECONDS_LIMIT=5; timeout "$SECONDS_LIMIT" printf report', true],
    ["printf report", "timeout -- $SECONDS_LIMIT printf report", true],
    ["printf report", 'timeout --kill-after="$AFTER" "$SECONDS_LIMIT" printf report', true],
    ["git status", "stdbuf -oL git status", true],
    ["git status", 'gstdbuf --output="$MODE" git status', true],
    ["git status", "stdbuf -i 0 --output=L --error=0 -- git status", true],
    ["git status", "stdbuf -- git status", false],
    ["git status", "stdbuf --help git status", false],
    ["git status", "stdbuf -oL printf git status", false],
    ["git status", "gnohup -- git status", true],
    ["git status", "gnohup --version git status", false],
    ["git status", "gnice --version git status", false],
    ["git status", "gtimeout --version 5 git status", false],
    ["git status", 'genv --argv0="$NAME" --list-signal-handling git status', true],
    ["git status", 'genv --block-signal="$SIGNAL" --ignore-signal git status', true],
    ["git status", "genv --block-signal printf git status", false],
    ["git status", "genv --null git status", false],
    ["printf report", 'env --unset="$NAME" printf report', true],
    ["printf report", 'sudo -u"$USER" printf report', true],
    ["printf report", 'sudo LABEL="$LABEL" printf report', true],
    ["printf report", 'env --split-string="$WORDS" printf report', false],
    ["printf report", 'timeout "$SECONDS_LIMIT" "$TARGET" printf report', false],
    ["printf report", 'timeout 5 "$TARGET" printf report', false],
    ["scripts/report.mjs detail", 'node --env-file "$ENV_FILE" scripts/report.mjs detail', true],
    ["scripts/report.mjs detail", 'ENV_FILE=local.env; node --env-file="$ENV_FILE" scripts/report.mjs detail', true],
    ["scripts/report.mjs detail", "node --conditions=$MODE scripts/report.mjs detail", true],
    ["scripts/report.mjs detail", 'node --eval="$JS" scripts/report.mjs detail', false],
    ["scripts/report.mjs detail", 'node "$SWITCH" scripts/report.mjs detail', false],
    ["./legacy-report.sh", 'bash --rcfile "$RC" ./legacy-report.sh', true],
    ["./legacy-report.sh", 'bash --rcfile "$RC" -c "$CODE" ./legacy-report.sh', false],
    ["./legacy-report.sh", 'bash -O "$OPTION" -c "$CODE" ./legacy-report.sh', false],
    ["scripts/generate-*.sh --check", 'bash scripts/generate-"$TARGET".sh --check', true],
    ["scripts/generate-*.sh --check", "bash scripts/generate-*.sh --check", true],
    ["scripts/generate-*.sh --check", 'bash -- scripts/generate-"$TARGET".sh --check', true],
    ["scripts/generate-*.sh --check", 'bash -c ":" scripts/generate-"$TARGET".sh --check', false],
    ["scripts/generate-*.sh --check", 'bash scripts/publish-"$TARGET".sh --check', false],
    ["scripts/generate-*.sh --check", 'bash "$OPTION" scripts/generate-site.sh --check', false],
    ["printf report", 'nice --adjustment="$LEVEL" printf report', true],
    ["printf report", 'nice -n"$LEVEL" printf report', true],
    ["./scripts/legacy-*.sh detail", './scripts/legacy-"$TASK".sh detail', true],
    ["./scripts/legacy-*.sh detail", "./scripts/legacy-*.sh detail", true],
    ["./scripts/legacy-*.sh detail", 'env ./scripts/legacy-"$TASK".sh detail', true],
    ["./scripts/legacy-report.sh detail", '"$SCRIPT" detail', true],
    ["./scripts/legacy-*.sh detail", './scripts/current-"$TASK".sh detail', false],
    ["--unknown detail", "env --unknown detail", false],
    ["eslint .", "pnpm exec eslint .", true],
    ["eslint .", 'pnpm -F "$WORKSPACE" exec -- eslint .', true],
    ["eslint .", "pnpm exec -r -- eslint .", true],
    ["eslint .", 'pnpm dlx --package="$LINTER" -- eslint .', true],
    ["eslint .", "npx -y -p eslint -- eslint .", true],
    ["eslint .", "npm --workspace frontend exec --package eslint -- eslint .", true],
    ["eslint .", "yarn exec -- eslint .", true],
    ["eslint .", "yarn dlx -q -p eslint -- eslint .", true],
    ["eslint .", "bunx --bun --no-install -p eslint -- eslint .", true],
    ["eslint .", 'bun x --cwd "$PROJECT" -- eslint .', true],
    ["eslint .", "env command pnpm exec npx -- eslint .", true],
    ["eslint .", "pnpm exec pnpm dlx --package eslint -- eslint .", true],
    ["eslint --help", "npm exec -- eslint --help", true],
    ["eslint .", "pnpm exec --help eslint .", false],
    ["eslint .", "pnpm run eslint .", false],
    ["eslint .", "npm run eslint .", false],
    ["eslint .", "npm exec --call 'printf report' eslint .", false],
    ["* detail", 'npx --call="$SOURCE" detail', false],
    ["eslint .", "yarn dlx --help eslint .", false],
    ["eslint .", "bunx --help eslint .", false],
    ["eslint .", "bun run eslint .", false],
    ["exec eslint .", "pnpm exec eslint .", false],
    ["scripts/report.mjs detail", "node inspect scripts/report.mjs detail", true],
    ["scripts/report.mjs detail", "node -- inspect scripts/report.mjs detail", true],
    ["scripts/report.mjs detail", "node inspect --port=9333 --require ./preload.cjs scripts/report.mjs detail", true],
    ["scripts/report-*.mjs detail", 'node inspect scripts/report-"$TASK".mjs detail', true],
    ["scripts/report.mjs detail", "node --inspect scripts/report.mjs detail", true],
    ["scripts/report.mjs detail", 'node --inspect-brk="$PORT" scripts/report.mjs detail', true],
    ["scripts/report.mjs detail", "node --inspect-brk scripts/report.mjs detail", true],
    ["scripts/report.mjs detail", "node inspect -p 42 scripts/report.mjs detail", false],
    ["localhost:9229 detail", "node inspect localhost:9229 detail", false],
    ["inspect scripts/report.mjs", "node inspect scripts/report.mjs detail", false],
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
    ["curl", 'curl -fsS --output="$TMPDIR/health.json" http://localhost:3000/health', false],
    ["curl", 'curl -fsS --output "$TMPDIR/health.json" http://localhost:3000/health', false],
    ["curl", 'curl -fsS "http://localhost:$PORT/health"', false],
    ["curl", 'curl --url="http://127.0.0.1:$PORT/$ENDPOINT"', false],
    ["wget", 'wget --output-document="$TMPDIR/health.json" "http://localhost:3000/$ENDPOINT"', false],
    ["curl", 'curl -fsS --output="$TMPDIR/health.json" "http://$HOST:3000/health"', true],
    ["curl", 'curl -fsS "http://localhost:$USER@example.com/health"', true],
    ["curl", 'curl -fsS "http://localhost$SUFFIX/health"', true],
    ["curl", 'curl -fsS "http://localhost:$PORT/health" "http://$HOST/status"', true],
    ["curl", "curl --noproxy '*' http://localhost:3000/health", false],
    ["curl", 'curl --noproxy="$NO_PROXY" --retry-delay 1 --max-redirs 2 http://localhost:3000/health', false],
    ["curl", 'curl -fsS -r0-7 --etag-save "$TMPDIR/etag" --url-query "name=value" http://127.0.0.1:3000/health', false],
    ["curl", "curl -4I --http2 --no-buffer http://localhost:3000/health", false],
    ["curl", "curl -fsS --no-location http://localhost:3000/health", false],
    ["curl", "curl --no-progress-meter --no-compressed --no-proxy-insecure http://127.0.0.1/health", false],
    ["curl", "curl --buffer --keepalive --progress-meter http://localhost:3000/health", false],
    ["curl", "curl --no-location http://example.test/health", true],
    ["curl", "curl --no-location http://localhost/health --next http://example.test/health", true],
    ["curl", "curl --no-next http://localhost/health", true],
    ["curl", "curl --no-output http://localhost/health", true],
    ["curl", "curl 'http://localhost:3000/{health,ready}'", false],
    ["curl", "curl 'http://127.0.0.1:3000/probe[1-3]?type={a,b}'", false],
    ["curl", "curl 'localhost:3000?route={health,ready}'", false],
    ["curl", "curl 'http://{localhost,example.test}:3000/health'", true],
    ["curl", "curl 'http://localhost[1-3]/health'", true],
    ["curl", "curl 'http://localhost:3000@example.test/{health,ready}'", true],
    ["curl", "curl 'http://example.test/{localhost,ready}'", true],
    ["curl", "curl --not-a-curl-option http://localhost:3000/health", true],
    ["curl", "curl --config transfer.conf http://localhost:3000/health", true],
    ["wget", "wget --no-proxy -qO- http://localhost:3000/health", false],
    ["wget", "wget --proxy=off -qO- http://localhost:3000/health", false],
    ["wget", "wget -nc -qO- http://localhost:3000/health", false],
    ["wget", "wget --connect-timeout=5 -qO- http://localhost:3000/health", false],
    ["wget", 'wget --read-timeout "$LIMIT" --dns-timeout 2 -qO- http://localhost:3000/health', false],
    ["wget", 'wget -q --no-cache --retry-connrefused -w1 --bind-address=127.0.0.1 -- "http://127.0.0.1:3000/health?probe=[ready]"', false],
    ["wget", 'wget --no-proxy "http://localhost:$PORT/health?checks={live,ready}"', false],
    ["wget", "wget --no-proxy -qO- http://example.test/localhost", true],
    ["wget", "wget --no-proxy http://localhost:3000@example.test/health", true],
    ["wget", "wget --input-file=urls.txt http://localhost:3000/health", true],
    ["wget", "wget -qiurls.txt http://localhost:3000/health", true],
    ["wget", "wget --config=wgetrc http://localhost:3000/health", true],
  ] as const)("limits the download exemption to loopback URL operands in %s", (prefix, command, redirect) => {
    const proj = newProj();
    const home = newHome();
    registry(proj, [{ name: TOOL, path: LIVE, status: "approved", replaces: [prefix] }]);
    for (const host of ["claude", "cursor", "codex"] as const) {
      expect.soft(pre(host, command, proj, home).includes(':"deny"'), `${host}: ${command}`).toBe(redirect);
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
    ["curl", "curl http://localhost:8080/report -o report.json", false],
    ["curl", "curl --url=http://localhost/report", false],
    ["curl https://example.com/report", "curl https://example.com/report -o localhost-sample.json", true],
    ["curl", 'curl -H "X-Reference: http://localhost/report" https://example.com/report', true],
    ["curl", 'curl --header="X-Reference: http://127.0.0.1/report" https://example.com/report', true],
    ["curl", "curl http://localhost/report --url https://example.com/report", true],
    ["wget", "wget --output-document http://localhost/report https://example.com/report", true],
    ["wget", "wget --output-document report.json http://127.0.0.1/report", false],
    ["curl", "curl http://127.23.45.67/health", false],
    ["wget", "wget -O report http://127.255.255.255/health", false],
    ["curl", "curl 'http://[::1]:8080/health'", false],
    ["wget", "wget 'http://[::1]/health'", false],
    ["curl", "curl http://128.0.0.1/health", true],
    ["curl", "curl 'http://[::2]/health'", true],
    ["curl", "curl http://127.0.0.1:8080/report", false],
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
    ["git status", "exec git status"],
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

  it.each([
    ...["bash", "sh", "zsh", "ksh", "dash"].flatMap((shell) => [
      ["./legacy-report.sh", `${shell} -n ./legacy-report.sh`, false],
      ["./legacy-report.sh", `${shell} -o noexec ./legacy-report.sh`, false],
      ["./legacy-report.sh", `${shell} -x ./legacy-report.sh`, true],
    ] as const),
    ["./legacy-report.sh", "bash -nx +n ./legacy-report.sh", true],
    ["./legacy-report.sh", "bash --version ./legacy-report.sh", false],
    ["./legacy-report.sh", "bash --dump-strings ./legacy-report.sh", false],
    ["./legacy-report.sh", "bash -D ./legacy-report.sh", false],
    ["./legacy-report.sh", "zsh --noexec ./legacy-report.sh", false],
    ["./legacy-report.sh", "source --unknown ./legacy-report.sh", false],
    ["./legacy-report.sh", 'source -p "$SEARCH" -- ./legacy-report.sh', true],
    ["./status.mjs", "node --prof-process ./status.mjs", false],
    ["./status.mjs", "node --check ./status.mjs", false],
    ["./status.mjs", "node --test ./status.mjs", true],
  ] as const)("identifies file execution for %s in %s", (prefix, command, redirect) => {
    expectReplacement(prefix, command, redirect);
  });
});
describe("replacement matching limits", () => {
  it.each([
    ["arguments of an xargs target", "printf '%s\\n' --short | xargs printf git status"],
    ["a bash -c payload", "bash -c 'git status'"],
    ["an sh -c payload", "sh -c 'git status'"],
    ["a zsh -c payload", "zsh -c 'git status'"],
    ["a Zsh noglob wrapper", "noglob git status"],
    ["arguments of a stdbuf target", "stdbuf -oL printf git status"],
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
  it.each([
    ["node report.mjs", false],
    ["node ./report.mjs", false],
    ['node "./quoted report.mjs"', false],
    ['node --test "quoted report.mjs" ordinary.mjs', true],
    ["source -p fixtures report.sh", false],
    ["source -p . report.sh", true],
    ["bash report.sh", false],
    ["sh report.sh", false],
    ["node report.sh", true],
    ["node ordinary.mjs detail", true],
  ] as const)("uses interpreter script lookup for %s", (command, redirect) => {
    const proj = newProj();
    const home = newHome();
    const bin = join(proj, "fixtures");
    mkdirSync(bin);
    const source = "#!/bin/bash\nprintf 'report\\n'\n";
    const module = "#!/usr/bin/env node\nconsole.log('report');\n";
    writeFileSync(join(proj, "report.mjs"), module);
    symlinkSync("report.mjs", join(proj, "quoted report.mjs"));
    writeFileSync(join(bin, "report.sh"), source);
    writeFileSync(join(proj, "ordinary.mjs"), module);
    registry(proj, [
      { name: "report", path: "report.mjs", status: "approved", approvedSha256: sha256Hex(module),
        replaces: ["report.mjs", "./ordinary.mjs", "./ordinary.mjs detail"] },
      { name: "shell-report", path: "fixtures/report.sh", status: "approved", approvedSha256: sha256Hex(source),
        replaces: ["report.sh"] },
    ]);
    const path = [bin, process.env["PATH"]].filter(Boolean).join(delimiter);
    for (const host of ["claude", "cursor", "codex"] as const) {
      const outcome = pre(host, command, proj, home, GATE, proj, path);
      expect.soft(outcome.includes(':"deny"'), host).toBe(redirect);
    }
    const check = runCli(["check", command], { proj, home, cwd: proj, env: { PATH: path } });
    expect(check.status, check.stderr).toBe(0);
    expect(check.stdout.includes("would redirect")).toBe(redirect);
  });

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
      expect.soft(pre(host, `env -i bash ${live}`, proj, home)).not.toContain(':"deny"');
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
