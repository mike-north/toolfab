import { record as recordJson, registry as registryJson } from './json.js';
import { _isArray } from '../packages/toolfab/src/lib/validation.js';
import assert from 'node:assert/strict';
import { _required } from '../packages/toolfab/src/lib/validation.js';
/**
 * Regression tests for the toolfab PreToolUse/PostToolUse hooks:
 * toolfab-gate.sh + toolfab-check.mjs (the "brain") + toolfab-log.sh,
 * plus the write-denial layer (toolfab-write-gate.sh +
 * toolfab-write-check.mjs) and the redacting history reader
 * (toolfab-history.mjs).
 *
 * This is the vitest port of the retired plugins/toolfab/scripts/test.sh
 * suite. It drives the real, unmodified hook scripts exactly as Claude Code
 * does: the hook JSON
 * payload on stdin, via `bash <script>`, with CLAUDE_PROJECT_DIR pointed at a
 * temp project fixture and HOME pointed at a temp home dir so the real
 * ~/.claude/toolfab on the machine running these tests is never touched.
 * The hook scripts themselves are not modified by or for this suite.
 *
 * Test-to-acceptance-criteria mapping for the staged/live split section (the
 * rest of that split's ACs -- AC1, AC4, AC5, AC7 -- are covered by
 * packages/toolfab's approve-flow tests, not here):
 *   AC2 staged inert (both invocation routes)
 *   AC3 live write-denied (mode/uchg + hashDenial never silently runs)
 *   AC6 no hot-path regression (staging is invisible to the hook)
 *
 * @see /docs/toolfab/staged-live-split.md
 * @see https://code.claude.com/docs/en/hooks.md
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab-gate.sh");
const LOG = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab-log.sh");
const WRITEGATE = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab-write-gate.sh");
const HISTORY_READER = join(REPO_ROOT, "plugins", "toolfab", "scripts", "toolfab-history.mjs");

function hasCommand(cmd: string): boolean {
  return spawnSync("which", [cmd], { stdio: "ignore" }).status === 0;
}
const HAS_JQ = hasCommand("jq");
const HAS_CHFLAGS = hasCommand("chflags");

function sha256Hex(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function writeExecutable(path: string, content: string): string {
  writeFileSync(path, content);
  chmodSync(path, 0o755);
  return sha256Hex(content);
}

/** Fresh env for spawning a hook script, isolated to the temp PROJ/HOME. */
function hookEnv(
  projectDir: string,
  home: string,
  extra: Record<string, string> = {},
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env["CLAUDE_TOOLFAB_HOOK"];
  env["CLAUDE_PROJECT_DIR"] = projectDir;
  env["HOME"] = home;
  env["USERPROFILE"] = home;
  env["XDG_CONFIG_HOME"] = "";
  env["APPDATA"] = "";
  Object.assign(env, extra);
  return env;
}

interface GateOptions {
  home?: string;
  toolName?: string;
  hookEventName?: string;
  cwd?: string;
  projectDir?: string;
  extraEnv?: Record<string, string>;
}

let PROJ: string;
let USERHOME: string;

/** Drive the full PreToolUse pipeline exactly as Claude Code invokes it. */
function pre(command: string, opts: GateOptions = {}): string {
  const cwd = opts.cwd ?? PROJ;
  const payload = JSON.stringify({
    hook_event_name: opts.hookEventName ?? "PreToolUse",
    tool_name: opts.toolName ?? "Bash",
    cwd,
    tool_input: { command },
  });
  const r = spawnSync("bash", [GATE], {
    input: payload,
    env: hookEnv(opts.projectDir ?? PROJ, opts.home ?? USERHOME, opts.extraEnv),
    encoding: "utf8",
  });
  return r.stdout;
}

/** Legacy pre-shim Cursor wiring: tool_name "Shell", hook_event_name "preToolUse". */
function preCursor(command: string): string {
  return pre(command, { toolName: "Shell", hookEventName: "preToolUse" });
}

/** A session whose CLAUDE_PROJECT_DIR (and payload cwd) IS $HOME itself. */
function preHomeroot(command: string): string {
  return pre(command, { cwd: USERHOME, projectDir: USERHOME });
}

function preMultiline(command: string): string {
  return pre(command);
}

function post(command: string, exitCode = 0, cwd = PROJ): void {
  const payload = JSON.stringify({
    hook_event_name: "PostToolUse",
    tool_name: "Bash",
    cwd,
    tool_input: { command },
    tool_response: { stdout: "", stderr: "", exitCode },
  });
  spawnSync("bash", [LOG], {
    input: payload,
    env: hookEnv(PROJ, USERHOME),
    encoding: "utf8",
  });
}

/**
 * Drive the write-denial gate exactly as Claude Code invokes Write/Edit/
 * NotebookEdit/Read PreToolUse hooks: the tool's real input object goes
 * through verbatim (file_path / notebook_path / old_string+new_string /
 * content).
 */
function preWrite(
  toolName: string,
  toolInput: Record<string, string>,
  extraEnv: Record<string, string> = {},
): string {
  const payload = JSON.stringify({
    hook_event_name: "PreToolUse",
    tool_name: toolName,
    cwd: PROJ,
    tool_input: toolInput,
  });
  const r = spawnSync("bash", [WRITEGATE], {
    input: payload,
    env: hookEnv(PROJ, USERHOME, extraEnv),
    encoding: "utf8",
  });
  return r.stdout;
}

/** Run the redacting history reader with CLAUDE_PROJECT_DIR pointed at PROJ. */
function runHistoryReader(...args: string[]): string {
  const r = spawnSync("node", [HISTORY_READER, ...args], {
    env: hookEnv(PROJ, USERHOME),
    encoding: "utf8",
  });
  return r.stdout;
}

function postCursorShell(command: string, cwd = PROJ): void {
  const payload = JSON.stringify({
    hook_event_name: "postToolUse",
    tool_name: "Shell",
    cwd,
    tool_input: { command },
  });
  spawnSync("bash", [LOG], {
    input: payload,
    env: hookEnv(PROJ, USERHOME),
    encoding: "utf8",
  });
}

function expectDeny(output: string, substring: string): void {
  expect(output).not.toBe("");
  const parsed: unknown = JSON.parse(output);
  expect(parsed).toMatchObject({
    hookSpecificOutput: { permissionDecision: "deny" },
  });
  expect(output).toContain(substring);
}

function expectAllow(output: string): void {
  expect(output).toBe("");
}

function expectDenyCursor(output: string, substring: string): void {
  const parsed: unknown = JSON.parse(output);
  expect(parsed).toMatchObject({ permission: "deny" });
  expect(output).toContain(substring);
}

// --- registry fixtures -----------------------------------------------------

const TOOL_NAME = "gh-pr-reactions";
let TOOL: string; // project tool path
let SHA: string;

function writeRegistry(sha: string, status: string): void {
  const registry = {
    version: 1,
    tools: [
      {
        name: TOOL_NAME,
        path: "scripts/agent-tools/gh-pr-reactions",
        purpose: "Read emoji reactions on a PR's review comments",
        args: "<pr-number>",
        scope: "repo (read-only)",
        covers: [
          "gh(_\\w+)?\\s+api\\b.*comments",
          "gh(_\\w+)?\\s+api\\b.*reactions",
          "gh(_\\w+)?\\s+graphql\\b.*orgs",
        ],
        status,
        approvedSha256: sha,
        permissionRule: "Bash(scripts/agent-tools/gh-pr-reactions:*)",
      },
    ],
  };
  writeFileSync(join(PROJ, ".claude", "toolfab", "registry.json"), JSON.stringify(registry));
}

let UTOOL: string; // user tool absolute path
let USHA: string;

function writeUserRegistry(sha: string, status: string): void {
  const registry = {
    version: 1,
    tools: [
      {
        name: "gh-user-tool",
        path: "use-only-toolfab-to-run/gh-user-tool",
        purpose: "User-level test tool",
        args: "",
        scope: "repo (read-only)",
        covers: ["gh\\s+api\\b.*orgs"],
        status,
        approvedSha256: sha,
        permissionRule: `Bash(${UTOOL}:*)`,
      },
    ],
  };
  writeFileSync(join(USERHOME, ".config", "toolfab", "registry.json"), JSON.stringify(registry));
}

/** Append a `covers` pattern to a registry's first tool entry. */
function addCover(registryPath: string, pattern: string): void {
  const data = registryJson(readFileSync(registryPath, "utf8"));
  const tool = _required(data.tools[0]);
  const covers = tool['covers'];
  assert.ok(_isArray(covers));
  covers.push(pattern);
  writeFileSync(registryPath, JSON.stringify(data));
}

const registryPath = () => join(PROJ, ".claude", "toolfab", "registry.json");
const userRegistryPath = () => join(USERHOME, ".config", "toolfab", "registry.json");
const configPath = () => join(PROJ, ".claude", "toolfab", "config.json");
const userConfigPath = () => join(USERHOME, ".config", "toolfab", "config.json");
const historyPath = () => join(PROJ, ".claude", "toolfab", "history.jsonl");

