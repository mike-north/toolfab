/**
 * Approved replacement prefixes drive the CLI explanation and installed hooks.
 * Fixtures only write to disposable project and home paths.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, statSync, symlinkSync, writeFileSync } from "node:fs";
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
  }
  expect(pre("claude", `./${LIVE} --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
  expect(pre("claude", `"${alias}" --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
  expect(pre("claude", `sudo -iu postgres ./${LIVE} --version`, proj, home)).toContain(`toolfab run ${TOOL}`);
});

it("keeps the documented comments registration specific to comment reads", () => {
  const proj = newProj();
  const home = newHome();
  const reference = readFileSync(join(REPO_ROOT, "docs/toolfab/registration-emission.md"), "utf8");
  const example = /^```json\n([\s\S]*?)^```/m.exec(reference)?.[1] ?? "";
  writeFileSync(join(proj, ".claude/toolfab/registry.json"), `{"version":1,"tools":[${example}]}`);

  for (const host of ["claude", "cursor", "codex"] as const) {
    expect.soft(pre(host, "gh pr view 42 --json title", proj, home), host).not.toContain(':"deny"');
    expect.soft(pre(host, "gh pr view 42 --comments", proj, home)).toContain("pr-comments");
    expect.soft(pre(host, "gh api repos/acme/widgets/pulls/42/comments", proj, home)).toContain("pr-comments");
  }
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
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("normal permission flow");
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
    ["git status", "gtime --help git status", false],
    ["printf report", "gcommand printf report", false],
    ["printf report", 'SECONDS_LIMIT=5; timeout "$SECONDS_LIMIT" printf report', true],
    ["printf report", "timeout -- $SECONDS_LIMIT printf report", true],
    ["printf report", 'timeout --kill-after="$AFTER" "$SECONDS_LIMIT" printf report', true],
    ["printf report", 'nice --adjustment="$LEVEL" printf report', true],
    ["printf report", 'nice -n"$LEVEL" printf report', true],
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
    ["./scripts/legacy-*.sh detail", './scripts/legacy-"$TASK".sh detail', true],
    ["./scripts/legacy-*.sh detail", "./scripts/legacy-*.sh detail", true],
    ["./scripts/legacy-*.sh detail", 'env ./scripts/legacy-"$TASK".sh detail', true],
    ["./scripts/legacy-report.sh detail", '"$SCRIPT" detail', true],
    ["./scripts/legacy-*.sh detail", './scripts/current-"$TASK".sh detail', false],
    ["--unknown detail", "env --unknown detail", false],
    ["* detail", 'env --unmodeled="$OPTIONS" detail', false],
    ["* detail", 'env -- --program-"$VARIANT" detail', true],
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
    ["./status.mjs", "node --prof-process ./status.mjs", false],
    ["./status.mjs", "node --check ./status.mjs", false],
    ["./status.mjs", "node --test ./status.mjs", true],
    ["curl", "curl http://localhost:8080/report -o report.json", false],
    ["curl", "curl http://127.0.0.1:8080/report", false],
    ["curl", "curl --url=http://localhost/report", false],
    ["curl https://example.com/report", "curl https://example.com/report -o localhost-sample.json", true],
    ["curl", 'curl -H "X-Reference: http://localhost/report" https://example.com/report', true],
    ["curl", 'curl --header="X-Reference: http://127.0.0.1/report" https://example.com/report', true],
    ["curl", "curl http://localhost/report --url https://example.com/report", true],
    ["curl", "curl http://localhost.example.com/report", true],
    ["curl", "curl http://localhost@example.com/report", true],
    ["wget", "wget --output-document http://localhost/report https://example.com/report", true],
    ["wget", "wget --output-document report.json http://127.0.0.1/report", false],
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
    ["git status", "exec git status"],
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
    writeFileSync(join(bin, "report.sh"), source);
    writeFileSync(join(proj, "ordinary.mjs"), module);
    registry(proj, [
      { name: "report", path: "report.mjs", status: "approved", approvedSha256: sha256Hex(module),
        replaces: ["report.mjs", "./ordinary.mjs detail"] },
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

  it.each([false, true])("prints rename recovery for the intended root-level script (ambiguous identity: %s)", (ambiguous) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const regPath = join(proj, ".claude/toolfab/registry.json");
    const settings = join(proj, ".claude/settings.json");
    const other = "scripts/use-only-toolfab-to-run/root-script";
    const drafted = runCli(["draft", "report", "--replaces", "git status"], opts);
    expect(drafted.status, drafted.stderr).toBe(0);
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace('"path": "scripts/use-only-toolfab-to-run/report"', '"path": "root-script"'));
    for (const args of [
      ["approve", "./root-script"],
      ["draft", "root-script", "--replaces", "git branch"],
      ["approve", other],
    ]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }
    const edited = readFileSync(regPath, "utf8").replace('"name": "report"', '"name": "edited"');
    writeFileSync(regPath, ambiguous ? edited.replace('"approvedName": "root-script"', '"approvedName": "report"') : edited);

    const refusal = runCli(["approve", "./root-script", "--dry-run"], opts);
    const advice = /\x60toolfab revoke ([^\x60]+)\x60/.exec(refusal.stderr)?.[1];
    expect(refusal.status).toBe(1);
    expect.soft(advice).toBe(ambiguous ? "./root-script" : "report");
    expect(advice).toBeDefined();
    const revoked = runCli(["revoke", advice ?? ""], opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect.soft(existsSync(join(proj, "root-script"))).toBe(false);
    expect.soft(existsSync(join(proj, other))).toBe(true);
    expect.soft(readFileSync(settings, "utf8")).toContain("Bash(toolfab run root-script:*)");
    expect.soft(readFileSync(settings, "utf8")).not.toContain("Bash(toolfab run report:*)");
  });

  it.each(["approve", "revoke"] as const)("keeps the personal grant when operating on a retired home-project tool with %s", (operation) => {
    const home = newHome();
    const opts = { proj: home, home };
    const projectLive = "scripts/use-only-toolfab-to-run/report";
    const personalLive = "use-only-toolfab-to-run/report";
    const regPath = join(home, ".claude/toolfab/registry.json");
    const settings = join(home, ".claude/settings.json");
    const reportGrant = "Bash(toolfab run report:*)";
    for (const args of [["draft", "report", "--replaces", "git status"], ["approve", projectLive]]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace('"name": "report"', '"name": "renamed"'));
    const refusal = runCli(["approve", projectLive], opts);
    const advice = /\x60toolfab (revoke [^\x60]+)\x60/.exec(refusal.stderr)?.[1];
    expect(advice).toBeDefined();
    for (const args of [
      (advice ?? "").split(" "),
      ["draft", "report", "--user", "--replaces", "git branch"],
      ["approve", personalLive, "--user"],
    ]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }
    expect(readFileSync(settings, "utf8")).toContain(reportGrant);
    if (operation === "approve") {
      const revision = runCli(["draft", "renamed", "--replaces", "git status"], opts);
      expect(revision.status, revision.stderr).toBe(0);
    }
    const preview = runCli([operation, projectLive, "--dry-run"], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect.soft(preview.stdout).not.toContain(`Previous rule to remove: ${reportGrant}`);
    expect.soft(preview.stdout).not.toContain("yes (would be removed)");
    const applied = runCli([operation, projectLive], opts);
    expect(applied.status, applied.stderr).toBe(0);
    expect.soft(readFileSync(settings, "utf8")).toContain(reportGrant);
    if (operation === "approve") {
      expect.soft(readFileSync(settings, "utf8")).toContain("Bash(toolfab run renamed:*)");
      expect.soft(applied.stdout).toContain(`Kept the previous rule ${reportGrant} because another approved tool uses it.`);
      expect.soft(applied.stdout).not.toContain("Removed the previous rule");
    }
    expect.soft(runCli(["run", "report", "--help"], opts).stderr).toContain("usage: report");
  });

  it.each([false, true])("migrates same-named legacy approvals and revokes only the requested scope (user: %s)", (userRevoke) => {
    const proj = newProj();
    const other = newProj();
    const home = newHome();
    const name = "report";
    const projectLive = "scripts/use-only-toolfab-to-run/report";
    const personalLive = "use-only-toolfab-to-run/report";
    const personalPath = join(home, ".config/toolfab", personalLive);
    const scopes = [
      { project: proj, flags: [], state: join(proj, ".claude/toolfab"), live: projectLive, prefix: "git status", output: "project" },
      { project: other, flags: ["--user"], state: join(home, ".config/toolfab"), live: personalLive, prefix: "git branch", output: "personal" },
    ];
    // Recreate the stored shape of approvals made before replacement prefixes
    // existed, with separate live files and grants established by the CLI.
    for (const scope of scopes) {
      const options = { proj: scope.project, home };
      const drafted = runCli(["draft", name, ...scope.flags, "--replaces", scope.prefix], options);
      expect(drafted.status, drafted.stderr).toBe(0);
      writeFileSync(join(scope.state, "staging", name), `#!/bin/bash\nprintf '%s\\n' '${scope.output}'\n`);
      const approved = runCli(["approve", scope.live, ...scope.flags], options);
      expect(approved.status, approved.stderr).toBe(0);
      const registryPath = join(scope.state, "registry.json");
      writeFileSync(registryPath, readFileSync(registryPath, "utf8").replace(/      "replaces": \[[^\]]*\],\n/, '      "covers": ["legacy"],\n'));
      expect(readFileSync(registryPath, "utf8")).not.toContain('"replaces"');
    }
    const options = { proj, home };
    for (const scope of scopes) {
      const drafted = runCli(["draft", name, ...scope.flags, "--replaces", scope.prefix], options);
      expect(drafted.status, drafted.stderr).toBe(0);
      const approved = runCli(["approve", scope.live, ...scope.flags], options);
      expect(approved.status, approved.stderr).toBe(0);
    }

    expect(runCli(["run", name], options).stdout).toBe("project\n");
    expect(runCli(["run", name], { proj: other, home }).stdout).toBe("personal\n");
    expect(runCli(["check", "git status"], options).stdout).toContain("would redirect");
    expect(runCli(["check", "git branch"], options).stdout).not.toContain("would redirect");
    expect(runCli(["check", "git branch"], { proj: other, home }).stdout).toContain("would redirect");
    for (const host of ["claude", "cursor", "codex"] as const) {
      expect(pre(host, "git status", proj, home)).toContain(`Run \`${host === "claude" ? "toolfab run report" : projectLive}\``);
      expect(pre(host, "git branch", proj, home)).not.toContain(':"deny"');
      expect(pre(host, "git branch", other, home)).toContain(`Run \`${host === "claude" ? "toolfab run report" : personalPath}\``);
    }

    const revoked = runCli(["revoke", name, ...(userRevoke ? ["--user"] : [])], options);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(existsSync(join(proj, projectLive))).toBe(userRevoke);
    expect(existsSync(personalPath)).toBe(!userRevoke);
    expect(runCli(["run", name], userRevoke ? options : { proj: other, home }).stdout).toBe(userRevoke ? "project\n" : "personal\n");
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

  it("refuses draft and approve after an approved name is edited and revokes the recorded grant", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const original = "shared-name";
    const renamed = "first-tool";
    const live = `scripts/use-only-toolfab-to-run/${original}`;
    const regPath = join(proj, ".claude/toolfab/registry.json");
    const settings = join(proj, ".claude/settings.json");
    expect(runCli(["draft", original, "--replaces", "git status"], opts).status).toBe(0);
    expect(runCli(["approve", live], opts).status).toBe(0);
    expect(runCli(["draft", original, "--replaces", "git branch"], opts).status).toBe(0);
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace(`"name": "${original}"`, `"name": "${renamed}"`));
    const paths = [regPath, settings, join(proj, live)];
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
    expect(existsSync(join(proj, live))).toBe(false);
    expect(readFileSync(settings, "utf8")).not.toContain(original);
  });

  it.each(["project", "user", "older grant"] as const)(
    "keeps the approved invocation after the name field is edited (%s)", (scope) => {
      const proj = newProj();
      const home = newHome();
      const opts = { proj, home };
      const user = scope === "user";
      const flags = user ? ["--user"] : [];
      const state = user ? join(home, ".config", "toolfab") : join(proj, ".claude", "toolfab");
      const regPath = join(state, "registry.json");
      const live = user ? "use-only-toolfab-to-run/report" : "scripts/use-only-toolfab-to-run/report";
      const direct = user ? join(state, live) : live;
      const prefix = "printf report";
      const drafted = runCli(["draft", "report", ...flags, "--replaces", prefix], opts);
      expect(drafted.status, drafted.stderr).toBe(0);
      writeFileSync(join(state, "staging", "report"), "#!/bin/bash\nprintf 'approved report\\n'\n");
      const approved = runCli(["approve", live, ...flags], opts);
      expect(approved.status, approved.stderr).toBe(0);
      const edited = readFileSync(regPath, "utf8").replace('"name": "report"', '"name": "renamed"');
      writeFileSync(regPath, scope === "older grant" ? edited.replace('      "approvedName": "report",\n', "") : edited);
      if (scope === "older grant") expect(_readRegistry(regPath)?.tools[0]?.approvedName).toBeUndefined();

      const refusal = runCli(["approve", live, ...flags], opts);
      expect(refusal.status, refusal.stdout).toBe(1);
      expect(refusal.stderr).toContain('"renamed" was approved as "report"');
      const official = runCli(["run", "report"], opts);
      expect.soft(official.status, official.stderr).toBe(0);
      expect.soft(official.stdout).toBe("approved report\n");
      const unapproved = runCli(["run", "renamed"], opts);
      expect.soft(unapproved.status).not.toBe(0);
      expect.soft(unapproved.stdout).toBe("");
      expect.soft(pre("claude", prefix, proj, home)).toContain("Run `toolfab run report`");
      expect.soft(pre("claude", direct, proj, home)).toContain("Run it as `toolfab run report`");
      const check = runCli(["check", prefix], opts);
      expect.soft(check.stdout).toContain("would redirect this command to `toolfab run report`");
      writeFileSync(join(proj, ".claude", "toolfab", "history.jsonl"), JSON.stringify({
        ts: "2024-01-15T10:30:00Z", command: prefix, exitCode: 0,
      }) + "\n");
      const analyze = runCli(["analyze"], opts);
      expect.soft(analyze.stdout).toContain("`report`");
      expect.soft(analyze.stdout).not.toContain("`renamed`");
      expect.soft(runCli(["list"], opts).stdout).toContain("| report |");
      expect.soft(runCli(["verify", live, ...flags], opts).stdout).toMatch(/^OK\s+report\t/m);

      const inventory = spawnSync(process.execPath, [join(dirname(GATE), "toolfab-inventory.mjs")], {
        input: '{"hook_event_name":"SessionStart"}',
        env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: home, XDG_CONFIG_HOME: "", CLAUDE_TOOLFAB_HOOK: undefined },
        encoding: "utf8",
      });
      expect(inventory.status, inventory.stderr).toBe(0);
      expect.soft(inventory.stdout).toContain("run: toolfab run report");
    },
  );

  it("follows symlinked personal settings when approving and when running the printed rename revoke", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const state = join(home, ".config", "toolfab");
    const regPath = join(state, "registry.json");
    const live = `use-only-toolfab-to-run/${TOOL}`;
    const settings = join(home, ".claude", "settings.json");
    const target = join(home, "shared-settings.json");
    const existingGrant = "Bash(git log:*)";
    const grant = `Bash(toolfab run ${TOOL}:*)`;
    const prefix = "git status";
    writeFileSync(target, JSON.stringify({ permissions: { allow: [existingGrant] } }), { mode: 0o600 });
    symlinkSync("../shared-settings.json", settings);

    const drafted = runCli(["draft", TOOL, "--user", "--replaces", prefix], opts);
    expect(drafted.status, drafted.stderr).toBe(0);
    const approved = runCli(["approve", live, "--user"], opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect(readlinkSync(settings)).toBe("../shared-settings.json");
    expect(readFileSync(target, "utf8")).toContain(grant);
    expect(statSync(target).mode & 0o777).toBe(0o600);
    expect(pre("claude", prefix, proj, home)).toContain('"permissionDecision":"deny"');

    writeFileSync(regPath, readFileSync(regPath, "utf8").replace(`"name": "${TOOL}"`, '"name": "edited-report"'));
    const refused = runCli(["approve", live, "--user"], opts);
    expect(refused.status, refused.stdout).toBe(1);
    const advice = /`toolfab (revoke [^`]+)`/.exec(refused.stderr)?.[1];
    expect(advice, refused.stderr).toBeDefined();
    const revoked = runCli((advice ?? "").split(" "), opts);
    expect(revoked.status, revoked.stderr).toBe(0);

    const contents = readFileSync(target, "utf8");
    expect.soft(contents).not.toContain(grant);
    expect.soft(contents).toContain(existingGrant);
    expect.soft(statSync(target).mode & 0o777).toBe(0o600);
    expect.soft(existsSync(join(state, live))).toBe(false);
    expect.soft(pre("claude", prefix, proj, home)).toBe("");
    expect(readlinkSync(settings)).toBe("../shared-settings.json");
  });

  it.each([false, true])("revokes a renamed personal tool at its custom path by approved name (retry: %s)", (retry) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const state = join(home, ".config/toolfab");
    const registryPath = join(state, "registry.json");
    const settings = join(home, ".claude/settings.json");
    const live = "use-only-toolfab-to-run/custom-report";
    const liveFile = join(state, live);
    const grant = "Bash(toolfab run report:*)";
    const draft = runCli(["draft", "report", "--user", "--replaces", "git status"], opts);
    expect(draft.status, draft.stderr).toBe(0);
    writeFileSync(registryPath, readFileSync(registryPath, "utf8").replace('toolfab-to-run/report"', 'toolfab-to-run/custom-report"'));
    writeFileSync(join(state, "staging/report"), "#!/bin/bash\nprintf 'replacement\\n'\n");
    const approved = runCli(["approve", live, "--user"], opts);
    expect(approved.status, approved.stderr).toBe(0);
    writeFileSync(registryPath, readFileSync(registryPath, "utf8").replace('"name": "report"', '"name": "edited"'));
    expect(readFileSync(settings, "utf8")).toContain(grant);
    expect(runCli(["run", "report"], opts).stdout).toBe("replacement\n");
    const hosts = ["claude", "cursor", "codex"] as const;
    for (const host of hosts) {
      expect(pre(host, "git status", proj, home)).toContain(':"deny"');
    }

    const basename = runCli(["revoke", "custom-report", "--user", "--dry-run"], opts);
    expect.soft(basename.status, basename.stderr).toBe(0);
    expect.soft(basename.stdout).toContain("Tool: report");
    expect.soft(basename.stdout).toContain(liveFile);

    const args = ["revoke", "report", "--user"];
    const preview = runCli([...args, "--dry-run"], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect.soft(preview.stdout).toContain(liveFile);
    expect.soft(preview.stdout).toContain(grant);
    expect.soft(basename.stdout).toBe(preview.stdout);
    if (retry) {
      const interrupted = runCli(args, { ...opts, env: { TOOLFAB_REVOKE_KILL_AFTER: "revoke-registry" } });
      expect(interrupted.status, interrupted.stderr).toBe(9);
      expect.soft(_readRegistry(registryPath)?.tools[0]?.status).toBe("retired");
      expect(existsSync(liveFile)).toBe(true);
    }
    const revoked = runCli(args, opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect.soft(_readRegistry(registryPath)?.tools[0]?.status).toBe("retired");
    expect.soft(existsSync(liveFile)).toBe(false);
    expect.soft(readFileSync(settings, "utf8")).not.toContain(grant);
    const missing = runCli(["run", "report"], opts);
    expect.soft(missing.status).toBe(127);
    expect.soft(missing.stderr).toContain('no tool named "report"');
    for (const host of hosts) {
      expect.soft(pre(host, "git status", proj, home)).not.toContain(':"deny"');
    }
  });

  it("refuses an ambiguous approved name and accepts an explicit personal path", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const state = join(home, ".config/toolfab");
    const registryPath = join(state, "registry.json");
    const liveDir = "use-only-toolfab-to-run";
    mkdirSync(join(state, liveDir), { recursive: true });
    const entries = ["first", "second"].map((name) => ({
      name, approvedName: "report", status: "approved", path: `${liveDir}/${name}`,
    }));
    const original = JSON.stringify({ version: 1, tools: entries });
    writeFileSync(registryPath, original);
    for (const entry of entries) {
      writeFileSync(join(state, entry.path), "#!/bin/bash\nexit 0\n");
    }
    const ambiguous = runCli(["revoke", "report", "--user"], opts);
    expect.soft(ambiguous.status).toBe(1);
    expect.soft(ambiguous.stderr).toContain('more than one user registry entry is named "report"');
    expect.soft(readFileSync(registryPath, "utf8")).toBe(original);
    for (const entry of entries) {
      expect.soft(existsSync(join(state, entry.path))).toBe(true);
    }

    const firstPath = `${liveDir}/first`;
    const explicit = runCli(["revoke", firstPath, "--user"], opts);
    expect(explicit.status, explicit.stderr).toBe(0);
    expect.soft(existsSync(join(state, firstPath))).toBe(false);
    expect.soft(existsSync(join(state, liveDir, "second"))).toBe(true);
  });

  it.each([
    { pathKind: "default", reDraftAs: "branch-report" },
    { pathKind: "default", reDraftAs: "edited-report" },
    { pathKind: "custom", reDraftAs: "branch-report" },
    { pathKind: "custom", reDraftAs: "edited-report" },
  ])("recovers a renamed personal tool at its $pathKind path as $reDraftAs using the printed commands", ({ pathKind, reDraftAs }) => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const original = "branch-report";
    const defaultPath = `use-only-toolfab-to-run/${original}`;
    const live = pathKind === "custom" ? `${defaultPath}-v1` : defaultPath;
    const state = join(home, ".config/toolfab");
    const regPath = join(state, "registry.json");
    const settings = join(home, ".claude/settings.json");
    const prefix = "git status";
    const drafted = runCli(["draft", original, "--user", "--replaces", prefix], opts);
    expect(drafted.status, drafted.stderr).toBe(0);
    if (pathKind === "custom") {
      writeFileSync(regPath, readFileSync(regPath, "utf8").replace(`"path": "${defaultPath}"`, `"path": "${live}"`));
    }
    const approved = runCli(["approve", live, "--user"], opts);
    expect(approved.status, approved.stderr).toBe(0);
    const revision = runCli(["draft", original, "--user", "--replaces", "git branch"], opts);
    expect(revision.status, revision.stderr).toBe(0);
    writeFileSync(regPath, readFileSync(regPath, "utf8").replace(`"name": "${original}"`, '"name": "edited-report"'));
    expect(pre("claude", prefix, proj, home)).toContain('"permissionDecision":"deny"');
    expect(readFileSync(settings, "utf8")).toContain(`Bash(toolfab run ${original}:*)`);

    const refused = runCli(["approve", live, "--user"], opts);
    expect(refused.status, refused.stdout).toBe(1);
    const advice = /`toolfab (revoke [^`]+)`/.exec(refused.stderr)?.[1];
    expect(advice, refused.stderr).toBeDefined();
    const revoked = runCli((advice ?? "").split(" "), opts);
    expect(revoked.status, revoked.stderr).toBe(0);
    expect(existsSync(join(state, live))).toBe(false);
    expect(readFileSync(settings, "utf8")).not.toContain(`Bash(toolfab run ${original}:*)`);
    expect(pre("claude", prefix, proj, home)).toBe("");

    const redrafted = runCli(["draft", reDraftAs, "--user", "--replaces", "git log"], opts);
    expect(redrafted.status, redrafted.stderr).toBe(0);
    expect.soft(_readRegistry(regPath)?.tools).toHaveLength(1);
    writeFileSync(join(state, "staging", reDraftAs), "#!/bin/bash\nprintf 'recovered\\n'\n");
    const approvalAdvice = /^  4\. toolfab (approve .* --dry-run)$/m.exec(redrafted.stdout)?.[1];
    expect(approvalAdvice, redrafted.stdout).toBeDefined();
    const approvalArgs = (approvalAdvice ?? "").split(" ");
    const preview = runCli(approvalArgs, opts);
    expect(preview.status, preview.stderr).toBe(0);
    const reapproved = runCli(approvalArgs.slice(0, -1), opts);
    expect(reapproved.status, reapproved.stderr).toBe(0);
    expect(_readRegistry(regPath)?.tools).toEqual([
      expect.objectContaining({ name: reDraftAs, path: live, status: "approved", replaces: ["git log"] }),
    ]);
    const rules = readFileSync(settings, "utf8");
    expect(rules).toContain(`Bash(toolfab run ${reDraftAs}:*)`);
    if (reDraftAs !== original) expect(rules).not.toContain(`Bash(toolfab run ${original}:*)`);
    expect.soft(pre("claude", "git log", proj, home)).toContain('"permissionDecision":"deny"');
    expect.soft(pre("claude", "git branch", proj, home)).toBe("");
    expect(pre("claude", prefix, proj, home)).toBe("");
    const executed = runCli(["run", reDraftAs], opts);
    expect(executed.status, executed.stderr).toBe(0);
    expect(executed.stdout).toBe("recovered\n");
  });

  it("drafts and approves a home project tool whose name was used by a quarantined legacy approval", () => {
    const home = newHome();
    const opts = { proj: home, home };
    const staged = join(home, ".claude", "toolfab", "staging");
    mkdirSync(staged, { recursive: true });
    registry(home, [{ name: TOOL, path: `./tools/${TOOL}`, status: "approved", replaces: ["git status"] }]);

    const drafted = runCli(["draft", TOOL, "--replaces", "git branch"], opts);
    expect(drafted.status, drafted.stderr).toBe(0);
    writeFileSync(join(staged, TOOL), "#!/bin/bash\nprintf 'home project\\n'\n");
    const approvalAdvice = /^  4\. toolfab (approve .* --dry-run)$/m.exec(drafted.stdout)?.[1];
    expect(approvalAdvice, drafted.stdout).toBeDefined();
    const approvalArgs = (approvalAdvice ?? "").split(" ");
    const preview = runCli(approvalArgs, opts);
    expect(preview.status, preview.stderr).toBe(0);
    const approved = runCli(approvalArgs.slice(0, -1), opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect(pre("claude", "git branch", home, home)).toContain('"permissionDecision":"deny"');
    expect(pre("claude", "git status", home, home)).toBe("");
    const executed = runCli(["run", TOOL], opts);
    expect(executed.status, executed.stderr).toBe(0);
    expect(executed.stdout).toBe("home project\n");
  });

  it("approves the latest replacement list when a retired tool is re-drafted", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    for (const args of [
      ["draft", TOOL, "--replaces", "git status"],
      ["approve", LIVE],
      ["draft", TOOL, "--replaces", "git branch"],
      ["revoke", LIVE],
      ["draft", TOOL, "--replaces", "git log"],
    ]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }

    const preview = runCli(["check", "git log"], opts);
    expect.soft(preview.stdout).toMatch(/will redirect .* once approved/);
    const approved = runCli(["approve", LIVE], opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect.soft(pre("claude", "git log", proj, home)).toContain('"permissionDecision":"deny"');
    expect.soft(pre("claude", "git branch", proj, home)).toBe("");
    expect(pre("claude", "git status", proj, home)).toBe("");
  });

  it("previews the retained replacement after revoke and re-draft without a new prefix", () => {
    const proj = newProj();
    const home = newHome();
    const opts = { proj, home };
    const prefix = "git status";
    for (const args of [
      ["draft", TOOL, "--replaces", prefix],
      ["approve", LIVE],
      ["revoke", LIVE],
    ]) {
      const result = runCli(args, opts);
      expect(result.status, result.stderr).toBe(0);
    }
    expect(runCli(["check", prefix], opts).stdout).not.toContain("once approved");
    const redrafted = runCli(["draft", TOOL], opts);
    expect(redrafted.status, redrafted.stderr).toBe(0);

    const preview = runCli(["check", prefix], opts);
    expect(preview.status, preview.stderr).toBe(0);
    expect.soft(preview.stdout).toMatch(/will redirect .* once approved/);
    expect(pre("claude", prefix, proj, home)).toBe("");
    const approved = runCli(["approve", LIVE], opts);
    expect(approved.status, approved.stderr).toBe(0);
    expect(pre("claude", prefix, proj, home)).toContain('"permissionDecision":"deny"');
  });

  it.skipIf(process.getuid?.() === 0 || process.platform === "win32")(
    "removes settings created by an approval that fails to publish the registry", () => {
      const proj = newProj();
      const opts = { proj, home: newHome() };
      const registryDir = join(proj, ".claude", "toolfab");
      const settings = join(proj, ".claude", "settings.json");
      const drafted = runCli(["draft", TOOL, "--replaces", "git status"], opts);
      expect(drafted.status, drafted.stderr).toBe(0);
      expect(existsSync(settings)).toBe(false);

      chmodSync(registryDir, 0o555);
      try {
        const failed = runCli(["approve", LIVE], opts);
        expect(failed.status, failed.stdout).toBe(1);
        expect(failed.stderr).toMatch(/could not publish the approval .*EACCES/);
        expect(existsSync(settings)).toBe(false);
      } finally {
        chmodSync(registryDir, 0o755);
      }
    },
  );

  it.skipIf(process.getuid?.() === 0 || process.platform === "win32").each(["0600 file", "symlink"])(
    "preserves settings as a %s after registry publication fails", (kind) => {
      const proj = newProj();
      const home = newHome();
      const opts = { proj, home };
      const settings = join(proj, ".claude", "settings.json");
      const target = kind === "symlink" ? join(proj, ".claude", "actual-settings.json") : settings;
      const registryDir = join(proj, ".claude", "toolfab");
      const before = '{ "permissions": { "allow": ["Bash(git log:*)"] } }\n';
      writeFileSync(target, before, { mode: 0o600 });
      if (kind === "symlink") symlinkSync("actual-settings.json", settings);
      const drafted = runCli(["draft", TOOL, "--replaces", "git status"], opts);
      expect(drafted.status, drafted.stderr).toBe(0);

      chmodSync(registryDir, 0o555);
      try {
        const failed = runCli(["approve", LIVE], opts);
        expect(failed.status, failed.stdout).toBe(1);
        expect(failed.stderr).toMatch(/could not publish the approval .*EACCES/);
        expect.soft(readFileSync(settings, "utf8")).toBe(before);
        expect.soft(readFileSync(target, "utf8")).toBe(before);
        expect.soft(statSync(settings).mode & 0o777).toBe(0o600);
        if (kind === "symlink") expect(readlinkSync(settings)).toBe("actual-settings.json");
      } finally {
        chmodSync(registryDir, 0o755);
      }
      const retried = runCli(["approve", LIVE], opts);
      expect(retried.status, retried.stderr).toBe(0);
      expect(readFileSync(target, "utf8")).toContain(`Bash(toolfab run ${TOOL}:*)`);
      expect(statSync(settings).mode & 0o777).toBe(0o600);
      if (kind === "symlink") expect(readlinkSync(settings)).toBe("actual-settings.json");
    },
  );

  // Files stay readable, but atomic replacement needs write permission on
  // their containing directories. A superuser bypasses that check.
  it.skipIf(process.getuid?.() === 0 || process.platform === "win32").each([
    { deniedWrite: "settings", revision: false },
    { deniedWrite: "settings", revision: true },
    { deniedWrite: "registry", revision: false },
    { deniedWrite: "registry", revision: true },
  ])("preserves the published state when $deniedWrite cannot be replaced (revision: $revision)",
    ({ deniedWrite, revision }) => {
      const proj = newProj();
      const home = newHome();
      const opts = { proj, home };
      const settingsDir = join(proj, ".claude");
      const settings = join(settingsDir, "settings.json");
      const registryDir = join(settingsDir, "toolfab");
      const regPath = join(registryDir, "registry.json");
      const staged = join(registryDir, "staging", TOOL);
      const live = join(proj, LIVE);
      const oldBytes = "#!/bin/bash\nprintf 'original\\n'\n";
      const newBytes = "#!/bin/bash\nprintf 'revision\\n'\n";
      writeFileSync(settings, "{}\n");
      if (revision) {
        const draft = runCli(["draft", TOOL, "--replaces", "git status"], opts);
        expect(draft.status, draft.stderr).toBe(0);
        writeFileSync(staged, oldBytes);
        const approved = runCli(["approve", LIVE], opts);
        expect(approved.status, approved.stderr).toBe(0);
      }
      const draft = runCli(["draft", TOOL, "--replaces", "git branch"], opts);
      expect(draft.status, draft.stderr).toBe(0);
      writeFileSync(staged, newBytes);
      const settingsBefore = readFileSync(settings, "utf8");
      const registryBefore = readFileSync(regPath, "utf8");

      const lockedDir = deniedWrite === "settings" ? settingsDir : registryDir;
      chmodSync(lockedDir, 0o555);
      try {
        const failed = runCli(["approve", LIVE], opts);
        expect(failed.status, failed.stdout).toBe(1);
        expect(failed.stderr).toContain("EACCES");
        expect.soft(pre("claude", "git branch", proj, home)).toBe("");
        const oldResult = pre("claude", "git status", proj, home);
        if (revision) {
          expect.soft(oldResult).toContain('"permissionDecision":"deny"');
          expect.soft(readFileSync(live, "utf8")).toBe(oldBytes);
          const executed = runCli(["run", TOOL], opts);
          expect.soft(executed.status, executed.stderr).toBe(0);
          expect.soft(executed.stdout).toBe("original\n");
        } else {
          expect.soft(oldResult).toBe("");
          expect.soft(existsSync(live)).toBe(false);
        }
        expect.soft(readFileSync(regPath, "utf8")).toBe(registryBefore);
        expect.soft(readFileSync(settings, "utf8")).toBe(settingsBefore);
        expect(readFileSync(staged, "utf8")).toBe(newBytes);
      } finally {
        chmodSync(lockedDir, 0o755);
      }
      const retried = runCli(["approve", LIVE], opts);
      expect(retried.status, retried.stderr).toBe(0);
      expect(pre("claude", "git branch", proj, home)).toContain('"permissionDecision":"deny"');
      expect(pre("claude", "git status", proj, home)).toBe("");
    },
  );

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
