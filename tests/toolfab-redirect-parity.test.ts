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

/** Freeze intentional argv-prefix differences from raw text matching on both sides. */
interface CorpusRow {
  readonly id: string;
  readonly command: string;
  readonly prefix: string;
  readonly watch?: "defaults";
  readonly legacyCover?: string;
  readonly legacy?: Decision;
  readonly argvPrefixDifference?: { readonly name: string; readonly current: Decision | Readonly<Record<Host, Decision>> };
  readonly parserLimit?: string;
  readonly pendingDifference?: { readonly name: string; readonly current: Decision };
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

/** Send the native payload each host uses, without executing the fixture command. */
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

/** Preserve legacy decisions for wrapper options and file operands awaiting projection. */
const wrapperPending = { name: "Wrapper grammar and interpreter file operands", current: "allow" } as const;
const downloadPending = { name: "Download option operands and URL selectors", current: "redirect" } as const;

/** Compare the original wrapper and option matrix. */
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
  ].map(([wrapper, prefix]) => ({ id: `wrapper ${wrapper}`, command: `${wrapper} ${prefix}`, prefix, ...(["env", "command", "sudo", "nohup", "time"].includes(wrapper) ? {} : { pendingDifference: wrapperPending }) }));
  const operands = Object.entries(options).flatMap(([wrapper, flags]) => flags.map(([flag, operand]) => {
    const prefix = wrapper === "node" ? "./status.mjs detail" : "git --version";
    const supported = (wrapper === "sudo" && flag === "-u") ||
      (wrapper === "env" && ["-u", "-C", "--unset", "--chdir"].includes(flag));
    return { id: `operand ${wrapper} ${flag}`, command: `${wrapper} ${flag} ${operand} ${prefix}`, prefix,
      ...(supported ? {} : { pendingDifference: wrapperPending }) };
  }));
  const code = ["-e", "--eval", "-p", "--print"].map((flag): CorpusRow => ({
    id: `Node inline code ${flag}`, command: `node ${flag} '0' ./status.mjs detail`, prefix: "./status.mjs detail",
    argvPrefixDifference: { name: "Node inline-code operands leave trailing words as data", current: "allow" },
  }));
  return [...simple, ...operands, ...code, {
    id: "nonempty env split", command: "env -S 'printf %s' git --version", prefix: "git --version",
    argvPrefixDifference: { name: "Nonempty env split is an opaque command operand", current: "allow" },
  }];
}

/** The shipped defaults explicitly exempt these host spellings for both download commands. */
const downloadRows = ["curl", "wget"].flatMap((prefix): CorpusRow[] => [
  { id: `${prefix} public URL`, command: `${prefix} https://example.com/`, prefix, watch: "defaults" },
  ...["localhost", "127.0.0.1"].map((host): CorpusRow => ({
    id: `${prefix} ${host} exemption`, command: `${prefix} http://${host}:3000/`, prefix, watch: "defaults", legacy: "allow",
  })),
]);

/** The migration is compared against the actual legacy README regex. */
const commentsPrefix = "gh api repos/acme/widgets/pulls/*/comments";
const legacyCommentsCover = String.raw`gh(_\w+)?\s+api\b.*repos/acme/widgets/pulls/\d+/comments`;

/** These modeled wrapper forms all leave the same argv prefix as a direct invocation. */
const addedWrapperRows: CorpusRow[] = [
  ...["env -P /usr/bin", "command time -v", "command time -vq", "command time -a", "command time -q",
    "command time --append", "command time --quiet", "command time --verbose", "command time --portability"].map((wrapper) => ({
    id: wrapper, command: `${wrapper} git status`, prefix: "git status",
  })),
  ...["zsh", "/bin/zsh", "ksh", "ksh93", "dash", "zsh -o ERR_EXIT", "zsh -oERR_EXIT", "ksh -o errexit", "ksh -oerrexit", "dash -e"].map((wrapper) => ({
    id: `${wrapper} script`, command: `${wrapper} ./status.sh detail`, prefix: "./status.sh detail",
  })),
  ...([
    ["--conditions", "development"], ["-C", "development"], ["--env-file-if-exists", ".env"], ["--inspect-port", "9230"],
    ["--experimental-loader", "./loader.mjs"], ["--input-type", "module"], ["--cpu-prof-dir", "./profile"],
    ["--max-http-header-size", "8192"], ["--dns-result-order", "ipv4first"], ["--test-reporter", "spec"],
    ["--trace-event-categories", "node"], ["--stack-trace-limit", "32"], ["--redirect-warnings", "./warnings.log"],
  ] as const).map(([flag, value]) => ({
    id: `Node ${flag} operand`, command: `node ${flag} ${value} ./status.mjs detail`, prefix: "./status.mjs detail",
  })),
  { id: "Node attached required option", command: "node --conditions=development ./status.mjs detail", prefix: "./status.mjs detail" },
  { id: "Node attached optional option", command: "node --inspect=9230 ./status.mjs detail", prefix: "./status.mjs detail" },
  { id: "Node bare optional option", command: "node --inspect ./status.mjs detail", prefix: "./status.mjs detail" },
  { id: "Node single-field parameter as an option operand", command: 'node --conditions "$MODE" ./status.mjs detail', prefix: "./status.mjs detail" },
];