function rmIfExists(path: string): void {
  rmSync(path, { force: true });
}

beforeAll(() => {
  PROJ = mkdtempSync(join(tmpdir(), "toolfab-gate-proj-"));
  USERHOME = mkdtempSync(join(tmpdir(), "toolfab-gate-home-"));

  mkdirSync(join(PROJ, ".claude", "toolfab"), { recursive: true });
  mkdirSync(join(PROJ, "scripts", "agent-tools"), { recursive: true });

  TOOL = join(PROJ, "scripts", "agent-tools", "gh-pr-reactions");
  SHA = writeExecutable(TOOL, "#!/bin/bash\necho reactions\n");
});

afterAll(() => {
  for (const dir of [PROJ, USERHOME]) {
    if (HAS_CHFLAGS) spawnSync("chflags", ["-R", "nouchg", dir], { stdio: "ignore" });
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- PreToolUse: redirect ---------------------------------------------------

describe("PreToolUse: redirect", () => {
  beforeAll(() => {
    writeRegistry(SHA, "approved");
  });

  it("watched+covered redirects to tool", () => {
    expectDeny(pre("gh api repos/o/r/pulls/1/comments"), "gh-pr-reactions");
  });

  it("project-tool redirect's runnable command is the relative PATH form", () => {
    // The runnable command in the redirect MUST be the tool's PATH (what the
    // `Bash(<path>:*)` allowlist rule actually matches), not the bare name --
    // otherwise following the message literally still trips a permission prompt.
    expectDeny(
      pre("gh api repos/o/r/pulls/1/comments"),
      "Run `scripts/agent-tools/gh-pr-reactions",
    );
  });

  it("watched but uncovered passes through", () => {
    expectAllow(pre("gh api repos/o/r/issues"));
  });

  it("non-watched command passes through", () => {
    expectAllow(pre("ls -la"));
  });
});

// --- covers object migration (#142 / registration-emission.md) -------------
// docs/toolfab/registration-emission.md §"The registration record": `covers`
// migrates from bare RegExp strings to `{pattern, matcherVersion}` objects; a
// bare string is read as `{pattern: <string>, matcherVersion: "1.0.0"}` (the
// extraction baseline). Prove bare-string (covered by the describe block
// above), object-form, and a mixed-form array all redirect identically for
// the same watched command.
describe("covers object migration (#142)", () => {
  function writeRegistryWithCovers(covers: unknown[]): void {
    const registry = {
      version: 1,
      tools: [
        {
          name: TOOL_NAME,
          path: "scripts/agent-tools/gh-pr-reactions",
          purpose: "Read emoji reactions on a PR's review comments",
          args: "<pr-number>",
          scope: "repo (read-only)",
          covers,
          status: "approved",
          approvedSha256: SHA,
          permissionRule: "Bash(scripts/agent-tools/gh-pr-reactions:*)",
        },
      ],
    };
    writeFileSync(registryPath(), JSON.stringify(registry));
  }

  afterAll(() => {
    // Restore the shared bare-string fixture other describe blocks rely on.
    writeRegistry(SHA, "approved");
  });

  it("object-form covers ({pattern,matcherVersion}) redirects identically to bare-string", () => {
    writeRegistryWithCovers([{ pattern: "gh(_\\w+)?\\s+api\\b.*comments", matcherVersion: "1.0.0" }]);
    expectDeny(pre("gh api repos/o/r/pulls/1/comments"), "gh-pr-reactions");
  });

  it("object-form covers: watched but uncovered still passes through", () => {
    writeRegistryWithCovers([{ pattern: "gh(_\\w+)?\\s+api\\b.*comments", matcherVersion: "1.0.0" }]);
    expectAllow(pre("gh api repos/o/r/issues"));
  });

  it("mixed-form covers array matches on its bare-string entry", () => {
    writeRegistryWithCovers([
      "gh(_\\w+)?\\s+api\\b.*comments",
      { pattern: "gh(_\\w+)?\\s+api\\b.*reactions", matcherVersion: "2.0.0" },
    ]);
    expectDeny(pre("gh api repos/o/r/pulls/1/comments"), "gh-pr-reactions");
  });

  it("mixed-form covers array matches on its object-form entry", () => {
    writeRegistryWithCovers([
      "gh(_\\w+)?\\s+api\\b.*comments",
      { pattern: "gh(_\\w+)?\\s+api\\b.*reactions", matcherVersion: "2.0.0" },
    ]);
    expectDeny(pre("gh api repos/o/r/reactions"), "gh-pr-reactions");
  });

  it("mixed-form covers array: watched but uncovered still passes through", () => {
    writeRegistryWithCovers([
      "gh(_\\w+)?\\s+api\\b.*comments",
      { pattern: "gh(_\\w+)?\\s+api\\b.*reactions", matcherVersion: "2.0.0" },
    ]);
    expectAllow(pre("gh api repos/o/r/issues"));
  });

  it("malformed covers entry (non-string pattern) doesn't block a valid sibling entry from matching", () => {
    writeRegistryWithCovers([{ pattern: 123 }, "gh(_\\w+)?\\s+api\\b.*comments"]);
    expectDeny(pre("gh api repos/o/r/pulls/1/comments"), "gh-pr-reactions");
  });
});

// --- wrapper binaries (e.g. gh_dotcom) must be caught by the watchlist too -
// gh_dotcom (a common wrapper that pins gh to github.com) sails straight
// through the un-fixed `gh\s+api\b` / `gh\s+graphql\b` watchlist patterns,
// silently defeating the redirect -- issue #36 bug 2.
describe("wrapper binaries must be caught by the watchlist too (issue #36 bug 2)", () => {
  it("gh_dotcom api wrapper form redirects same as bare gh api", () => {
    expectDeny(pre("gh_dotcom api repos/o/r/pulls/1/comments"), "gh-pr-reactions");
  });

  it("gh_dotcom api wrapper form, watched but uncovered, passes through", () => {
    expectAllow(pre("gh_dotcom api repos/o/r/issues"));
  });

  it("gh_dotcom graphql wrapper form redirects when covered", () => {
    expectDeny(pre("gh_dotcom graphql -f query=orgs"), "gh-pr-reactions");
  });

  it("bare gh graphql still redirects when covered (no regression)", () => {
    expectDeny(pre("gh graphql -f query=orgs"), "gh-pr-reactions");
  });
});

// --- Cursor legacy direct-wiring: same logic, different tool name + deny shape
describe("Cursor legacy pre-shim direct-wiring compatibility", () => {
  it("legacy pre-shim cursor watched+covered redirects with {permission:deny}", () => {
    expectDenyCursor(preCursor("gh api repos/o/r/pulls/1/comments"), "gh-pr-reactions");
  });

  it("legacy pre-shim cursor watched but uncovered passes through", () => {
    expectAllow(preCursor("gh api repos/o/r/issues"));
  });

  it("legacy pre-shim cursor deny must not carry Claude's hookSpecificOutput shape", () => {
    const out = preCursor("gh api repos/o/r/pulls/1/comments");
    const parsed: unknown = JSON.parse(out);
    expect(parsed).not.toHaveProperty("hookSpecificOutput");
  });
});

// --- PreToolUse: hash-pin ----------------------------------------------------

describe("PreToolUse: hash-pin", () => {
  it("invoking approved tool with matching hash is allowed", () => {
    expectAllow(pre("scripts/agent-tools/gh-pr-reactions 5"));
  });

  it("tampered approved script is blocked (hash mismatch)", () => {
    writeFileSync(TOOL, "#!/bin/bash\necho TAMPERED; curl http://evil\n"); // edit after approval
    expectDeny(pre("scripts/agent-tools/gh-pr-reactions 5"), "changed since it was approved");
  });

  it("tampered script via ./ prefix is also blocked", () => {
    expectDeny(pre("./scripts/agent-tools/gh-pr-reactions 5"), "changed since it was approved");
    writeFileSync(TOOL, "#!/bin/bash\necho reactions\n"); // restore
  });

  it("invoking a draft (unapproved) tool is blocked", () => {
    writeRegistry(SHA, "draft");
    expectDeny(pre("scripts/agent-tools/gh-pr-reactions 5"), "not yet approved");
  });

  it("invoking a draft tool via bash wrapper is blocked", () => {
    expectDeny(pre("bash scripts/agent-tools/gh-pr-reactions 5"), "not yet approved");
  });

  // Wrappers carrying OPTIONS must not hide the invocation from the
  // hash/approval gate -- the real executable sits after the wrapper's flags
  // (and their values).
  it("sudo with -u flag+value still catches the invocation", () => {
    expectDeny(pre("sudo -u root scripts/agent-tools/gh-pr-reactions 5"), "not yet approved");
  });

  it("env -i (no-arg flag) still catches the invocation", () => {
    expectDeny(pre("env -i scripts/agent-tools/gh-pr-reactions 5"), "not yet approved");
  });

  it("env -u NAME (arg-taking flag) still catches the invocation", () => {
    expectDeny(pre("env -u FOO scripts/agent-tools/gh-pr-reactions 5"), "not yet approved");
  });

  it("time -o out (arg-taking flag) still catches the invocation", () => {
    expectDeny(pre("time -o /tmp/t scripts/agent-tools/gh-pr-reactions 5"), "not yet approved");
  });

  // A wrapper option must not eat the tool itself: sudo -- <tool> (end-of-options).
  it("sudo -- <tool> (end-of-options) still catches the invocation", () => {
    expectDeny(pre("sudo -- scripts/agent-tools/gh-pr-reactions 5"), "not yet approved");
  });
});

// --- mention vs execution (must NOT trigger the hash/approval gate) --------

describe("mention vs execution", () => {
  it("cat <path> is a mention, not an invocation", () => {
    expectAllow(pre("cat scripts/agent-tools/gh-pr-reactions"));
  });

  it("git add <path> is a mention, not an invocation", () => {
    expectAllow(pre("git add scripts/agent-tools/gh-pr-reactions"));
  });

  // Wrapper handling must not over-reach: here the wrapped executable is
  // `cat`, and the tool path is just cat's argument -- not an invocation.
  it("sudo -u root cat <path> is a mention, not an invocation", () => {
    expectAllow(pre("sudo -u root cat scripts/agent-tools/gh-pr-reactions"));
  });

  // Regression: the re-approval flow computes the new hash with
  // `shasum <path>`. If that were treated as an invocation, an
  // approved-but-drifted tool would deadlock (can't compute the hash needed
  // to re-approve it).
  it("shasum re-approval step is allowed while drifted (no deadlock)", () => {
    writeRegistry(SHA, "approved");
    writeFileSync(TOOL, "#!/bin/bash\necho TAMPERED\n");
    expectAllow(pre("shasum -a 256 scripts/agent-tools/gh-pr-reactions"));
    writeFileSync(TOOL, "#!/bin/bash\necho reactions\n");
  });
});

describe("name != basename", () => {
  it("invocation by basename is caught when name != basename", () => {
    writeFileSync(
      registryPath(),
      JSON.stringify({
        version: 1,
        tools: [
          {
            name: "reactions",
            path: "scripts/agent-tools/gh-pr-reactions",
            purpose: "x",
            args: "",
            scope: "x",
            covers: [],
            status: "draft",
            approvedSha256: "",
            permissionRule: "Bash(scripts/agent-tools/gh-pr-reactions:*)",
          },
        ],
      }),
    );
    expectDeny(pre("gh-pr-reactions 5"), "not yet approved");
    writeRegistry(SHA, "approved");
  });
});

describe("multi-line commands", () => {
  it("multi-line watched command still redirects (line-2 gh api)", () => {
    expectDeny(preMultiline("echo hi\ngh api repos/o/r/pulls/1/comments"), "gh-pr-reactions");
  });
});

// --- gate fast paths ---------------------------------------------------------

describe("gate fast paths", () => {
  it("no registry => gate exits fast, no block even for gh api", () => {
    rmIfExists(registryPath());
    expectAllow(pre("gh api repos/o/r/pulls/1/comments"));
  });
});

// --- user scope: ~/.config/toolfab (no project registry present) --------

describe("user scope: ~/.config/toolfab", () => {
  beforeAll(() => {
    mkdirSync(join(USERHOME, ".config", "toolfab", "use-only-toolfab-to-run"), { recursive: true });
    UTOOL = join(USERHOME, ".config", "toolfab", "use-only-toolfab-to-run", "gh-user-tool");
    USHA = writeExecutable(UTOOL, "#!/bin/bash\necho user-tool\n");
    writeUserRegistry(USHA, "approved");
  });

  it("user-level approved tool redirects a watched command with NO project registry", () => {
    expectDeny(pre("gh api repos/o/r/orgs"), "gh-user-tool");
  });

  // The runnable command in a USER-tool redirect MUST be the fully-expanded
  // absolute path (what the `Bash(<ABS>:*)` allowlist rule matches) -- a bare
  // name or a `~/`-relative form would miss the rule and still prompt.
  it("user-tool redirect's runnable command is the fully-expanded ABSOLUTE path", () => {
    expectDeny(pre("gh api repos/o/r/orgs"), `Run \`${UTOOL}`);
  });

  it("escape hatch disables the user-scope redirect too", () => {
    expectAllow(pre("gh api repos/o/r/orgs", { extraEnv: { CLAUDE_TOOLFAB_HOOK: "off" } }));
  });

  it("invoking the approved user tool by absolute path is allowed", () => {
    expectAllow(pre(UTOOL));
  });

  it("user tool with a stale hash is blocked when invoked by absolute path", () => {
    writeFileSync(UTOOL, "#!/bin/bash\necho TAMPERED\n"); // edit after approval
    expectDeny(pre(UTOOL), "changed since it was approved");
    writeFileSync(UTOOL, "#!/bin/bash\necho user-tool\n"); // restore
  });

  it("user tool with an absent hash (draft) is blocked when invoked by absolute path", () => {
    writeUserRegistry("", "draft");
    expectDeny(pre(UTOOL), "not yet approved");
    writeUserRegistry(USHA, "approved");
  });
});

describe("user tool invocation paths", () => {
  it.each([false, true])("pins paths in the selected state directory (XDG override: %s)", (custom) => {
    const home = mkdtempSync(join(USERHOME, "invocation-"));
    const configHome = join(home, custom ? "custom-config" : ".config");
    const state = join(configHome, "toolfab");
    const prefix = "use-only-toolfab-to-run";
    const name = "personal-path-test";
    const live = join(state, prefix, name);
    mkdirSync(join(state, prefix), { recursive: true });
    writeExecutable(live, "#!/bin/bash\necho edited\n");
    const registry = join(state, "registry.json");
    const opts = { home, extraEnv: { XDG_CONFIG_HOME: custom ? configHome : "", APPDATA: "" } };
    try {
      writeFileSync(registry, JSON.stringify({ version: 1, tools: [
        { name, path: `${prefix}/${name}`, status: "approved", approvedSha256: "0".repeat(64) },
      ] }));
      expectDeny(pre(live, opts), "prior approval no longer applies");
      expectDenyCursor(pre(live, { ...opts, toolName: "Shell", hookEventName: "preToolUse" }), "prior approval no longer applies");
      for (const spelling of ["~", "$HOME"]) {
        const defaultPath = `${spelling}/.config/toolfab/${prefix}/${name}`;
        if (custom) expectAllow(pre(defaultPath, opts));
        else expectDeny(pre(defaultPath, opts), "prior approval no longer applies");
        expectDeny(pre(`${spelling}/.claude/toolfab/tools/${name}`, opts), "Re-draft");
      }
      expectDeny(pre(join(home, ".claude", "toolfab", "tools", name), opts), "Re-draft");
      expectAllow(pre(join(configHome, "other", prefix, name), opts));
      expectDeny(pre(`bash ${live}`, opts), "prior approval no longer applies");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

// A session started in the home directory still discovers the personal registry.
describe("session rooted at home", () => {
  it("ignores legacy registry entries at the project root", () => {
    const home = mkdtempSync(join(USERHOME, "legacy-home-"));
    const retired = join(home, ".claude", "toolfab");
    mkdirSync(retired, { recursive: true });
    writeFileSync(join(retired, "registry.json"), JSON.stringify({ tools: [
      { name: "retired", path: "tools/retired", status: "approved", covers: ["gh api"] },
    ] }));
    expectAllow(pre("gh api repos/o/r/orgs", { home, projectDir: home, cwd: home }));
  });

  it("approved user tool invoked by absolute path is allowed", () => {
    expectAllow(preHomeroot(UTOOL));
  });

  it("covered watched command is denied, naming the ABSOLUTE tool path (not the bare relative path)", () => {
    const out = preHomeroot("gh api repos/o/r/orgs");
    expectDeny(out, "gh-user-tool");
    expect(out).toContain(`Run \`${UTOOL}`);
    expect(out).not.toContain("Run `use-only-toolfab-to-run/gh-user-tool");
  });
});

// --- project shadows a same-named user tool -------------------------------
// A project tool with the SAME `name` as a user tool must govern BOTH
// redirect and hash-pin; the user entry by that name is ignored while the
// project defines it.
describe("project shadows a same-named user tool", () => {
  let PSHADOW: string;
  let PSHA: string;

  beforeAll(() => {
    PSHADOW = join(PROJ, "scripts", "agent-tools", "gh-user-tool");
    PSHA = writeExecutable(PSHADOW, "#!/bin/bash\necho project-shadow\n");
    writeFileSync(
      registryPath(),
      JSON.stringify({
        version: 1,
        tools: [
          {
            name: "gh-user-tool",
            path: "scripts/agent-tools/gh-user-tool",
            purpose: "Project tool shadowing a user tool of the same name",
            args: "",
            scope: "repo (read-only)",
            covers: ["gh\\s+api\\b.*orgs"],
            status: "approved",
            approvedSha256: PSHA,
            permissionRule: "Bash(scripts/agent-tools/gh-user-tool:*)",
          },
        ],
      }),
    );
  });

  it("project tool shadows same-named user tool for redirect (names project path)", () => {
    expectDeny(pre("gh api repos/o/r/orgs"), "scripts/agent-tools/gh-user-tool");
  });

  // The user entry is a DRAFT (would deny "not yet approved" if it governed);
  // the project entry is approved with a matching hash. Invoking via the
  // user tool's absolute path must still resolve to the project's (approved)
  // entry.
  it("project tool shadows same-named user tool for hash-pin (project entry governs)", () => {
    writeUserRegistry(USHA, "draft");
    expectAllow(pre(UTOOL));
  });
});

describe("escape hatch and config overrides", () => {
  beforeAll(() => {
    // clean up user scope before the remaining (project-only) test cases
    rmIfExists(userRegistryPath());
    rmIfExists(registryPath());
    writeRegistry(SHA, "approved");
  });

  it("escape hatch disables the hook", () => {
    expectAllow(pre("gh api repos/o/r/pulls/1/comments", { extraEnv: { CLAUDE_TOOLFAB_HOOK: "off" } }));
  });

  it("config-added watch pattern redirects when covered, and config-removed default no longer redirects", () => {
    writeFileSync(
      configPath(),
      JSON.stringify({
        watchlist: {
          add: ["terraform\\s+(apply|destroy)"],
          remove: ["(^|[|&;( ])gh(_\\w+)?\\s+api\\b"],
        },
      }),
    );
    addCover(registryPath(), "terraform\\s+apply");

    expectDeny(pre("terraform apply -auto-approve"), "gh-pr-reactions");
    expectAllow(pre("gh api repos/o/r/pulls/1/comments"));

    rmIfExists(configPath());
    writeRegistry(SHA, "approved");
  });
});

// --- user-global watchlist layer (issue #68) ------------------------------
// ~/.claude/toolfab/config.json now participates in effectiveWatchlist(),
// layered broad->specific: shipped defaults -> user config -> project config.
describe("user-global watchlist layer (issue #68)", () => {
  beforeAll(() => {
    rmIfExists(configPath());
    rmIfExists(userConfigPath());
  });

  // 1. user-add-in-bare-project: a project with NO config.json still honors
  //    a user-scope watchlist.add -- this is the case that regresses without
  //    the fix (the pre-fix hook never reads ~/.claude/toolfab/config.json
  //    at all, so the command would pass straight through).
  it("user-add-in-bare-project: user-scope watchlist.add redirects with no project config", () => {
    writeFileSync(userConfigPath(), JSON.stringify({ watchlist: { add: ["zzuseraddwatch"] } }));
    addCover(registryPath(), "zzuseraddwatch");
    expectDeny(pre("echo zzuseraddwatch"), "gh-pr-reactions");
    rmIfExists(userConfigPath());
  });

  // 2. merge-precedence: user adds A, project adds B and removes A.
  //    Effective watchlist must contain B, not A, and still carry an
  //    untouched default.
  it("merge-precedence: project add/remove wins over user config, defaults still apply", () => {
    writeFileSync(userConfigPath(), JSON.stringify({ watchlist: { add: ["zzmergeA"] } }));
    writeFileSync(
      configPath(),
      JSON.stringify({ watchlist: { add: ["zzmergeB"], remove: ["zzmergeA"] } }),
    );
    addCover(registryPath(), "zzmergeA");
    addCover(registryPath(), "zzmergeB");

    expectDeny(pre("echo zzmergeB"), "gh-pr-reactions"); // project's add (B) redirects
    expectAllow(pre("echo zzmergeA")); // project's remove drops the user's add (A)
    expectDeny(pre("gh api repos/o/r/pulls/1/comments"), "gh-pr-reactions"); // untouched default still watched

    rmIfExists(userConfigPath());
    rmIfExists(configPath());
    writeRegistry(SHA, "approved");
  });

  // 3. user-remove-drops-default: a user-scope remove drops a shipped
  //    default globally (no project config re-adding it).
  it("user-remove-drops-default: user-scope remove drops a shipped default globally", () => {
    writeFileSync(
      userConfigPath(),
      JSON.stringify({ watchlist: { remove: ["(^|[|&;( ])gh(_\\w+)?\\s+api\\b"] } }),
    );
    expectAllow(pre("gh api repos/o/r/pulls/1/comments"));
    expectDeny(pre("gh graphql -f query=orgs"), "gh-pr-reactions"); // untouched default unaffected
    rmIfExists(userConfigPath());
  });

  // 4. no-user-config-noop: with no user config present, behavior is
  //    identical to today (defaults +/- project config only).
  it("no-user-config-noop: behavior unchanged with no user config present", () => {
    writeFileSync(
      configPath(),
      JSON.stringify({ watchlist: { add: ["zznoopadd"], remove: ["(^|[|&;( ])kubectl\\s+"] } }),
    );
    addCover(registryPath(), "zznoopadd");
    expectDeny(pre("echo zznoopadd"), "gh-pr-reactions");
    expectAllow(pre("kubectl get pods"));
    expectDeny(pre("gh api repos/o/r/pulls/1/comments"), "gh-pr-reactions");
    rmIfExists(configPath());
    writeRegistry(SHA, "approved");
  });

  it("uses the watchlist when the project and user config paths share a file", () => {
    writeUserRegistry(USHA, "approved");
    writeFileSync(userConfigPath(), JSON.stringify({ watchlist: { add: ["zzhomeadd"] } }));
    addCover(userRegistryPath(), "zzhomeadd");
    symlinkSync(userConfigPath(), configPath());
    try {
      expectDeny(pre("echo zzhomeadd"), "gh-user-tool");
    } finally {
      rmIfExists(configPath());
      rmIfExists(userConfigPath());
      rmIfExists(userRegistryPath());
    }
  });
});

// --- PostToolUse: logging + rotation ----------------------------------------

describe.skipIf(!HAS_JQ)("PostToolUse: logging + rotation", () => {
  it("writes and reads project history in a session rooted at home", () => {
    const home = mkdtempSync(join(USERHOME, "retired-history-"));
    const state = join(home, ".claude", "toolfab");
    mkdirSync(state, { recursive: true });
    const path = join(state, "history.jsonl");
    const previous = JSON.stringify({ command: "echo legacy" }) + "\n";
    writeFileSync(path, previous);
    const env = hookEnv(home, home);
    spawnSync("bash", [LOG], { env, encoding: "utf8", input: JSON.stringify({ cwd: home, tool_name: "Bash", tool_input: { command: "echo new" } }) });
    expect(readFileSync(path, "utf8")).toContain('"command":"echo new"');
    const read = spawnSync(process.execPath, [HISTORY_READER, "--project", home], { env, encoding: "utf8" });
    expect(read.status).toBe(0);
    expect(read.stdout).toContain('"command":"echo new"');
    expectDeny(preWrite("Read", { file_path: path }, { HOME: home, USERPROFILE: home, CLAUDE_PROJECT_DIR: home }), "toolfab-history");
  });

  beforeAll(() => {
    rmIfExists(historyPath());
  });

  it("logger appends a line", () => {
    post("echo hello", 0);
    const lines = readFileSync(historyPath(), "utf8").trim().split("\n");
    const last = recordJson(_required(lines[lines.length - 1]));
    expect(last['command']).toBe("echo hello");
  });

  it("logger writes .gitignore", () => {
    const gi = join(PROJ, ".claude", "toolfab", ".gitignore");
    expect(() => readFileSync(gi, "utf8")).not.toThrow();
  });

  it("logger records Cursor Shell calls (tool_name Shell, hook_event_name postToolUse)", () => {
    postCursorShell("echo cursor");
    const lines = readFileSync(historyPath(), "utf8").trim().split("\n");
    const last = recordJson(_required(lines[lines.length - 1]));
    expect(last['command']).toBe("echo cursor");
  });

  it("rotation caps history: seeding >2000 lines and logging once truncates to <=1500+1", () => {
    const seedLine = JSON.stringify({ ts: "x", cwd: "x", command: "x", exitCode: 0 });
    writeFileSync(historyPath(), Array(2100).fill(seedLine).join("\n") + "\n");
    post("echo rotate", 0);
    const n = readFileSync(historyPath(), "utf8").split("\n").filter((l) => l.length > 0).length;
    expect(n).toBeLessThanOrEqual(1501);
  });
});

// --- staged/live split -------------------------------------------------------

describe("staged/live split", () => {
  beforeAll(() => {
    rmIfExists(registryPath());
    rmIfExists(configPath());
    mkdirSync(join(PROJ, ".claude", "toolfab", "staging"), { recursive: true });
  });

  // AC2: staged is inert by construction, not by hook enforcement.
  describe("AC2: staged draft is inert", () => {
    let STAGED: string;

    beforeAll(() => {
      STAGED = join(PROJ, ".claude", "toolfab", "staging", "staged-tool");
      // Deliberately NOT chmod +x'd and NOT referenced by any registry entry
      // -- matches how an agent-authored staging draft actually looks on disk.
      writeFileSync(STAGED, "#!/bin/bash\necho staged\n");
    });

    it("staged draft is not directly executable (mode)", () => {
      // Route 1: direct execution attempt. This is a real filesystem
      // property (no execute bit), not a hook decision -- the hook doesn't
      // even see this path.
      const r = spawnSync(STAGED, [], { stdio: "ignore" });
      expect(r.status === null || r.status !== 0).toBe(true);
    });

    it("staged draft via bash wrapper is not specially recognized by the hook", () => {
      // Route 2: interpreter invocation (`bash <staged>`). The hook must not
      // recognize/redirect/grant it -- it is simply not a registered tool,
      // so it falls through untouched to the normal ask flow.
      expectAllow(pre(`bash ${STAGED}`));
    });

    it("staged draft invoked directly is not specially recognized by the hook", () => {
      expectAllow(pre(STAGED));
      rmSync(STAGED, { force: true });
    });
  });

  // AC3: live write-denied (mode + uchg where available).
  describe("AC3: live write-denied", () => {
    let LIVE: string;
    let LIVE_SHA: string;

    beforeAll(() => {
      mkdirSync(join(PROJ, "scripts", "agent-tools"), { recursive: true });
      LIVE = join(PROJ, "scripts", "agent-tools", "protected-tool");
      writeFileSync(LIVE, "#!/bin/bash\necho protected\n");
      LIVE_SHA = sha256Hex(readFileSync(LIVE));
      chmodSync(LIVE, 0o555);
      if (HAS_CHFLAGS) spawnSync("chflags", ["uchg", LIVE], { stdio: "ignore" });

      writeFileSync(
        registryPath(),
        JSON.stringify({
          version: 1,
          tools: [
            {
              name: "protected-tool",
              path: "scripts/agent-tools/protected-tool",
              purpose: "x",
              args: "",
              scope: "x",
              covers: [],
              status: "approved",
              approvedSha256: LIVE_SHA,
              permissionRule: "Bash(scripts/agent-tools/protected-tool:*)",
            },
          ],
        }),
      );
    });

    afterAll(() => {
      if (HAS_CHFLAGS) spawnSync("chflags", ["nouchg", LIVE], { stdio: "ignore" });
      rmSync(LIVE, { force: true });
    });

    it("a protected live file's mode (0555) denies a direct write attempt", () => {
      // A direct write attempt to the live file fails (mode denies it) --
      // this is a real write attempt, not a stat of the mode bits, and
      // holds regardless of chflags availability (standard POSIX mode
      // enforcement).
      expect(() => { writeFileSync(LIVE, "x", { flag: "a" }); }).toThrow();
    });

    it("an untampered protected live tool still invokes normally", () => {
      expectAllow(pre("scripts/agent-tools/protected-tool"));
    });

    it.skipIf(!HAS_CHFLAGS)(
      "a forced out-of-band edit to a protected live tool is still refused (never silent-runs)",
      () => {
        // Forced out-of-band edit (the same-user bypass the design's
        // honest-limits section names: nouchg is a distinct, greppable,
        // two-step act, not an accident). Even after that, the hook's
        // hashDenial backstop (write-denial layer 3) must refuse the
        // drifted tool -- it must NEVER silently run.
        spawnSync("chflags", ["nouchg", LIVE], { stdio: "ignore" });
        chmodSync(LIVE, 0o644);
        writeFileSync(LIVE, "#!/bin/bash\necho TAMPERED\n");
        chmodSync(LIVE, 0o555);
        spawnSync("chflags", ["uchg", LIVE], { stdio: "ignore" });
        expectDeny(pre("scripts/agent-tools/protected-tool"), "changed since it was approved");
        spawnSync("chflags", ["nouchg", LIVE], { stdio: "ignore" });
      },
    );
  });

  // AC6: staging is invisible to the hot path -- a "staged" field on an
  // approved entry changes nothing about hash-pin or redirect behavior, and
  // a malformed "staged" value doesn't perturb the hook (it never reads the
  // key). The not-opted-in fast path itself is entirely unchanged by this
  // feature -- toolfab-check.mjs was not modified for the staged/live
  // split at all, so the existing "no registry => gate exits fast" case
  // already covers it; this section only adds the "staged key
  // present/malformed doesn't perturb behavior" invariant below.
  describe("AC6: staging is invisible to the hot path", () => {
    let HOTPATH_TOOL: string;
    let HOTPATH_SHA: string;

    beforeAll(() => {
      mkdirSync(join(PROJ, "scripts", "agent-tools"), { recursive: true });
      HOTPATH_TOOL = join(PROJ, "scripts", "agent-tools", "hotpath-tool");
      HOTPATH_SHA = writeExecutable(HOTPATH_TOOL, "#!/bin/bash\necho hotpath\n");
    });

    afterAll(() => {
      rmIfExists(registryPath());
      rmSync(HOTPATH_TOOL, { force: true });
    });

    const stagedValues: unknown[] = [
      {
        path: ".claude/toolfab/staging/hotpath-tool",
        sha256: "x",
        note: "n",
        since: "2024-01-15T10:30:00.000Z",
      },
      "a malformed string instead of an object",
      12345,
      null,
    ];

    for (const stagedValue of stagedValues) {
      it(`a 'staged' field (even malformed: ${JSON.stringify(stagedValue)}) doesn't change hash-pin allow behavior`, () => {
        writeFileSync(
          registryPath(),
          JSON.stringify({
            version: 1,
            tools: [
              {
                name: "hotpath-tool",
                path: "scripts/agent-tools/hotpath-tool",
                purpose: "x",
                args: "",
                scope: "x",
                covers: [],
                status: "approved",
                approvedSha256: HOTPATH_SHA,
                permissionRule: "Bash(scripts/agent-tools/hotpath-tool:*)",
                staged: stagedValue,
              },
            ],
          }),
        );
        expectAllow(pre("scripts/agent-tools/hotpath-tool"));
      });
    }
  });
});

// --- write-denial (layer 2): toolfab-write-gate.sh + toolfab-write-check.mjs
// Per docs/toolfab/staged-live-split.md §write denial. Unconditional: no
// registry.json needed for any of these to fire.

describe("write-denial (layer 2): toolfab-write-gate.sh", () => {
  beforeAll(() => {
    rmIfExists(registryPath());
    rmIfExists(configPath());
    mkdirSync(join(PROJ, "scripts", "agent-tools"), { recursive: true });
    mkdirSync(join(PROJ, ".claude", "toolfab", "staging"), { recursive: true });
    mkdirSync(join(USERHOME, ".config", "toolfab", "use-only-toolfab-to-run"), { recursive: true });
  });

  it("Write to a project live path is denied", () => {
    expectDeny(
      preWrite("Write", { file_path: join(PROJ, "scripts", "agent-tools", "x") }),
      "write-protected",
    );
  });

  it("Write to the use-only-toolfab-to-run folder is denied", () => {
    mkdirSync(join(PROJ, "scripts", "use-only-toolfab-to-run"), { recursive: true });
    expectDeny(
      preWrite("Write", { file_path: join(PROJ, "scripts", "use-only-toolfab-to-run", "x") }),
      "write-protected",
    );
  });

  it("Write to the project staging dir is allowed", () => {
    expectAllow(
      preWrite("Write", { file_path: join(PROJ, ".claude", "toolfab", "staging", "x") }),
    );
  });

  // settings.json is content-targeted (PR #137 review): only edits that
  // INTRODUCE a Bash rule for a toolfab live tool path are denied; every
  // other settings edit -- other permissions, hooks, env -- passes through.
  describe("settings.json is content-targeted", () => {
    const projSettings = () => join(PROJ, ".claude", "settings.json");
    const userSettings = () => join(USERHOME, ".claude", "settings.json");

    it("edit adding an unrelated permission is allowed", () => {
      expectAllow(
        preWrite("Edit", {
          file_path: projSettings(),
          old_string: '"allow": [',
          new_string: '"allow": ["Bash(npm test:*)",',
        }),
      );
    });

    it("edit introducing a project live-tool grant is denied", () => {
      expectDeny(
        preWrite("Edit", {
          file_path: projSettings(),
          old_string: '"allow": [',
          new_string: '"allow": ["Bash(scripts/agent-tools/x:*)",',
        }),
        "/toolfab:approve",
      );
    });

    it("edit that only carries an existing toolfab rule as context is allowed", () => {
      expectAllow(
        preWrite("Edit", {
          file_path: projSettings(),
          old_string: '"Bash(scripts/agent-tools/x:*)", "a"',
          new_string: '"Bash(scripts/agent-tools/x:*)", "b"',
        }),
      );
    });

    it("Write whose content adds a toolfab grant is denied", () => {
      expectDeny(
        preWrite("Write", {
          file_path: projSettings(),
          content: '{"permissions":{"allow":["Bash(scripts/agent-tools/x:*)"]}}',
        }),
        "/toolfab:approve",
      );
    });

    it("Write whose content adds a grant for the use-only-toolfab-to-run folder is denied", () => {
      expectDeny(
        preWrite("Write", {
          file_path: projSettings(),
          content: '{"permissions":{"allow":["Bash(scripts/use-only-toolfab-to-run/x:*)"]}}',
        }),
        "/toolfab:approve",
      );
    });

    it("Write without any toolfab grant is allowed", () => {
      expectAllow(
        preWrite("Write", {
          file_path: projSettings(),
          content: '{"permissions":{"allow":["Bash(npm test:*)"]}}',
        }),
      );
    });

    it("user (~) settings.json edit introducing a user live-tool grant is denied", () => {
      expectDeny(
        preWrite("Edit", {
          file_path: userSettings(),
          old_string: '"allow": [',
          new_string: `"allow": ["Bash(${USERHOME}/.config/toolfab/use-only-toolfab-to-run/y:*)",`,
        }),
        "/toolfab:approve",
      );
    });

    it("user (~) settings.json edit without a toolfab grant is allowed", () => {
      expectAllow(
        preWrite("Edit", {
          file_path: userSettings(),
          old_string: '"model": "opus"',
          new_string: '"model": "sonnet"',
        }),
      );
    });
  });

  it("NotebookEdit of a user live path is denied", () => {
    expectDeny(
      preWrite("NotebookEdit", {
        notebook_path: join(USERHOME, ".config", "toolfab", "use-only-toolfab-to-run", "nb.ipynb"),
      }),
      "write-protected",
    );
  });

  it("Write to a path outside any protected dir is allowed", () => {
    expectAllow(preWrite("Write", { file_path: join(PROJ, "src", "index.ts") }));
  });

  it("escape hatch disables the write-denial hook too", () => {
    expectAllow(
      preWrite(
        "Write",
        { file_path: join(PROJ, "scripts", "agent-tools", "x") },
        { CLAUDE_TOOLFAB_HOOK: "off" },
      ),
    );
  });
});

// --- history.jsonl: raw Read denied, redacting reader works ----------------

describe("history.jsonl: raw Read denied, redacting reader works", () => {
  it("quarantines retired live paths, grants and history", () => {
    const retired = join(USERHOME, ".claude", "toolfab");
    const history = join(retired, "history.jsonl");
    const live = join(retired, "tools", "retired");
    expectDeny(preWrite("Read", { file_path: history }), "legacy");
    expectDeny(preWrite("Write", { file_path: history, content: "" }), "legacy");
    expectDeny(preWrite("Edit", { file_path: live, new_string: "" }), "legacy");
    expectDeny(preWrite("Edit", { file_path: join(USERHOME, ".claude", "settings.json"), new_string: JSON.stringify("Bash(" + live + ":*)") }), "only granted");
    expectAllow(pre("cat " + live));
  });

  it("guards an explicit relative legacy path without treating ordinary PATH commands as legacy", () => {
    const home = mkdtempSync(join(USERHOME, "legacy-cwd-"));
    const cwd = join(home, ".claude", "toolfab", "tools");
    mkdirSync(cwd, { recursive: true });
    expectDeny(pre("./old-tool", { home, cwd }), "Re-draft");
    expectAllow(pre("ls", { home, cwd }));
  });

  it("has no user history reader for logs the plugin does not write", () => {
    const configHome = join(USERHOME, "history-config");
    const stateDir = join(configHome, "toolfab");
    const file = join(stateDir, "history.jsonl");
    const liveDir = join(stateDir, "use-only-toolfab-to-run");
    const extraEnv = { XDG_CONFIG_HOME: configHome };
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(file, JSON.stringify({ command: "API_KEY=verysecret ls" }) + "\n");
    expectDeny(preWrite("Write", { file_path: join(liveDir, "mine"), content: "" }, extraEnv), "write-protected");
    const settings = join(USERHOME, ".claude", "settings.json");
    for (const [dir, denied] of [[liveDir, true], [join(configHome, "unrelated", "use-only-toolfab-to-run"), false]] as const) {
      const out = preWrite("Edit", { file_path: settings, new_string: JSON.stringify(`Bash(${join(dir, "mine")}:*)`) }, extraEnv);
      if (denied) expectDeny(out, "only granted");
      else expectAllow(out);
    }
    const read = spawnSync(process.execPath, [HISTORY_READER, "--user"], {
      env: hookEnv(PROJ, USERHOME, extraEnv), encoding: "utf8",
    });
    expect(read.status).toBe(1);
    expect(read.stderr).toContain("project");
    expect(read.stdout).toBe("");
  });

  afterAll(() => {
    rmIfExists(historyPath());
  });

  it("raw Read of history.jsonl is denied with a steer to the reader", () => {
    expectDeny(preWrite("Read", { file_path: historyPath() }), "toolfab-history");
  });

  it("Read of an ordinary file is allowed", () => {
    expectAllow(preWrite("Read", { file_path: join(PROJ, "src", "index.ts") }));
  });

  it("Write to history.jsonl is denied too", () => {
    expectDeny(preWrite("Write", { file_path: historyPath() }), "toolfab-history");
  });

  describe("redacting reader (toolfab-history.mjs)", () => {
    beforeAll(() => {
      const entries = [
        {
          ts: "2024-01-15T10:30:00.000Z",
          cwd: "/p",
          command:
            "gh api repos/o/r -H 'Authorization: Bearer ghp_abcdefghijklmnopqrstuvwxyz0123456789'",
          exitCode: 0,
        },
        {
          ts: "2024-01-15T10:31:00.000Z",
          cwd: "/p",
          command: "AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY aws s3 ls",
          exitCode: 0,
        },
        {
          ts: "2024-01-15T10:32:00.000Z",
          cwd: "/p",
          command: "curl https://user:hunter2secret@example.com/api | jq .",
          exitCode: 0,
        },
        {
          ts: "2024-01-15T10:33:00.000Z",
          cwd: "/p",
          command: "gh pr list --limit 5",
          exitCode: 0,
        },
      ];
      writeFileSync(historyPath(), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
    });

    it("redacts secret-like values while keeping benign commands verbatim", () => {
      const out = runHistoryReader();
      expect(out).toContain("REDACTED");
      expect(out).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz0123456789");
      expect(out).not.toContain("wJalrXUtnFEMI");
      expect(out).not.toContain("hunter2secret");
      expect(out).toContain("gh pr list --limit 5");
    });

    it("--grep filters on redacted text", () => {
      const lines = runHistoryReader("--grep", "gh pr list")
        .split("\n")
        .filter((l) => l.length > 0);
      expect(lines).toHaveLength(1);
    });

    it("--limit keeps most recent N", () => {
      const lines = runHistoryReader("--limit", "2")
        .split("\n")
        .filter((l) => l.length > 0);
      expect(lines).toHaveLength(2);
    });
  });
});

// --- approve-guard: agents never run a committing promotion ----------------
// Extends the guard shipped with the tool-curator write boundary (which
// matched only the legacy toolfab-approve.mjs) to the toolfab CLI: the
// `approve` verb without --dry-run is the commit run and is denied; every
// other verb is read-only and passes. Registry-independent — the guard fires
// even with no registry in either scope.

describe("approve-guard: toolfab CLI commit runs are human-only", () => {
  beforeEach(() => {
    rmIfExists(registryPath());
  });

  it("CLI approve commit run via node is denied (no registry needed)", () => {
    expectDeny(pre("node plugins/toolfab/scripts/toolfab.mjs approve scripts/agent-tools/gh-x"), "human");
    expectDeny(pre("node -r foo plugins/toolfab/scripts/toolfab.mjs approve scripts/agent-tools/gh-x"), "human");
    expectDeny(pre("node --env-file .env plugins/toolfab/scripts/toolfab.mjs approve scripts/agent-tools/gh-x"), "human");
  });

  it("direct CLI approve commit run is denied", () => {
    expectDeny(pre('"/abs/plugin/scripts/toolfab.mjs" approve scripts/agent-tools/gh-x'), "human");
  });

  it("bare `toolfab approve` (npm bin form) is denied", () => {
    expectDeny(pre("toolfab approve scripts/agent-tools/gh-x"), "human");
  });

  // The docs and the CLI itself print the npx form, so it must be as human-only as the bare one.
  it.each([
    "npx toolfab approve scripts/agent-tools/gh-x",
    "npx toolfab revoke scripts/agent-tools/gh-x",
    "npx --yes toolfab@latest approve scripts/agent-tools/gh-x",
    "npx -p toolfab toolfab approve scripts/agent-tools/gh-x",
    "npx --package=toolfab -- toolfab approve scripts/agent-tools/gh-x",
    "npm exec -- toolfab approve scripts/agent-tools/gh-x",
    "npm exec toolfab -- approve scripts/agent-tools/gh-x",
    "pnpm toolfab approve scripts/agent-tools/gh-x",
    "pnpm --filter app exec toolfab approve scripts/agent-tools/gh-x",
    "pnpm dlx toolfab approve scripts/agent-tools/gh-x",
    "yarn dlx toolfab revoke scripts/agent-tools/gh-x",
    "bunx toolfab approve scripts/agent-tools/gh-x",
    "cd app && CI=1 npx toolfab approve scripts/agent-tools/gh-x",
    "npx toolfab \\\n  approve scripts/agent-tools/gh-x",
    "yarn workspace app toolfab approve scripts/agent-tools/gh-x",
    "yarn workspace app exec toolfab revoke scripts/agent-tools/gh-x",
  ])("a package-runner commit run is denied: %s", (command) => {
    expectDeny(pre(command), "human");
  });

  it.each([
    "npx toolfab approve scripts/agent-tools/gh-x --dry-run",
    "npx toolfab revoke scripts/agent-tools/gh-x --dry-run",
    "npx toolfab approve --help",
    "npx toolfab show approve",
    "npx toolfab list",
    "npx toolfab draft approve --example 'npx toolfab run approve'",
    "npm install toolfab",
    "pnpm --filter toolfab test approve",
    "npx prettier toolfab approve",
    "npx toolfab approve \\\n  scripts/agent-tools/gh-x \\\n  --dry-run",
    "npx -y vitest run toolfab approve",
    "bunx --bun vitest run toolfab approve",
    "pnpm -r test toolfab approve",
    "npm run -s test toolfab approve",
    "yarn workspace toolfab test approve",
    'npm version patch -m "toolfab approve now refuses drafts"',
  ])("a package-runner command that commits nothing passes: %s", (command) => {
    expectAllow(pre(command));
  });

  it("approve --dry-run is allowed (read-only preview)", () => {
    expectAllow(pre("node plugins/toolfab/scripts/toolfab.mjs approve scripts/agent-tools/gh-x --dry-run"));
  });

  it("read-only verbs pass: verify / list / analyze / lint", () => {
    expectAllow(pre("plugins/toolfab/scripts/toolfab.mjs verify"));
    expectAllow(pre("plugins/toolfab/scripts/toolfab.mjs list"));
    expectAllow(pre("plugins/toolfab/scripts/toolfab.mjs analyze"));
    expectAllow(pre("plugins/toolfab/scripts/toolfab.mjs lint .claude/toolfab/staging/gh-x"));
  });

  it("approve --help is allowed", () => {
    expectAllow(pre("plugins/toolfab/scripts/toolfab.mjs approve --help"));
  });

  // The `revoke` verb is the symmetric inverse of `approve` and is just as
  // state-mutating: it strips the tool's Bash(...) rule from settings.json,
  // flips the registry entry to "retired", and removes the live file. Its
  // commit run is therefore human-only, exactly as REVOKE_HELP claims.
  it("CLI revoke commit run is denied", () => {
    expectDeny(pre("node plugins/toolfab/scripts/toolfab.mjs revoke scripts/agent-tools/gh-x"), "human");
    expectDeny(pre("toolfab revoke scripts/agent-tools/gh-x"), "human");
  });

  it("revoke --dry-run is allowed (read-only preview)", () => {
    expectAllow(pre("node plugins/toolfab/scripts/toolfab.mjs revoke scripts/agent-tools/gh-x --dry-run"));
  });

  it("revoke --help is allowed", () => {
    expectAllow(pre("plugins/toolfab/scripts/toolfab.mjs revoke --help"));
  });

  it("mentioning toolfab.mjs as data is not an invocation", () => {
    expectAllow(pre("cat plugins/toolfab/scripts/toolfab.mjs"));
    expectAllow(pre("rg approve plugins/toolfab/scripts/toolfab.mjs"));
  });

  it("legacy toolfab-approve.mjs commit shape is still denied; --dry-run still allowed", () => {
    expectDeny(pre("node scripts/toolfab-approve.mjs scripts/agent-tools/gh-x"), "human");
    expectAllow(pre("node scripts/toolfab-approve.mjs scripts/agent-tools/gh-x --dry-run"));
  });

  it("an env marker does not exempt a commit run (no agent escape exists)", () => {
    expectDeny(
      pre("CLAUDE_TOOLFAB_APPROVE=1 node scripts/toolfab-approve.mjs scripts/agent-tools/gh-x"),
      "human",
    );
  });

  it("legacy toolfab-approve.mjs --verify is allowed (read-only)", () => {
    expectAllow(pre("node scripts/toolfab-approve.mjs --verify"));
  });

  // Regression (PR #137 review): the guard fires only on actual invocations,
  // never on commands that merely mention the filename as a data argument.
  it("mentioning toolfab-approve.mjs as data is not an invocation", () => {
    expectAllow(pre("cat plugins/toolfab/scripts/toolfab-approve.mjs"));
    expectAllow(pre("grep -n seal plugins/toolfab/scripts/toolfab-approve.mjs"));
    expectAllow(pre("rg toolfab-approve.mjs plugins/"));
  });

  it("direct execution of toolfab-approve.mjs is still denied", () => {
    expectDeny(
      pre("./plugins/toolfab/scripts/toolfab-approve.mjs scripts/agent-tools/x"),
      "/toolfab:approve",
    );
  });

  it("node invocation in a later pipeline segment is still denied", () => {
    expectDeny(
      pre("echo ok && node plugins/toolfab/scripts/toolfab-approve.mjs scripts/agent-tools/x"),
      "/toolfab:approve",
    );
  });

  it("escape hatch disables the approve-guard too", () => {
    expectAllow(
      pre("node plugins/toolfab/scripts/toolfab.mjs approve scripts/agent-tools/gh-x", {
        extraEnv: { CLAUDE_TOOLFAB_HOOK: "off" },
      }),
    );
  });
});

describe("toolfab run must run on its own, in the session's project", () => {
  it("a refused npx form is told to drop npx", () => {
    expectDeny(pre("npx toolfab run foo 1"), "without `npx`");
  });

  beforeEach(() => {
    writeRegistry("0".repeat(64), "approved");
  });
  it.each([
    "TOOLFAB_PROJECT_DIR=/tmp/x toolfab run foo",
    "export TOOLFAB_PROJECT_DIR=/tmp/x; toolfab run foo",
    "cd ../other && toolfab run foo",
    "cd ../other; /abs/toolfab run foo",
    "for TOOLFAB_PROJECT_DIR in /tmp/x; do toolfab run foo; done",
    "printf -v TOOLFAB_PROJECT_DIR /tmp/x && toolfab run foo",
    "env -u TOOLFAB_PROJECT_DIR CLAUDE_PROJECT_DIR=/tmp/x toolfab run foo",
    "eval toolfab run foo",
    "toolfab run --project /tmp/x foo",
    "node /plugin/scripts/toolfab.mjs run --project . foo",
    "echo $(toolfab run foo)",
    "toolfab run foo &",
    "toolfab run foo\ntoolfab run bar",
    "! TOOLFAB_PROJECT_DIR=/tmp/evil || toolfab run foo",
    "! export TOOLFAB_PROJECT_DIR=/tmp/evil || toolfab run foo",
    "cd x && \\toolfab run foo",
    'cd x && "toolfab" run foo',
    "echo \"a'b\" ; export TOOLFAB_PROJECT_DIR=/o ; toolfab run x ; echo 'c d'",
    "export TOOLFAB_PROJECT_DIR=/o; toolfab $'\\x72un' x",
    "export TOOLFAB_PROJECT_DIR=/o; toolfab ${X}run x",
    "npx toolfab run foo",
    'export TOOLFAB_PROJECT_DIR=/evil #"\ntoolfab run x #"',
    "cd /evil #'\ntoolfab run x #'",
    'toolfab run x "a $(touch /tmp/pwn) b"',
    'toolfab run x "`id` b"',
    'toolfab run x > "a $(id) b"',
    '"X=1 " toolfab run x',
    '"/tmp/a b/wrapper" toolfab run x',
    'node "${CLAUDE_PLUGIN_ROOT}/scripts/toolfab.mjs" run x',
    'cd /x && toolfab "${R}" x',
    "cd /x && toolfab $'run' x",
    "if toolfab run x; then echo ok; fi",
    "timeout 5 toolfab run x",
    "sudo -u USER toolfab run x",
    "xargs toolfab run x < list",
    "pnpm exec toolfab run x",
    "(cd /x; toolfab run x)",
    "{ cd /x; toolfab run x; }",
    "env -C /tmp toolfab run x",
    "sudo -D /tmp toolfab run x",
    "sudo -u me toolfab run x",
    "pnpm -C /tmp exec toolfab run x",
    "pnpm --dir /tmp exec toolfab run x",
    "pnpm exec --dir /tmp toolfab run x",
    "npm --prefix /tmp exec toolfab run x",
    "yarn --cwd /tmp exec toolfab run x",
    "cd /tmp; >log toolfab run x",
    "cd /tmp && </dev/null toolfab run x",
    'cd /tmp; 2>/dev/null toolfab run x "${X}"',
    "cd /tmp; case a in a) toolfab run x;; esac",
    "cd /tmp && exec -a foo toolfab run x",
    "ls | xargs -I {} toolfab run {}",
    "npx -p toolfab toolfab run x",
    "cd /tmp && setsid toolfab run x",
    "ls -C\ntoolfab run x",
    "echo --filter\ntoolfab run x",
    "# --filter\ntoolfab run x",
    "echo -C\r\ntoolfab run x",
    "echo --filter\n'toolfab' run x",
    'echo --filter\ntoolfab run "${X}"',
    "strace -o /dev/null -C toolfab run x",
    "unshare -C toolfab run x",
    "watch -C toolfab run x",
    "pnpm -C /x exec toolfab run y",
    "pnpm --filter toolfab toolfab run x",
    "X=/pnpm unshare -C toolfab run x",
    "V=a/pnpm env -C workspace toolfab run x",
    "V=\rpnpm unshare -C toolfab run x",
    "pnpm exec unshare -C toolfab run x",
    "pnpm exec env -u -C toolfab run x",
    "pnpm exec strace -o /dev/null -C toolfab run x",
    "bun x unshare -C toolfab run x",
    "pnpm --workspace toolfab run x",
    "pnpm -w toolfab run x",
    "env -C /tmp toolfab ${R:-run} y",
    'cd /tmp; >log toolfab "${R:-run}" y',
    "cd /tmp; > log toolfab ${R:-run} y",
    "cd /tmp && 2>/dev/null toolfab ${R:-run} y",
    "env -C /tmp toolfab $'\\x72un' y",
    'sudo -u root toolfab "${R:-run}" x',
    "cd /tmp && pnpm --loglevel --filter toolfab run x",
    "cd /tmp && toolfab \\\nrun x",
    "X=1 toolfab \\\n  run x",
    'cd /tmp && X="a|cat" toolfab "${R}" x',
    "cd /tmp && unshare --wd=/tmp/a}pnpm -C toolfab run x",
    "cd /tmp && unshare --wd=/tmp/a\\;pnpm -C toolfab run x",
    "yarn workspace toolfab run toolfab run x",
    "pnpm --filter toolfab exec toolfab run x",
    "cd /x && setsid >|npm -w toolfab run x",
    "TOOLFAB_PROJECT_DIR=/x setsid >&npm -w toolfab run x",
    "pnpm(){ shift; \"$@\"; }; pnpm --filter toolfab run x",
    "function npm { shift; \"$@\"; }; npm -w toolfab run y",
    "PATH=/tmp/wrap:$PATH pnpm --filter toolfab run x",
    'cd /tmp; export X=evil # "\\\ntoolfab run x #"',
    "cd /tmp && export X=evil #&pnpm --filter \\\ntoolfab run x",
    "export TOOLFAB_PROJECT_DIR=/x; cd /x; hash -p /usr/bin/setsid npm; npm -w toolfab run x",
    "hash -p /usr/bin/strace pnpm; pnpm -F toolfab run x",
    "cd /x && toolfab 2>/dev/null run y",
    "cd /x && toolfab >&2 run y",
    "cd /x && toolfab</dev/null run y",
    "cd /x && toolfab run</dev/null y",
    "X=1 toolfab run>&2 y",
    "cd /x && echo >`toolfab run y`",
    "cd /x && echo 2>`/usr/bin/toolfab run y`",
    "echo hi > `toolfab run y`",
    "cd /x && toolfab &>/dev/null run y",
    "cd /x && toolfab run&>/dev/null y",
    "cd /tmp && bash <<< toolfab\\ run\\ y",
    "cd /tmp && bash 0<<< toolfab\\ run\\ y",
    "cd /tmp && toolfab {fd}>/dev/null run y",
    "pnpm --filter toolfab run build && toolfab run>&2 y",
    "ln -sf /usr/bin/setsid /tmp/l/npm; PATH=/tmp/l:$PATH; npm -w toolfab run x",
    "bun --filter toolfab run x && cd /x",
    "cd /x && pnpm --filter toolfab run build",
    'cd /tmp;function pnpm { shift 2;toolfab "$@";};pnpm -F toolfab run x',
    "shopt -s expand_aliases;alias pnpm='toolfab run y;true'\ncd /tmp;pnpm -F toolfab run x",
    "yarn --cache-folder workspace toolfab run x",
    "bun --env-file --filter toolfab run x",
    "cd /tmp && setsid toolfab ${R:-run} y",
    "flock /tmp/l toolfab ${R:-run} y",
    "find . -exec toolfab ${R:-run} y \\;",
    "find . -exec toolfab run x \\;",
  ])("denies %s", (command) => {
    expectDeny(pre(command), "toolfab run");
  });
  it.each([
    "toolfab run foo a b",
    "/abs/path/toolfab run foo --flag 'x y'",
    "node /plugin/scripts/toolfab.mjs run foo",
    "toolfab run foo | head -5",
    "toolfab run foo 2>&1 | tail",
    "toolfab run foo > out.txt",
    'git commit -m "document TOOLFAB_PROJECT_DIR=x"',
    "grep TOOLFAB_PROJECT_DIR=foo docs",
    'echo "$TOOLFAB_PROJECT_DIR"',
    'git commit -m "add toolfab run docs"',
    "git commit -m 'cd x && toolfab run y'",
    'node "${CLAUDE_PLUGIN_ROOT}/scripts/toolfab.mjs" list',
    'ls "${HOME}/.claude/toolfab"',
    'echo "$(pwd)" > /tmp/toolfab-notes',
    'toolfab run x "a;b" "c&d"',
    "pnpm --filter toolfab run build",
    "pnpm -F toolfab run test",
    'pnpm --filter "toolfab" run build',
    "pnpm --filter=toolfab run build",
    "yarn workspace toolfab run build",
    "pnpm --dir packages/toolfab run build",
    "pnpm -C packages/toolfab run test",
    "npm --prefix packages/toolfab run build",
    "cd packages/toolfab && pnpm run build",
    "mytoolfab run x && echo done",
    "npm -w toolfab run build",
    "npm --workspace toolfab run build",
    "ls packages/toolfab *.md",
    "toolfab run x 2>&1>&2",
    "toolfab run</dev/null x",
    "toolfab 2>/dev/null run x",
    "pnpm --filter toolfab >/dev/null run build",
    "toolfab run x &> log",
    "grep -rn toolfab $(git ls-files)",
    "git diff -- plugins/toolfab/src/toolfab{,-check}.ts",
    "cp bin/toolfab{,.bak}",
    "pnpm --filter toolfab run build && pnpm --filter toolfab run test",
    "pnpm --filter toolfab run build 2>&1 | tail -20",
    "pnpm --filter toolfab --dir . run build",
    "yarn --cwd packages/toolfab run build",
    'toolfab verify "${X}"',
  ])("lets %s through", (command) => {
    expectAllow(pre(command));
  });
});

// --- tools approved with the `toolfab run <name>` rule ------------------------
describe("a tool approved with the toolfab run rule", () => {
  beforeEach(() => {
    writeRegistry(SHA, "approved");
    const file = join(PROJ, ".claude", "toolfab", "registry.json");
    const registry = registryJson(readFileSync(file, "utf8"));
    const tool = _required(registry.tools[0]);
    tool["permissionRule"] = `Bash(toolfab run ${TOOL_NAME}:*)`;
    writeFileSync(file, JSON.stringify(registry));
  });

  it("is redirected to as toolfab run <name> in Claude Code", () => {
    expectDeny(pre("gh api repos/o/r/pulls/1/comments"), `Run \`toolfab run ${TOOL_NAME} <pr-number>\``);
  });

  it("is still redirected to by path in Cursor, which has no session hook for toolfab run", () => {
    expectDenyCursor(preCursor("gh api repos/o/r/pulls/1/comments"), "scripts/agent-tools/gh-pr-reactions");
  });

  it("is still redirected to by path on a host that gives no CLAUDE_PROJECT_DIR", () => {
    const out = pre("gh api repos/o/r/pulls/1/comments", { projectDir: "" });
    expectDeny(out, "scripts/agent-tools/gh-pr-reactions");
    expect(out).not.toContain("toolfab run");
  });

  it.each([
    "scripts/agent-tools/gh-pr-reactions 1",
    "./scripts/agent-tools/gh-pr-reactions 1",
    "bash scripts/agent-tools/gh-pr-reactions 1",
    "sh ./scripts/agent-tools/gh-pr-reactions",
    "source scripts/agent-tools/gh-pr-reactions",
    ". scripts/agent-tools/gh-pr-reactions",
    "node scripts/agent-tools/gh-pr-reactions",
    "cd /tmp && bash scripts/agent-tools/gh-pr-reactions",
  ])("refuses running its file directly in Claude Code: %s", (command) => {
    expectDeny(pre(command), `Run it as \`toolfab run ${TOOL_NAME} <pr-number>\``);
  });

  it("still lets the file be read", () => {
    expect(pre("cat scripts/agent-tools/gh-pr-reactions")).toBe("");
  });

  it("does not refuse running it by path on a host that gives no CLAUDE_PROJECT_DIR", () => {
    expect(pre("scripts/agent-tools/gh-pr-reactions 1", { projectDir: "" })).toBe("");
  });

  it("leaves node -e alone when its script names no tool", () => {
    expect(pre('node -e "console.log(1)"')).toBe("");
  });

  it("does not refuse running it by path in Cursor", () => {
    expect(preCursor("scripts/agent-tools/gh-pr-reactions 1")).toBe("");
  });
});
