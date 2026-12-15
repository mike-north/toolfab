/**
 * `toolfab list` — deterministic registry inventory across both scopes,
 * with drift status, pending drafts (three-way state), shadowing, and parse
 * errors, per plugins/toolfab/commands/list.md and
 * docs/toolfab/cli-surface.md §Verbs.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { _collectList } from "../src/commands/list.js";
import { afterAll, describe, expect, it } from "vitest";

const objectContaining = (value: Record<string, unknown>): unknown => expect.objectContaining(value) as unknown;
const arrayContaining = (value: unknown[]): unknown => expect.arrayContaining(value) as unknown;
import {
  CLI,
  cleanupTmpDirs,
  newHome,
  newProj,
  revisionTool,
  newDraftTool,
  runCli,
  writeLive,
  writeProjectRegistry,
  writeStaged,
  writeUserRegistry,
} from "./helpers.js";

afterAll(cleanupTmpDirs);

describe("toolfab list", () => {
  it("reports absent registries per scope, exit 0", () => {
    const r = runCli(["list"], { proj: newProj(), home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("## Project tools");
    expect(r.stdout).toContain("## User tools");
    expect(r.stdout).toContain("no project tools registered");
    expect(r.stdout).toContain("no user tools registered");
  });

  it("notices unregistered files in live and staging directories without making them runnable", () => {
    const proj = newProj();
    const home = newHome();
    const live = join(proj, "scripts", "use-only-toolfab-to-run");
    mkdirSync(join(live, "nested"), { recursive: true });
    writeFileSync(join(live, "nested", "stray"), "#!/bin/sh\nexit 0\n");
    writeLive(proj, "old-stray", "#!/bin/sh\nexit 0\n");
    writeStaged(proj, "staged-stray", "#!/bin/sh\nexit 0\n");
    writeFileSync(join(home, ".config", "toolfab", "use-only-toolfab-to-run", "user-stray"), "#!/bin/sh\nexit 0\n");
    writeFileSync(join(home, ".config", "toolfab", "staging", "user-draft"), "#!/bin/sh\nexit 0\n");
    const result = runCli(["list"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Not registered");
    expect(result.stdout).toContain("scripts/use-only-toolfab-to-run/nested/stray");
    expect(result.stdout).toContain("scripts/agent-tools/old-stray");
    expect(result.stdout).toContain(".claude/toolfab/staging/staged-stray");
    expect(result.stdout).toContain(join(home, ".config", "toolfab", "use-only-toolfab-to-run", "user-stray"));
    expect(result.stdout).toContain(join(home, ".config", "toolfab", "staging", "user-draft"));
    expect(runCli(["run", "old-stray"], { proj, home }).status).toBe(127);
  });

  it("omits the notice when all artifacts are registered", () => {
    const proj = newProj();
    const home = newHome();
    const sha = writeLive(proj, "registered", "#!/bin/sh\nexit 0\n");
    writeStaged(proj, "registered", "#!/bin/sh\nexit 0\n");
    writeProjectRegistry(proj, [revisionTool("registered", sha)]);
    const result = runCli(["list"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("Not registered");
  });

  it("flushes a large piped inventory before exiting", () => {
    const proj = newProj();
    for (let i = 0; i < 3000; i++) writeFileSync(join(proj, "scripts", "agent-tools", `file-${String(i).padStart(4, "0")}`), "x");
    const result = spawnSync("/bin/sh", ["-c", '"$1" "$2" list | (sleep 1; cat)', "sh", process.execPath, CLI], {
      env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: newHome(), XDG_CONFIG_HOME: "", APPDATA: "" }, encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("file-2999");
    expect(result.stdout).toContain("## Summary");
  });

  it("inspects project folders when the registries share a file", () => {
    const proj = newProj();
    const home = newHome();
    writeUserRegistry(home, []);
    symlinkSync(join(home, ".config", "toolfab", "registry.json"), join(proj, ".claude", "toolfab", "registry.json"));
    writeLive(proj, "project-stray", "x");
    const result = runCli(["list"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("scripts/agent-tools/project-stray");
  });

  it("inspects folders despite a malformed registry", () => {
    const proj = newProj();
    writeFileSync(join(proj, ".claude", "toolfab", "registry.json"), "{");
    writeLive(proj, "stray-after-error", "x");
    const result = runCli(["list"], { proj, home: newHome() });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("PARSE ERROR");
    expect(result.stdout).toContain("scripts/agent-tools/stray-after-error");
    expect(result.stdout).toContain("registration could not be determined");
  });

  it("follows directory links while detecting cycles", () => {
    const proj = newProj();
    const target = join(proj, "target");
    mkdirSync(target);
    writeFileSync(join(target, "linked-script"), "x");
    symlinkSync(target, join(proj, "scripts", "agent-tools", "linked"));
    symlinkSync(join(proj, "scripts", "agent-tools"), join(target, "cycle"));
    const result = runCli(["list"], { proj, home: newHome() });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("scripts/agent-tools/linked/linked-script");
    expect(result.stdout).toContain("not inspected");
  });

  it("lists unregistered files with ordinary names and no shebang in every tool folder", () => {
    const proj = newProj();
    const home = newHome();
    const dirs = [
      join(proj, "scripts", "agent-tools"),
      join(proj, "scripts", "use-only-toolfab-to-run"),
      join(proj, ".claude", "toolfab", "staging"),
      join(home, ".config", "toolfab", "use-only-toolfab-to-run"),
      join(home, ".config", "toolfab", "staging"),
    ];
    for (const dir of dirs) {
      mkdirSync(dir, { recursive: true });
      for (const name of ["README.md", ".gitignore", ".gitkeep"]) writeFileSync(join(dir, name), "printf hello\n");
    }
    const result = runCli(["list"], { proj, home });
    expect(result.status).toBe(0);
    for (const dir of dirs) for (const name of ["README.md", ".gitignore", ".gitkeep"]) {
      const path = join(dir, name);
      expect(result.stdout).toContain(path.startsWith(proj + "/") ? path.slice(proj.length + 1) : path);
    }
  });

  it("inspects housekeeping-named scripts, directories and links at tool-folder roots", () => {
    const proj = newProj();
    const home = newHome();
    const live = join(proj, "scripts", "agent-tools");
    const staged = join(proj, ".claude", "toolfab", "staging");
    const user = join(home, ".config", "toolfab", "use-only-toolfab-to-run");
    for (const name of ["README.md", ".gitignore", ".gitkeep"]) {
      writeFileSync(join(live, name), "#!/bin/sh\nexit 0\n");
      mkdirSync(join(staged, name));
      writeFileSync(join(staged, name, "script"), "#!/bin/sh\n");
      symlinkSync(join(proj, "ordinary"), join(user, name));
    }
    writeFileSync(join(proj, "ordinary"), "not a script");
    const result = runCli(["list"], { proj, home });
    expect(result.status).toBe(0);
    for (const name of ["README.md", ".gitignore", ".gitkeep"]) {
      expect(result.stdout).toContain(`scripts/agent-tools/${name}`);
      expect(result.stdout).toContain(`.claude/toolfab/staging/${name}/script`);
      expect(result.stdout).toContain(join(user, name));
    }
  });

  it("reports housekeeping-named special files it cannot inspect as regular files", () => {
    const proj = newProj();
    const path = join(proj, "scripts", "agent-tools", "README.md");
    symlinkSync("/dev/null", path);
    const result = runCli(["list"], { proj, home: newHome() });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("not inspected");
    expect(result.stdout).toContain("scripts/agent-tools/README.md");
  });

  it("visits a real directory only once despite repeated directory links", () => {
    const proj = newProj();
    const dir = join(proj, "scripts", "agent-tools");
    const target = join(proj, "shared");
    mkdirSync(target);
    writeFileSync(join(target, "unique-script"), "#!/bin/sh\n");
    for (let i = 0; i < 12; i++) symlinkSync(target, join(dir, `alias-${String(i)}`));
    const home = newHome();
    symlinkSync(target, join(home, ".config", "toolfab", "use-only-toolfab-to-run", "shared"));
    const result = runCli(["list"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout.match(/unique-script/g)).toHaveLength(1);
    expect(result.stdout).toContain("already inspected");
  });

  it("reports an incomplete inspection when the entry limit is reached", () => {
    const proj = newProj();
    const dir = join(proj, "scripts", "agent-tools");
    const home = newHome();
    const userDir = join(home, ".config", "toolfab", "use-only-toolfab-to-run");
    for (let i = 0; i < 6000; i++) writeFileSync(join(dir, `entry-${String(i)}`), "x");
    for (let i = 0; i < 4010; i++) writeFileSync(join(userDir, `entry-${String(i)}`), "x");
    const result = runCli(["list"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("not fully inspected");
    expect(result.stdout).toContain(userDir);
  });

  it("reports names used for housekeeping when nested inside tool folders", () => {
    const proj = newProj();
    const nested = join(proj, "scripts", "agent-tools", "nested");
    mkdirSync(nested);
    for (const name of ["README.md", "registry.json", ".gitignore", ".gitkeep"]) writeFileSync(join(nested, name), "x");
    const result = runCli(["list"], { proj, home: newHome() });
    for (const name of ["README.md", "registry.json", ".gitignore", ".gitkeep"]) expect(result.stdout).toContain(`nested/${name}`);
  });

  it.skipIf(process.getuid?.() === 0)("reports a directory it cannot read", () => {
    const proj = newProj();
    const dir = join(proj, "scripts", "agent-tools", "private");
    mkdirSync(dir);
    chmodSync(dir, 0o000);
    try {
      const result = runCli(["list"], { proj, home: newHome() });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain("not inspected");
      expect(result.stdout).toContain("scripts/agent-tools/private");
    } finally { chmodSync(dir, 0o700); }
  });

  it("escapes control characters and distinguishes literal escape sequences", () => {
    const proj = newProj();
    const dir = join(proj, "scripts", "agent-tools");
    writeFileSync(join(dir, "line\nbreak"), "x");
    writeFileSync(join(dir, "line\\nbreak"), "x");
    writeFileSync(join(dir, "color\u001b[31m"), "x");
    const result = runCli(["list"], { proj, home: newHome() });
    expect(result.stdout).toContain(String.raw`line\nbreak`);
    expect(result.stdout).toContain(String.raw`line\\nbreak`);
    expect(result.stdout).toContain(String.raw`color\u001b[31m`);
    expect(result.stdout).not.toContain("\u001b");
  });

  it("escapes controls in registry metadata as well as discovered paths", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{ name: "color\u001b[31m", path: "scripts/agent-tools/a\u001b[0m", status: "draft" }]);
    const result = runCli(["list"], { proj, home: newHome() });
    expect(result.stdout).not.toContain("\u001b");
    expect(result.stdout).toContain(String.raw`\u001b`);
  });

  it("renders an OK approved tool with its integrity status", () => {
    const proj = newProj();
    const home = newHome();
    const sha = writeLive(proj, "gh-x", "#!/bin/bash\necho x\n");
    writeProjectRegistry(proj, [
      { name: "gh-x", path: "scripts/agent-tools/gh-x", status: "approved", approvedSha256: sha },
    ]);
    const r = runCli(["list"], { proj, home });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("| gh-x |");
    expect(r.stdout).toContain("| OK |");
    expect(r.stdout).toContain("1 tool(s) — 1 OK, 0 drifted");
  });

  it("flags a drifted tool and exits 1", () => {
    const proj = newProj();
    const home = newHome();
    writeLive(proj, "gh-x", "#!/bin/bash\necho tampered\n");
    writeProjectRegistry(proj, [
      { name: "gh-x", path: "scripts/agent-tools/gh-x", status: "approved", approvedSha256: "0".repeat(64) },
    ]);
    const r = runCli(["list"], { proj, home });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("| DRIFTED |");
  });

  it("surfaces a parse error prominently instead of 'no tools registered'", () => {
    const proj = newProj();
    const home = newHome();
    writeFileSync(join(proj, ".claude", "toolfab", "registry.json"), "{ not json !!!");
    const r = runCli(["list"], { proj, home });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("PARSE ERROR");
    expect(r.stdout).toContain("fails open");
    expect(r.stdout).not.toContain("no project tools registered");
  });

  it("shows a pending draft in state 'pending' when live matches its pin", () => {
    const proj = newProj();
    const home = newHome();
    const sha = writeLive(proj, "gh-x", "#!/bin/bash\necho v1\n");
    writeStaged(proj, "gh-x", "#!/bin/bash\necho v2\n");
    writeProjectRegistry(proj, [revisionTool("gh-x", sha)]);
    const r = runCli(["list"], { proj, home });
    expect(r.stdout).toContain("Pending drafts");
    expect(r.stdout).toContain("| pending |");
  });

  it("shows 'live-drifted-too' prominently when live no longer matches its pin", () => {
    const proj = newProj();
    const home = newHome();
    writeLive(proj, "gh-x", "#!/bin/bash\necho tampered\n");
    writeStaged(proj, "gh-x", "#!/bin/bash\necho v2\n");
    writeProjectRegistry(proj, [revisionTool("gh-x", "0".repeat(64))]);
    const r = runCli(["list"], { proj, home });
    expect(r.stdout).toContain("| live-drifted-too |");
    expect(r.stdout).toContain("stale diff");
  });

  it("shows 'staged-missing' when the registry claims a draft that isn't on disk", () => {
    const proj = newProj();
    const home = newHome();
    const sha = writeLive(proj, "gh-x", "#!/bin/bash\necho v1\n");
    writeProjectRegistry(proj, [revisionTool("gh-x", sha)]); // no writeStaged
    const r = runCli(["list"], { proj, home });
    expect(r.stdout).toContain("| staged-missing |");
  });

  it("shows 'retired' distinctly from 'draft' for a revoked tool, and does not fail the run", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [
      {
        name: "gh-x",
        path: "scripts/agent-tools/gh-x",
        status: "retired",
        approvedSha256: "deadbeef",
        permissionRule: "Bash(scripts/agent-tools/gh-x:*)",
      },
    ]);
    const r = runCli(["list"], { proj, home });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("| retired |");
    expect(r.stdout).toContain("1 tool(s) — 0 OK, 0 drifted, 0 missing, 0 draft, 1 retired");
  });

  it("shows 'new' for a brand-new draft tool", () => {
    const proj = newProj();
    const home = newHome();
    writeStaged(proj, "gh-new", "#!/bin/bash\necho new\n");
    writeProjectRegistry(proj, [newDraftTool("gh-new")]);
    const r = runCli(["list"], { proj, home });
    expect(r.stdout).toContain("| new |");
  });

  it("neutralizes backticks in registry fields so inline-code cells can't be broken (mdEscape did not escape backticks)", () => {
    const proj = newProj();
    const home = newHome();
    const sha = writeLive(proj, "gh-x", "#!/bin/bash\necho x\n");
    writeProjectRegistry(proj, [
      {
        name: "gh-x",
        path: "scripts/agent-tools/gh-x",
        status: "approved",
        approvedSha256: sha,
        purpose: "sneaky ` | injected` purpose",
      },
    ]);
    const r = runCli(["list"], { proj, home });
    expect(r.stdout).not.toContain("sneaky `");
    expect(r.stdout).toContain("sneaky ' \\| injected'");
  });

  it("notes project-shadows-user on a name collision", () => {
    const proj = newProj();
    const home = newHome();
    const shaP = writeLive(proj, "gh-x", "#!/bin/bash\necho project\n");
    writeProjectRegistry(proj, [
      { name: "gh-x", path: "scripts/agent-tools/gh-x", status: "approved", approvedSha256: shaP },
    ]);
    writeUserRegistry(home, [{ name: "gh-x", path: "use-only-toolfab-to-run/gh-x", status: "draft" }]);
    const r = runCli(["list"], { proj, home });
    expect(r.stdout).toContain("shadowed by project tool");
    expect(r.stdout).toContain("the project entry governs");
  });
});

it('preserves inventory of inherited registry records with object-shaped covers', () => {
  const proj = newProj();
  const sha = writeLive(proj, 'object-cover', '#!/bin/bash\necho x\n');
  writeFileSync(join(proj, '.claude', 'toolfab', 'registry.json'), JSON.stringify({version: 1, tools: [{name: 'object-cover', path: 'scripts/agent-tools/object-cover', status: 'approved', approvedSha256: sha, covers: [{pattern: '^gh ', matcherVersion: '1.0.0'}]}]}));
  const result = runCli(['list'], {proj, home: newHome()});
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('| object-cover |');
  expect(result.stdout).toContain('| OK |');
});

it('emits a versioned JSON inventory with the same tool and inspection facts as the table', () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'sample', '#!/bin/bash\nexit 0\n');
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run sample --help', purpose: 'Example purpose', args: '--help' }]);
  writeLive(proj, 'stray', 'x');
  symlinkSync('/dev/null', join(proj, 'scripts', 'agent-tools', 'special'));
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  expect(json.status).toBe(table.status);
  const inventory: unknown = JSON.parse(json.stdout);
  expect(inventory).toEqual(objectContaining({ schemaVersion: 1, scopes: arrayContaining([objectContaining({ scope: 'project', registry: objectContaining({ status: 'present' }), tools: [objectContaining({ name: 'sample', scope: 'project', status: 'approved', integrity: 'OK', purpose: 'Example purpose', usage: '--help', run: expect.any(String) as unknown })], files: ['scripts/agent-tools/stray'], uninspected: [{ path: 'scripts/agent-tools/special', reason: 'unsupported file type' }] })]) }));
  for (const fact of ['sample', 'approved', 'OK', 'Example purpose', '--help', 'npx toolfab run sample', 'scripts/agent-tools/stray', 'scripts/agent-tools/special']) expect(table.stdout).toContain(fact);
});

it('reports malformed registries in JSON with the table exit status', () => {
  const proj = newProj();
  const home = newHome();
  writeFileSync(join(proj, '.claude', 'toolfab', 'registry.json'), '{');
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  expect(json.status).toBe(table.status);
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', registry: objectContaining({ status: 'error' }) })]) }));
});

it('preserves drift and uncertain registration in JSON', () => {
  const proj = newProj();
  const home = newHome();
  writeLive(proj, 'changed', 'changed');
  writeProjectRegistry(proj, [{ name: 'changed', path: 'scripts/agent-tools/changed', status: 'approved', approvedSha256: '0'.repeat(64) }]);
  const table = runCli(['list'], { proj, home });
  const result = runCli(['list', '--json'], { proj, home });
  expect(result.status).toBe(1);
  expect(result.status).toBe(table.status);
  expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ tools: [objectContaining({ name: 'changed', integrity: 'DRIFTED' })] })]) }));
  writeFileSync(join(proj, '.claude', 'toolfab', 'registry.json'), '{');
  const unknown = runCli(['list', '--json'], { proj, home });
  expect(JSON.parse(unknown.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', registrationKnown: false, files: ['scripts/agent-tools/changed'] })]) }));
});

it('reports a dangling registry link in both formats', () => {
  const proj = newProj();
  const home = newHome();
  symlinkSync(join(proj, 'missing-registry'), join(proj, '.claude', 'toolfab', 'registry.json'));
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  expect(table.status).toBe(1);
  expect(table.stdout).toContain('ENOENT');
  expect(json.status).toBe(table.status);
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', registry: objectContaining({ status: 'error' }), registrationKnown: false })]) }));
});

it('does not put usage text into the suggested command or suggest a shadowed user tool', () => {
  const proj = newProj();
  const home = newHome();
  writeProjectRegistry(proj, [{ name: 'same', path: 'scripts/agent-tools/same', status: 'draft', args: '$(unexpected)' }]);
  writeUserRegistry(home, [{ name: 'same', path: 'use-only-toolfab-to-run/same', status: 'draft' }]);
  const result = runCli(['list', '--json'], { proj, home });
  expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([
    objectContaining({ scope: 'project', tools: [objectContaining({ usage: '$(unexpected)', run: null })] }),
    objectContaining({ scope: 'user', tools: [objectContaining({ name: 'same', shadowed: true, run: null })] }),
  ]) }));
});


it('emits every documented JSON field with its documented shape', () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'sample', '#!/bin/bash\nexit 0\n');
  writeStaged(proj, 'sample', '#!/bin/sh\nexit 1\n');
  writeLive(proj, 'stray', 'x');
  symlinkSync('/dev/null', join(proj, 'scripts', 'agent-tools', 'special'));
  writeProjectRegistry(proj, [{ name: 'sample', path: 'scripts/agent-tools/sample', status: 'approved', approvedSha256: sha, interpreter: 'bash', example: 'npx toolfab run sample --help', purpose: 'Purpose', args: '--help', staged: { path: '.claude/toolfab/staging/sample', note: 'Revision', since: '2024-01-01' } }]);
  const result = runCli(['list', '--json'], { proj, home });
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout) as unknown).toEqual({
    schemaVersion: 1,
    scopes: [
      { scope: 'project', malformed: false, registry: { path: join(proj, '.claude', 'toolfab', 'registry.json'), status: 'present' }, tools: [{ name: 'sample', scope: 'project', path: 'scripts/agent-tools/sample', status: 'approved', integrity: 'OK', purpose: 'Purpose', usage: '--help', toolScope: 'repo (read-only)', run: 'npx toolfab run sample', shadowed: false, duplicate: false, malformed: false, identityUncertain: false, malformedMatch: false }], drafts: [{ name: 'sample', note: 'Revision', since: '2024-01-01', state: 'pending' }], files: ['scripts/agent-tools/stray'], uninspected: [{ path: 'scripts/agent-tools/special', reason: 'unsupported file type' }], registrationKnown: true },
      { scope: 'user', malformed: false, registry: { path: join(home, '.config', 'toolfab', 'registry.json'), status: 'absent' }, tools: [], drafts: [], files: [], uninspected: [], registrationKnown: true },
    ],
  });
});

it('marks duplicate names in both formats and withholds ambiguous run lines', () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'same', '#!/bin/sh\nexit 0\n');
  writeProjectRegistry(proj, [
    { name: 'same', path: 'scripts/agent-tools/same', status: 'approved', approvedSha256: sha, purpose: 'first' },
    { name: 'same', path: 'scripts/agent-tools/other', status: 'draft', purpose: 'second' },
  ]);
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  const run = runCli(['run', 'same'], { proj, home });
  expect(run.status).toBe(126);
  expect(table.stdout.match(/same \(duplicate name\)/g)).toHaveLength(2);
  expect(table.stdout).not.toContain('npx toolfab run same');
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', tools: [objectContaining({ name: 'same', purpose: 'first', duplicate: true, run: null }), objectContaining({ name: 'same', purpose: 'second', duplicate: true, run: null })] })]) }));
});

it('retains a non-string user path in table and JSON', () => {
  const proj = newProj();
  const home = newHome();
  writeFileSync(join(home, '.config', 'toolfab', 'registry.json'), JSON.stringify({ tools: [{ name: 'broken', path: 42, status: 'draft' }] }));
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  expect(table.stdout).toContain('| broken (malformed) | `42` |');
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'user', malformed: true, tools: [objectContaining({ name: 'broken', path: '42', malformed: true, run: null })] })]) }));
});

it.each([false, true])('reports non-regular registry without blocking (json=%s)', (json) => {
  const proj = newProj();
  const home = newHome();
  const path = join(proj, '.claude', 'toolfab', 'registry.json');
  expect(spawnSync('/usr/bin/mkfifo', [path]).status).toBe(0);
  writeLive(proj, 'orphan', 'x');
  const result = spawnSync(process.execPath, [CLI, 'list', ...(json ? ['--json'] : [])], { env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: home, XDG_CONFIG_HOME: '', APPDATA: '' }, encoding: 'utf8', timeout: 2000 });
  expect(result.error).toBeUndefined();
  expect(result.stdout).toContain('registry.json');
  expect(result.stdout).toContain('regular file');
  expect(result.stdout).toContain('orphan');
});

it.each([false, true])('reports non-regular approved files without blocking (json=%s)', (json) => {
  const proj = newProj();
  const home = newHome();
  const path = join(proj, 'scripts', 'agent-tools', 'pipe');
  expect(spawnSync('/usr/bin/mkfifo', [path]).status).toBe(0);
  writeProjectRegistry(proj, [{ name: 'pipe', path: 'scripts/agent-tools/pipe', status: 'approved', approvedSha256: '0'.repeat(64) }]);
  const result = spawnSync(process.execPath, [CLI, 'list', ...(json ? ['--json'] : [])], { env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: home, XDG_CONFIG_HOME: '', APPDATA: '' }, encoding: 'utf8', timeout: 2000 });
  expect(result.error).toBeUndefined();
  expect(result.stdout).toContain('scripts/agent-tools/pipe');
  expect(result.stdout).toContain('unsupported file type');
});

it.each([false, true])('keeps invalid UTF-8 filenames distinct (json=%s)', (json) => {
  const proj = newProj();
  const dir = join(proj, 'scripts', 'agent-tools');
  writeFileSync(Buffer.concat([Buffer.from(dir + '/collision-'), Buffer.from([0xff])]), 'x');
  writeFileSync(join(dir, 'collision-\ufffd'), 'x');
  writeFileSync(join(dir, 'collision-\ufeff'), 'x');
  writeFileSync(join(dir, 'collision-'), 'x');
  writeFileSync(join(dir, String.raw`collision-\xff`), 'x');
  const result = runCli(['list', ...(json ? ['--json'] : [])], { proj, home: newHome() });
  if (json) {
    const data: unknown = JSON.parse(result.stdout);
    const raw = Buffer.concat([Buffer.from('scripts/agent-tools/collision-'), Buffer.from([0xff])]).toString('base64');
    expect(data).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: "project", files: arrayContaining([String.raw`scripts/agent-tools/collision-\xff`, 'scripts/agent-tools/collision-\ufffd', 'scripts/agent-tools/collision-\ufeff', 'scripts/agent-tools/collision-']), fileEncodings: [objectContaining({ pathBytesBase64: raw })] })]) }));
  } else {
    expect(result.stdout).toContain(String.raw`collision-\\xff`);
    expect(result.stdout).toContain('collision-\ufffd` (non-UTF-8 path; see --json)');
    expect(result.stdout).toContain('collision-\ufeff');
  }
});

it.skipIf(process.getuid?.() === 0).each([false, true])('inventories readable files when settings directory is inaccessible (json=%s)', (json) => {
  const proj = newProj();
  const home = newHome();
  const dir = join(proj, 'scripts', 'use-only-toolfab-to-run');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'orphan'), 'x');
  chmodSync(join(proj, '.claude'), 0);
  try {
    const result = runCli(['list', ...(json ? ['--json'] : [])], { proj, home });
    expect(result.stdout).toContain('orphan');
    expect(result.stdout).toContain('.claude');
    expect(result.stdout).toContain('EACCES');
  } finally { chmodSync(join(proj, '.claude'), 0o700); }
});

it.each([false, true])('reports a non-regular registered file outside inventory directories (json=%s)', (json) => {
  const proj = newProj();
  const home = newHome();
  expect(spawnSync('/usr/bin/mkfifo', [join(proj, 'pipe')]).status).toBe(0);
  writeProjectRegistry(proj, [{ name: 'pipe', path: 'pipe', status: 'approved', approvedSha256: '0'.repeat(64) }]);
  const result = runCli(['list', ...(json ? ['--json'] : [])], { proj, home });
  expect(result.stdout).toContain('pipe');
  expect(result.stdout).toContain('unsupported file type');
});

it('does not list registered files as orphans with a relative inventory root', () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'relative', '#!/bin/sh\nexit 0\n');
  writeStaged(proj, 'relative', '#!/bin/sh\nexit 1\n');
  writeProjectRegistry(proj, [revisionTool('relative', sha)]);
  const previousHome = process.env["HOME"];
  process.env["HOME"] = home;
  try {
    const project = _collectList(relative(process.cwd(), proj), false).reports.find((report) => report.label === 'Project');
    expect(project?.inventory.files).toEqual([]);
    expect(project?.tools).toEqual([objectContaining({ name: 'relative', integrity: 'OK' })]);
  } finally {
    if (previousHome === undefined) delete process.env["HOME"];
    else process.env["HOME"] = previousHome;
  }
});

it.skipIf(process.getuid?.() === 0).each([false, true])('reports an unreadable registry without calling it malformed (json=%s)', (json) => {
  const proj = newProj();
  const home = newHome();
  const registry = join(proj, '.claude', 'toolfab', 'registry.json');
  writeProjectRegistry(proj, []);
  writeLive(proj, 'visible', 'x');
  chmodSync(registry, 0);
  try {
    const result = runCli(['list', ...(json ? ['--json'] : [])], { proj, home });
    expect(result.stdout).toContain('visible');
    expect(result.stdout).toContain('registry.json');
    expect(result.stdout).toContain('EACCES');
    expect(result.stdout).not.toContain('malformed JSON');
    if (json) expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', uninspected: arrayContaining([objectContaining({ path: registry, reason: 'EACCES' })]) })]) }));
  } finally { chmodSync(registry, 0o600); }
});

it.skipIf(process.getuid?.() === 0).each([false, true])('reports an unreadable approved file without calling it missing (json=%s)', (json) => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'unreadable', '#!/bin/sh\nexit 0\n');
  writeProjectRegistry(proj, [{ name: 'unreadable', path: 'scripts/agent-tools/unreadable', status: 'approved', approvedSha256: sha }]);
  const path = join(proj, 'scripts', 'agent-tools', 'unreadable');
  chmodSync(path, 0);
  try {
    const result = runCli(['list', ...(json ? ['--json'] : [])], { proj, home });
    expect(result.stdout).toContain('EACCES');
    expect(result.stdout).not.toContain('MISSING');
    if (json) expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', tools: [objectContaining({ integrity: 'UNINSPECTED' })], uninspected: arrayContaining([objectContaining({ path: 'scripts/agent-tools/unreadable', reason: 'EACCES' })]) })]) }));
  } finally { chmodSync(path, 0o600); }
});

it.skipIf(process.getuid?.() === 0)('reports an approved file behind an inaccessible parent directory', () => {
  const proj = newProj();
  const home = newHome();
  const dir = join(proj, 'restricted');
  mkdirSync(dir);
  writeFileSync(join(dir, 'tool'), 'x');
  writeProjectRegistry(proj, [{ name: 'tool', path: 'restricted/tool', status: 'approved', approvedSha256: '0'.repeat(64) }]);
  chmodSync(dir, 0);
  try {
    const result = runCli(['list', '--json'], { proj, home });
    expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', tools: [objectContaining({ integrity: 'UNINSPECTED' })], uninspected: arrayContaining([objectContaining({ path: 'restricted/tool', reason: 'EACCES' })]) })]) }));
  } finally { chmodSync(dir, 0o700); }
});


it.each(["list", "run", "verify"])('accepts a registry larger than 16 MiB for %s', (command) => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'large-registry', '#!/bin/bash\necho success\n');
  const tool = { name: 'large-registry', path: 'scripts/agent-tools/large-registry', status: 'approved', approvedSha256: sha, interpreter: 'bash' };
  writeFileSync(join(proj, '.claude', 'toolfab', 'registry.json'), JSON.stringify({ tools: [tool], padding: 'x'.repeat(16 * 1024 * 1024 + 1) }));
  const args = command === 'run' ? ['run', 'large-registry'] : [command];
  const result = runCli(args, { proj, home });
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(command === 'run' ? 'success' : 'OK');
});

it.each(["list", "run", "verify"])('accepts an approved tool larger than 16 MiB for %s', (command) => {
  const proj = newProj();
  const home = newHome();
  const content = '#!/bin/bash\n#' + 'x'.repeat(16 * 1024 * 1024 + 1) + '\necho success\n';
  const sha = writeLive(proj, 'large-tool', content);
  writeProjectRegistry(proj, [{ name: 'large-tool', path: 'scripts/agent-tools/large-tool', status: 'approved', approvedSha256: sha, interpreter: 'bash' }]);
  const args = command === 'run' ? ['run', 'large-tool'] : [command];
  const result = runCli(args, { proj, home });
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(command === 'run' ? 'success' : 'OK');
});

it('distinguishes registered files from an orphan when a registry contains backslash paths', () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'registered-path', '#!/bin/sh\nexit 0\n');
  writeStaged(proj, 'registered-path', '#!/bin/sh\nexit 1\n');
  writeLive(proj, 'orphan-path', 'x');
  writeProjectRegistry(proj, [
    revisionTool('registered-path', sha),
    { name: 'invalid-path', path: String.raw`scripts\agent-tools\orphan-path`, status: 'draft' },
  ]);
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  const notice = table.stdout.split('### Not registered (project scope)')[1]?.split('## User tools')[0] ?? '';
  expect(notice).toContain('orphan-path');
  expect(notice).not.toContain('registered-path');
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', files: [join('scripts', 'agent-tools', 'orphan-path')] })]) }));
});

it('preserves valid UTF-8 backslashes in table and JSON filenames', () => {
  const proj = newProj();
  const home = newHome();
  const dir = join(proj, 'scripts', 'agent-tools');
  const names = [String.raw`part\name`, String.raw`part\\name`];
  for (const name of names) writeFileSync(join(dir, name), 'x');
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  for (const name of names) expect(table.stdout).toContain(`- \`${JSON.stringify(`scripts/agent-tools/${name}`).slice(1, -1)}\``);
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', files: names.map((name) => `scripts/agent-tools/${name}`).sort() })]) }));
});

it('marks non-UTF-8 paths separately from literal backslash filenames', () => {
  const proj = newProj();
  const home = newHome();
  const dir = join(proj, 'scripts', 'agent-tools');
  writeFileSync(Buffer.concat([Buffer.from(dir + '/part-'), Buffer.from([0xff])]), 'x');
  writeFileSync(join(dir, String.raw`part-\xff`), 'x');
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  expect(table.stdout).toContain('part-\ufffd` (non-UTF-8 path; see --json)');
  expect(table.stdout).toContain(String.raw`part-\\xff` + '`\n');
  const raw = Buffer.concat([Buffer.from('scripts/agent-tools/part-'), Buffer.from([0xff])]).toString('base64');
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', files: [String.raw`scripts/agent-tools/part-\xff`, 'scripts/agent-tools/part-\ufffd'], fileEncodings: [{ index: 1, pathBytesBase64: raw }] })]) }));
});

it('records bytes for uninspected paths containing invalid UTF-8', () => {
  const proj = newProj();
  const home = newHome();
  const dir = join(proj, 'scripts', 'agent-tools');
  const path = Buffer.concat([Buffer.from(dir + '/pipe-'), Buffer.from([0xff])]);
  symlinkSync('/dev/null', path);
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  const raw = Buffer.concat([Buffer.from('scripts/agent-tools/pipe-'), Buffer.from([0xff])]).toString('base64');
  expect(table.stdout).toContain('pipe-\ufffd` (non-UTF-8 path; see --json) (unsupported file type)');
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', uninspected: arrayContaining([objectContaining({ path: 'scripts/agent-tools/pipe-\ufffd', reason: 'unsupported file type', pathBytesBase64: raw })]) })]) }));
});

it('records exact nested non-UTF-8 path bytes without escaping display text', () => {
  const proj = newProj();
  const home = newHome();
  const dir = Buffer.concat([Buffer.from(join(proj, 'scripts', 'agent-tools') + '/nested-'), Buffer.from([0xff])]);
  mkdirSync(dir);
  const raw = Buffer.concat([dir, Buffer.from('/item-'), Buffer.from([0xfe])]);
  const literal = Buffer.concat([dir, Buffer.from(String.raw`/item-\xfe`)]);
  writeFileSync(raw, 'x');
  writeFileSync(literal, 'x');
  const rawRelative = Buffer.concat([Buffer.from('scripts/agent-tools/nested-'), Buffer.from([0xff]), Buffer.from('/item-'), Buffer.from([0xfe])]);
  const literalRelative = Buffer.concat([Buffer.from('scripts/agent-tools/nested-'), Buffer.from([0xff]), Buffer.from(String.raw`/item-\xfe`)]);
  const table = runCli(['list'], { proj, home });
  const json = runCli(['list', '--json'], { proj, home });
  expect(table.stdout).toContain('nested-�/item-�` (non-UTF-8 path; see --json)');
  expect(table.stdout).toContain(String.raw`nested-�/item-\\xfe` + '` (non-UTF-8 path; see --json)');
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', files: [String.raw`scripts/agent-tools/nested-�/item-\xfe`, 'scripts/agent-tools/nested-�/item-�'], fileEncodings: [{ index: 0, pathBytesBase64: literalRelative.toString('base64') }, { index: 1, pathBytesBase64: rawRelative.toString('base64') }] })]) }));
});

it('uses main Markdown escaping for newline and literal backslash filenames', () => {
  const proj = newProj();
  const home = newHome();
  const dir = join(proj, 'scripts', 'agent-tools');
  for (const name of ['line\nbreak', String.raw`line\nbreak`, String.raw`part\name`, String.raw`part\\name`]) writeFileSync(join(dir, name), 'x');
  const result = runCli(['list'], { proj, home });
  for (const name of ['line\nbreak', String.raw`line\nbreak`, String.raw`part\name`, String.raw`part\\name`]) {
    const displayed = JSON.stringify(`scripts/agent-tools/${name}`).slice(1, -1);
    expect(result.stdout).toContain(`- \`${displayed}\``);
  }
});

it('retains distinct byte identities when two non-UTF-8 filenames have the same display', () => {
  const proj = newProj();
  const home = newHome();
  const dir = join(proj, 'scripts', 'agent-tools');
  const first = Buffer.concat([Buffer.from('scripts/agent-tools/item-'), Buffer.from([0xfe])]);
  const second = Buffer.concat([Buffer.from('scripts/agent-tools/item-'), Buffer.from([0xff])]);
  for (const byte of [0xfe, 0xff]) writeFileSync(Buffer.concat([Buffer.from(dir + '/item-'), Buffer.from([byte])]), 'x');
  const json = runCli(['list', '--json'], { proj, home });
  expect(JSON.parse(json.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', files: ['scripts/agent-tools/item-�', 'scripts/agent-tools/item-�'], fileEncodings: arrayContaining([objectContaining({ pathBytesBase64: first.toString('base64') }), objectContaining({ pathBytesBase64: second.toString('base64') })]) })]) }));
});

it('renders every row in a registry with 130,000 retired tools', () => {
  const proj = newProj();
  const home = newHome();
  const tools = Array.from({ length: 130_000 }, (_, index) => ({ name: `tool-${String(index)}`, path: `scripts/agent-tools/tool-${String(index)}`, status: 'retired' }));
  writeFileSync(join(proj, '.claude', 'toolfab', 'registry.json'), JSON.stringify({ tools }));
  const result = spawnSync(process.execPath, [CLI, 'list'], {
    env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: home, XDG_CONFIG_HOME: '', APPDATA: '' },
    encoding: 'utf8', timeout: 25_000, maxBuffer: 64 * 1024 * 1024,
  });
  expect(result.error).toBeUndefined();
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('| tool-0 |');
  expect(result.stdout).toContain('| tool-129999 |');
  expect(result.stdout.split('\n').filter((line) => line.startsWith('| tool-'))).toHaveLength(130_000);
  expect(result.stdout).toContain('130000 tool(s)');
  expect(result.stdout).toContain('## Summary');
}, 30_000);


it('keeps an accessible project tool selectable when the user registry is a FIFO', () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'safe-project', '#!/bin/bash\necho selected\n');
  writeProjectRegistry(proj, [{ name: 'safe-project', path: 'scripts/agent-tools/safe-project', status: 'approved', approvedSha256: sha, interpreter: 'bash' }]);
  const path = join(home, '.config', 'toolfab', 'registry.json');
  expect(spawnSync('/usr/bin/mkfifo', [path]).status).toBe(0);
  const result = spawnSync(process.execPath, [CLI, 'list', '--json'], { env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: home, XDG_CONFIG_HOME: '', APPDATA: '' }, encoding: 'utf8', timeout: 2000 });
  expect(result.error).toBeUndefined();
  expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([
    objectContaining({ scope: 'project', tools: [objectContaining({ name: 'safe-project', run: 'npx toolfab run safe-project' })] }),
    objectContaining({ scope: 'user', uninspected: arrayContaining([objectContaining({ path, reason: 'not a regular file' })]) }),
  ]) }));
  for (const args of [['show', 'safe-project', '--json'], ['run', 'safe-project']]) {
    const selected = spawnSync(process.execPath, [CLI, ...args], { env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: home, XDG_CONFIG_HOME: '', APPDATA: '' }, encoding: 'utf8', timeout: 2000 });
    expect(selected.error).toBeUndefined();
    expect(selected.status).toBe(0);
    expect(selected.stdout).toContain(args[0] === 'run' ? 'selected' : 'safe-project');
  }
});

it('inventories accessible user tools when the project registry is a FIFO', () => {
  const proj = newProj();
  const home = newHome();
  const path = join(proj, '.claude', 'toolfab', 'registry.json');
  expect(spawnSync('/usr/bin/mkfifo', [path]).status).toBe(0);
  writeUserRegistry(home, [{ name: 'personal', path: 'use-only-toolfab-to-run/personal', status: 'draft' }]);
  const result = spawnSync(process.execPath, [CLI, 'list', '--json'], { env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: home, XDG_CONFIG_HOME: '', APPDATA: '' }, encoding: 'utf8', timeout: 2000 });
  expect(result.error).toBeUndefined();
  expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([
    objectContaining({ scope: 'project', uninspected: arrayContaining([objectContaining({ path, reason: 'not a regular file' })]) }),
    objectContaining({ scope: 'user', tools: [objectContaining({ name: 'personal', run: null })] }),
  ]) }));
});

it.skipIf(process.getuid?.() === 0)('reports an inaccessible registry without claiming registration is known', () => {
  const proj = newProj();
  const home = newHome();
  const sha = writeLive(proj, 'hidden-registration', '#!/bin/sh\nexit 0\n');
  writeProjectRegistry(proj, [{ name: 'hidden-registration', path: 'scripts/agent-tools/hidden-registration', status: 'approved', approvedSha256: sha }]);
  chmodSync(join(proj, '.claude'), 0);
  try {
    const result = runCli(['list', '--json'], { proj, home });
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', registry: objectContaining({ status: 'error' }), registrationKnown: false, files: ['scripts/agent-tools/hidden-registration'], uninspected: arrayContaining([objectContaining({ path: join(proj, '.claude', 'toolfab', 'registry.json'), reason: 'EACCES' })]) })]) }));
  } finally { chmodSync(join(proj, '.claude'), 0o700); }
});

it.each([['dangling', 'missing', 'ENOENT'], ['loop', 'registry.json', 'ELOOP']])('reports a %s registry link and its reason', (_kind, target, reason) => {
  const proj = newProj();
  const home = newHome();
  const path = join(proj, '.claude', 'toolfab', 'registry.json');
  symlinkSync(target, path);
  for (const args of [['list'], ['list', '--json']]) {
    const result = runCli(args, { proj, home });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(reason);
    if (args.length === 2) expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope: 'project', registrationKnown: false, registry: objectContaining({ status: 'error' }), uninspected: arrayContaining([objectContaining({ path, reason })]) })]) }));
  }
});

it.each(['project', 'user'])('uses the inspected %s registry if it is replaced by a FIFO before selection', (scope) => {
  const proj = newProj();
  const home = newHome();
  const registry = scope === 'project' ? join(proj, '.claude', 'toolfab', 'registry.json') : join(home, '.config', 'toolfab', 'registry.json');
  const fifo = scope === 'project' ? join(proj, '.claude', 'toolfab', 'replacement') : join(home, '.config', 'toolfab', 'replacement');
  const content = '#!/bin/bash\nexit 0\n';
  const sha = writeLive(proj, 'snapshot', content);
  if (scope === 'project') writeProjectRegistry(proj, [{ name: 'snapshot', path: 'scripts/agent-tools/snapshot', status: 'approved', approvedSha256: sha }]);
  else {
    writeFileSync(join(home, '.config', 'toolfab', 'use-only-toolfab-to-run', 'snapshot'), content);
    writeUserRegistry(home, [{ name: 'snapshot', path: 'use-only-toolfab-to-run/snapshot', status: 'approved', approvedSha256: sha }]);
  }
  expect(spawnSync('/usr/bin/mkfifo', [fifo]).status).toBe(0);
  const preload = join(proj, 'replace-registry.cjs');
  writeFileSync(preload, String.raw`
const fs = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');
const original = fs.readFileSync;
let replaced = false;
fs.readFileSync = function(path, ...args) {
  const bytes = original.call(this, path, ...args);
  if (!replaced && typeof path === 'number') {
    try {
      const opened = fs.fstatSync(path);
      const current = fs.statSync(process.env.SNAPSHOT_REGISTRY);
      if (opened.dev === current.dev && opened.ino === current.ino) {
        replaced = true;
        fs.renameSync(process.env.SNAPSHOT_FIFO, process.env.SNAPSHOT_REGISTRY);
      }
    } catch {}
  }
  return bytes;
};
syncBuiltinESMExports();
`);
  const result = spawnSync(process.execPath, ['--require', preload, CLI, 'list', '--json'], {
    env: { ...process.env, CLAUDE_PROJECT_DIR: proj, HOME: home, XDG_CONFIG_HOME: '', APPDATA: '', SNAPSHOT_REGISTRY: registry, SNAPSHOT_FIFO: fifo },
    encoding: 'utf8', timeout: 2500,
  });
  expect(result.error).toBeUndefined();
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout) as unknown).toEqual(objectContaining({ scopes: arrayContaining([objectContaining({ scope, registry: objectContaining({ status: 'present' }), tools: [objectContaining({ name: 'snapshot', status: 'approved', run: 'npx toolfab run snapshot' })] })]) }));
});