/** Keep the corpus explicit about lexical matches the shell facts intentionally refine. */
const corpus: CorpusRow[] = [
  ...["find src -name '*.ts' -print0 | xargs -0 prettier --write", "find src -name '*.ts' -exec prettier --write {} +"].map((command) => ({
    id: command, command, prefix: "prettier --write", pendingDifference: { name: "Batch launcher targets", current: "allow" as const },
  })),
  ...wrapperCorpus(),
  ...addedWrapperRows.map((row) => ({ ...row, pendingDifference: wrapperPending })),
  ...downloadRows,
  { id: "curl basic flags", command: "curl -fsS http://localhost/health", prefix: "curl", watch: "defaults", legacy: "allow" },
  { id: "curl URL selector", command: "curl --url=http://localhost/report", prefix: "curl", watch: "defaults", legacy: "allow", pendingDifference: downloadPending },
  { id: "wget output operand", command: "wget --output-document report.json http://127.0.0.1/report", prefix: "wget", watch: "defaults", legacy: "allow", pendingDifference: downloadPending },
  { id: "per-host advice", command: "git status --short", prefix: "git status", advice: true },
  { id: "word boundary", command: "git statusline", prefix: "git status", legacy: "allow" },
  ...["true # git status", "echo git status", "command -v git status", "command -V git status"].map((command): CorpusRow => ({
    id: command, command, prefix: "git status",
    argvPrefixDifference: { name: "Comments, arguments and lookup queries do not execute that argv", current: "allow" },
  })),
  ...["git status>/tmp/report", "git 2>/dev/null status"].map((command): CorpusRow => ({
    id: command, command, prefix: "git status", legacy: "allow",
    argvPrefixDifference: { name: "Redirections are outside argv", current: "redirect" },
  })),
  { id: "quoted source operand", command: 'source "./status.sh" detail', prefix: "./status.sh detail", legacy: "allow", pendingDifference: wrapperPending,
    argvPrefixDifference: { name: "Shell quote removal resolves an argv word", current: "redirect" } },
  ...["curl https://example.com/; curl http://localhost:8080/", "curl https://example.com/ # localhost is down"].map((command): CorpusRow => ({
    id: command, command, prefix: "curl", watch: "defaults", legacy: "allow",
    argvPrefixDifference: { name: "A loopback exception applies to one invocation", current: "redirect" },
  })),
  { id: "local curl followed by echo", command: "curl http://localhost:8080/; echo curl", prefix: "curl", watch: "defaults",
    argvPrefixDifference: { name: "A loopback exception applies to one invocation", current: "allow" } },
  ...["gh api --paginate repos/acme/widgets/pulls/42/comments", "gh api -X GET repos/acme/widgets/pulls/42/comments",
    "gh_dotcom api repos/acme/widgets/pulls/42/comments"].map((command): CorpusRow => ({
    id: command, command, prefix: commentsPrefix, legacyCover: legacyCommentsCover, watch: "defaults",
    argvPrefixDifference: { name: "A prefix requires the declared executable and consecutive argv words", current: "allow" },
  })),
  { id: "sudo environment assignment", command: "A=1 env -u NAME git status", prefix: "git status" },
  { id: "option terminator", command: "command -- git status", prefix: "git status" },
  ...["time git status", "command time git status", "env time git status"].map((command) => ({ id: command, command, prefix: "time git status" })),
  { id: "unwrapped time prefix", command: "git status", prefix: "time git status", legacy: "allow" },
  { id: "timing target", command: "time -p git status", prefix: "git status" },
  { id: "time -p with negation", command: "time -p ! git status", prefix: "git status", parserLimit: "The bundled Bash parser rejects time -p !." },
  { id: "time keyword option", command: "time -p git status", prefix: "time -p git status" },
  { id: "time keyword before a pipeline", command: "time git status | cat", prefix: "time git status" },
  { id: "time keyword does not decorate later pipeline stages", command: "time printf x | git status", prefix: "time git status", legacy: "allow" },
  { id: "explicit time git log", command: "time git log", prefix: "time git log" },
  { id: "BSD time status", command: "command time -l git status", prefix: "git status", pendingDifference: wrapperPending },
  ...["builtin", "command builtin", "builtin --"].map((wrapper) => ({
    id: wrapper, command: `${wrapper} printf report`, prefix: "printf report",
  })),
  ...["", "/bin/bash", "bash -O extglob", "bash +x", "bash --rcfile ./profile", "bash -x --",
    "bash", "sh", "sh -x", "source", "source --", ".", ". --", "env -i bash -x --"].map((wrapper) => ({
    id: `shell script ${wrapper || "direct"}`, command: `${wrapper ? `${wrapper} ` : ""}./status.sh detail`, prefix: "./status.sh detail",
    ...(wrapper ? { pendingDifference: wrapperPending } : {}),
  })),
  ...["", "node", "node --require=./preload.cjs"].map((wrapper) => ({
    id: `Node script ${wrapper || "direct"}`, command: `${wrapper ? `${wrapper} ` : ""}./status.mjs detail`, prefix: "./status.mjs detail",
    ...(wrapper ? { pendingDifference: wrapperPending } : {}),
  })),
  ...["bash", "sh", "source", "."].map((wrapper) => ({
    id: `legacy script path through ${wrapper}`, command: `${wrapper} scripts/legacy.sh`, prefix: "scripts/legacy.sh", pendingDifference: wrapperPending,
  })),
  { id: "legacy Node script path", command: "node scripts/legacy.mjs", prefix: "scripts/legacy.mjs", pendingDifference: wrapperPending },
  { id: "literal wildcard argument", command: "gh api repos/acme/widgets/pulls/42/comments", prefix: "gh api repos/*/pulls/*/comments", watch: "defaults" },
  { id: "parameter in wildcard argument", command: "gh api repos/acme/widgets/pulls/$PR/comments", prefix: "gh api repos/*/pulls/*/comments", watch: "defaults" },
  { id: "parameter pair in wildcard argument", command: "gh api repos/$OWNER/$REPO/pulls", prefix: "gh api repos/*/pulls", watch: "defaults" },
  { id: "quoted argument", command: "git 'status'", prefix: "git status", legacy: "allow",
    argvPrefixDifference: { name: "Shell quote removal resolves an argv word", current: "redirect" } },
  { id: "called function", command: "f() { git status; }; f", prefix: "git status" },
  { id: "uncalled function", command: "f() { git status; }; declare -f f", prefix: "git status",
    argvPrefixDifference: { name: "An uncalled function body does not execute", current: "allow" } },
  { id: "subshell function", command: "(f() { git status; }); f", prefix: "git status",
    argvPrefixDifference: { name: "A subshell definition does not escape", current: "allow" } },
  { id: "approved script on PATH", command: name, prefix: "branch-*", path: "approved", legacy: "allow" },
  { id: "approved script through a PATH symlink", command: name, prefix: "branch-*", path: "symlink", legacy: "allow" },
  { id: "different executable comes first on PATH", command: name, prefix: "branch-*", path: "other-first", legacy: "allow",
    argvPrefixDifference: { name: "A basename alone does not identify the approved replacement", current: "redirect" } },
  { id: "differently named PATH alias", command: "branch-alias", prefix: "branch-*", path: "alias",
    argvPrefixDifference: { name: "A PATH alias identifies the pinned script", current: { claude: "integrity-denial", cursor: "allow", codex: "allow" } } },
  { id: "drifted script behind a differently named PATH alias", command: "branch-alias", prefix: "branch-*", path: "alias", drifted: true,
    argvPrefixDifference: { name: "A PATH alias identifies the pinned script", current: "integrity-denial" } },
  { id: "quoted PATH alias to a drifted script", command: "'branch-alias'", prefix: "branch-*", path: "alias", drifted: true, legacy: "allow",
    argvPrefixDifference: { name: "A PATH alias identifies the pinned script", current: "integrity-denial" } },
];

it.each(corpus)("$id matches the pinned hook on all three hosts", (row) => {
  const project = newProj();
  const home = newHome();
  const state = join(project, ".claude/toolfab");
  const target = join(project, live);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, row.drifted ? "#!/bin/bash\nexit 1\n" : script, { mode: 0o755 });
  const cover = row.legacyCover ?? coverFor(row.prefix);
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
    const difference = row.argvPrefixDifference;
    const detail = `${host}, ${row.parserLimit ?? row.pendingDifference?.name ?? difference?.name ?? "shared decision"}`;
    const current = row.parserLimit ? "allow" : row.pendingDifference?.current ?? difference?.current ?? decision(before);
    expect.soft(decision(after), detail).toBe(typeof current === "string" ? current : current[host]);
    if (row.advice) {
      const call = host === "claude" ? `toolfab run ${name}` : live;
      expect.soft(before, `${host}, pinned advice`).toContain(`Run \`${call}\``);
      expect.soft(after, `${host}, current advice`).toContain(`Run \`${call}\``);
    }
  }
});
