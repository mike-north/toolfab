/** Compare the installed replacement hook with the pinned watch/cover hook on the same registrations. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, symlinkSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { afterAll, expect, it } from "vitest";

import { cleanupTmpDirs, newHome, newProj, REPO_ROOT } from "../packages/toolfab/tests/helpers.js";

afterAll(cleanupTmpDirs);

const hosts = ["claude", "cursor", "codex"] as const;
type Host = typeof hosts[number];
const legacyHook = join(REPO_ROOT, "tests/fixtures/origin-main/scripts/toolfab-check.mjs");
const replacementHook = join(REPO_ROOT, "plugins/toolfab/scripts/toolfab-check.mjs");
const live = "scripts/use-only-toolfab-to-run/branch-report";
const name = "branch-report";
const script = "#!/bin/bash\nprintf 'report\\n'\n";

/** Separate replacement decisions from the integrity denial Claude uses for direct approved scripts. */
type Decision = "redirect" | "allow" | "integrity-denial";

/** Each named difference fixes both sides' expected decision so the exception cannot go stale silently. */
interface CorpusRow {
  readonly id: string;
  readonly command: string;
  readonly prefix: string;
  readonly watch?: "defaults";
  readonly legacy?: Decision;
  readonly difference?: { readonly name: string; readonly current: Decision | Readonly<Record<Host, Decision>> };
  readonly path?: "approved" | "symlink" | "other-first" | "alias";
  readonly drifted?: boolean;
  readonly advice?: boolean;
}

