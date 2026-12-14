/**
 * `toolfab list` — deterministic registry inventory across both scopes,
 * with drift status, pending drafts (three-way state), shadowing, and parse
 * errors, per plugins/toolfab/commands/list.md and
 * docs/toolfab/cli-surface.md §Verbs.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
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

  it("omits the notice for registered artifacts and directory housekeeping files", () => {
    const proj = newProj();
    const home = newHome();
    const sha = writeLive(proj, "registered", "#!/bin/sh\nexit 0\n");
    writeStaged(proj, "registered", "#!/bin/sh\nexit 0\n");
    writeProjectRegistry(proj, [revisionTool("registered", sha)]);
    writeFileSync(join(proj, "scripts", "agent-tools", ".gitkeep"), "");
    writeFileSync(join(proj, ".claude", "toolfab", "staging", ".gitignore"), "*");
    const result = runCli(["list"], { proj, home });
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("Not registered");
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