/** Translate a literal-word replacement declaration to an equivalent legacy regex for comparison. */
function coverFor(prefix: string): string {
  const words = prefix.split(" ").map((word) => word.split("*").map((text) =>
    text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join(String.raw`[^\s;&|()]+`));
  return String.raw`(?:^|[\s|&;(])${words.join(String.raw`\s+`)}(?=$|[\s|&;)])`;
}

/** Send the native payload each host uses, without executing the command under review. */
function invoke(hook: string, host: Host, command: string, project: string, home: string, path: string): string {
  const cursor = host === "cursor";
  const child = spawnSync(process.execPath, [hook], {
    cwd: project,
    input: JSON.stringify({
      hook_event_name: cursor ? "preToolUse" : "PreToolUse",
      tool_name: cursor ? "Shell" : "Bash",
      tool_input: { command },
      cwd: project,
      ...(host === "codex" ? { turn_id: "codex-parity" } : {}),
    }),
    env: {
      ...process.env,
      PATH: path,
      HOME: home,
      XDG_CONFIG_HOME: "",
      CLAUDE_PROJECT_DIR: host === "claude" ? project : undefined,
      CURSOR_PROJECT_DIR: cursor ? project : undefined,
      CURSOR_PLUGIN_ROOT: undefined,
      CLAUDE_TOOLFAB_HOOK: undefined,
    },
    encoding: "utf8",
  });
  expect(child.status, child.stderr).toBe(0);
  return child.stdout;
}

/** Read only the hook decision and replacement reason, allowing different host response envelopes. */
function decision(output: string): Decision {
  if (!/"(?:permissionDecision|permission)"\s*:\s*"deny"/.test(output)) return "allow";
  return output.includes("A purpose-built, pre-approved tool") ? "redirect" : "integrity-denial";
}

/** The 53 cases from the original wrapper matrix, including every inherited operand spelling. */
function wrapperCorpus(): CorpusRow[] {
  const options = {
    sudo: [
      ["-u", "user"], ["-g", "group"], ["-h", "host"], ["-p", "prompt"],
      ["-C", "3"], ["-D", "/tmp"], ["-r", "role"], ["-t", "type"], ["-U", "user"],
      ["--user", "user"], ["--group", "group"], ["--host", "host"], ["--prompt", "prompt"],
      ["--chdir", "/tmp"], ["--role", "role"], ["--type", "type"], ["--other-user", "user"],
    ],
    env: [
      ["-u", "VAR"], ["-C", "/tmp"], ["-S", "''"], ["--unset", "VAR"], ["--chdir", "/tmp"],
      ["--split-string", "''"], ["--block-signal", "INT"], ["--default-signal", "INT"], ["--ignore-signal", "INT"],
    ],
    "command time": [["-o", "log"], ["-f", "%e"], ["--output", "log"], ["--format", "%e"]],
    node: [
      ["-r", "./preload.cjs"], ["--require", "./preload.cjs"], ["--import", "./preload.mjs"],
      ["--loader", "./loader.mjs"], ["--env-file", "./local.env"],
    ],
  } as const;
  const simple = [
    ...["env", "command", "exec", "sudo", "nohup", "time", "command time -l", "env time -l"].map((wrapper) => [wrapper, "git --version"] as const),
    ...["bash", "sh", "source", ".", "node"].map((wrapper) => [`${wrapper} --`, wrapper === "node" ? "./status.mjs detail" : "./status.sh detail"] as const),
  ].map(([wrapper, prefix]) => ({ id: `wrapper ${wrapper}`, command: `${wrapper} ${prefix}`, prefix }));
  const operands = Object.entries(options).flatMap(([wrapper, flags]) => flags.map(([flag, operand]) => {
    const prefix = wrapper === "node" ? "./status.mjs detail" : "git --version";
    return { id: `operand ${wrapper} ${flag}`, command: `${wrapper} ${flag} ${operand} ${prefix}`, prefix };
  }));
  const code = ["-e", "--eval", "-p", "--print"].map((flag): CorpusRow => ({
    id: `Node inline code ${flag}`, command: `node ${flag} '0' ./status.mjs detail`, prefix: "./status.mjs detail",
    difference: { name: "Node inline-code operands leave trailing words as data", current: "allow" },
  }));
  return [...simple, ...operands, ...code, {
    id: "nonempty env split", command: "env -S 'printf %s' git --version", prefix: "git --version",
    difference: { name: "Nonempty env split is an opaque command operand", current: "allow" },
  }];
}

/** The shipped defaults explicitly exempt these host spellings for both download commands. */
const downloadRows = ["curl", "wget"].flatMap((prefix): CorpusRow[] => [
  { id: `${prefix} public URL`, command: `${prefix} https://example.com/`, prefix, watch: "defaults" },
  ...["localhost", "127.0.0.1"].map((host): CorpusRow => ({
    id: `${prefix} ${host} exemption`, command: `${prefix} http://${host}:3000/`, prefix, watch: "defaults", legacy: "allow",
  })),
]);

/** Keep the corpus explicit about lexical matches the shell facts intentionally refine. */
const corpus: CorpusRow[] = [
  ...wrapperCorpus(),
  ...downloadRows,
  { id: "per-host advice", command: "git status --short", prefix: "git status", advice: true },
  { id: "word boundary", command: "git statusline", prefix: "git status", legacy: "allow" },
  { id: "sudo environment assignment", command: "A=1 env -u NAME git status", prefix: "git status" },
  { id: "option terminator", command: "command -- git status", prefix: "git status" },
  ...["time git status", "command time git status", "env time git status"].map((command) => ({ id: command, command, prefix: "time git status" })),
  { id: "unwrapped time prefix", command: "git status", prefix: "time git status", legacy: "allow" },
  { id: "timing target", command: "time -p git status", prefix: "git status" },
  { id: "time keyword option", command: "time -p git status", prefix: "time -p git status" },
  { id: "time keyword before a pipeline", command: "time git status | cat", prefix: "time git status" },
  { id: "time keyword does not decorate later pipeline stages", command: "time printf x | git status", prefix: "time git status", legacy: "allow" },
  { id: "explicit time git log", command: "time git log", prefix: "time git log" },
  { id: "BSD time status", command: "command time -l git status", prefix: "git status" },
  ...["builtin", "command builtin", "builtin --"].map((wrapper) => ({
    id: wrapper, command: `${wrapper} printf report`, prefix: "printf report",
  })),
  ...["", "/bin/bash", "bash -O extglob", "bash +x", "bash --rcfile ./profile", "bash -x --",
    "bash", "sh", "sh -x", "source", "source --", ".", ". --", "env -i bash -x --"].map((wrapper) => ({
    id: `shell script ${wrapper || "direct"}`, command: `${wrapper ? `${wrapper} ` : ""}./status.sh detail`, prefix: "./status.sh detail",
  })),
  ...["", "node", "node --require=./preload.cjs"].map((wrapper) => ({
    id: `Node script ${wrapper || "direct"}`, command: `${wrapper ? `${wrapper} ` : ""}./status.mjs detail`, prefix: "./status.mjs detail",
  })),
  ...["bash", "sh", "source", "."].map((wrapper) => ({
    id: `legacy script path through ${wrapper}`, command: `${wrapper} scripts/legacy.sh`, prefix: "scripts/legacy.sh",
  })),
  { id: "legacy Node script path", command: "node scripts/legacy.mjs", prefix: "scripts/legacy.mjs" },
  { id: "literal wildcard argument", command: "gh api repos/acme/widgets/pulls/42/comments", prefix: "gh api repos/*/pulls/*/comments", watch: "defaults" },
  { id: "unresolved wildcard argument", command: "gh api repos/acme/widgets/pulls/$PR/comments", prefix: "gh api repos/*/pulls/*/comments", watch: "defaults",
    difference: { name: "Unresolved expansions cannot establish a prefix", current: "allow" } },
  { id: "quoted argument", command: "git 'status'", prefix: "git status", legacy: "allow",
    difference: { name: "Shell quote removal resolves an argv word", current: "redirect" } },
  { id: "called function", command: "f() { git status; }; f", prefix: "git status" },
  { id: "uncalled function", command: "f() { git status; }; declare -f f", prefix: "git status",
    difference: { name: "An uncalled function body does not execute", current: "allow" } },
  { id: "subshell function", command: "(f() { git status; }); f", prefix: "git status",
    difference: { name: "A subshell definition does not escape", current: "allow" } },
  { id: "approved script on PATH", command: name, prefix: "branch-*", path: "approved", legacy: "allow" },
  { id: "approved script through a PATH symlink", command: name, prefix: "branch-*", path: "symlink", legacy: "allow" },
  { id: "different executable comes first on PATH", command: name, prefix: "branch-*", path: "other-first", legacy: "allow",
    difference: { name: "A basename alone does not identify the approved replacement", current: "redirect" } },
  { id: "differently named PATH alias", command: "branch-alias", prefix: "branch-*", path: "alias",
    difference: { name: "A PATH alias identifies the pinned script", current: { claude: "integrity-denial", cursor: "allow", codex: "allow" } } },
  { id: "drifted script behind a differently named PATH alias", command: "branch-alias", prefix: "branch-*", path: "alias", drifted: true,
    difference: { name: "A PATH alias identifies the pinned script", current: "integrity-denial" } },
  { id: "quoted PATH alias to a drifted script", command: "'branch-alias'", prefix: "branch-*", path: "alias", drifted: true, legacy: "allow",
    difference: { name: "A PATH alias identifies the pinned script", current: "integrity-denial" } },
];

it.each(corpus)("$id matches the pinned hook on all three hosts", (row) => {
  const project = newProj();
  const home = newHome();
  const state = join(project, ".claude/toolfab");
  const target = join(project, live);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, row.drifted ? "#!/bin/bash\nexit 1\n" : script, { mode: 0o755 });
  const cover = coverFor(row.prefix);
  writeFileSync(join(state, "registry.json"), JSON.stringify({
    tools: [{
      name, path: live, status: "approved", approvedName: name,
      approvedSha256: createHash("sha256").update(script).digest("hex"),
      permissionRule: `Bash(toolfab run ${name}:*)`, covers: [cover], replaces: [row.prefix],
    }],
  }));
  if (row.watch !== "defaults") {
    writeFileSync(join(state, "config.json"), JSON.stringify({ watchlist: { add: [cover] } }));
  }
  const bins = [dirname(target)];
  if (row.path === "symlink" || row.path === "other-first" || row.path === "alias") {
    const alternate = join(project, "bin");
    mkdirSync(alternate);
    if (row.path === "other-first") writeFileSync(join(alternate, name), "#!/bin/bash\nexit 0\n", { mode: 0o755 });
    else symlinkSync(target, join(alternate, row.path === "alias" ? "branch-alias" : name));
    bins.unshift(alternate);
  }
  const path = [...(row.path ? bins : []), process.env["PATH"] ?? ""].join(delimiter);

  for (const host of hosts) {
    const before = invoke(legacyHook, host, row.command, project, home, path);
    const after = invoke(replacementHook, host, row.command, project, home, path);
    const direct = row.path && row.command === name && host === "claude";
    const expected = direct ? "integrity-denial" : row.legacy ?? "redirect";
    expect.soft(decision(before), `${host}, pinned baseline`).toBe(expected);
    const difference = row.difference;
    const detail = difference ? `${host}, ${difference.name}` : `${host}, parity`;
    const current = difference?.current ?? decision(before);
    expect.soft(decision(after), detail).toBe(typeof current === "string" ? current : current[host]);
    if (row.advice) {
      const call = host === "claude" ? `toolfab run ${name}` : live;
      expect.soft(before, `${host}, pinned advice`).toContain(`Run \`${call}\``);
      expect.soft(after, `${host}, current advice`).toContain(`Run \`${call}\``);
    }
  }
});
