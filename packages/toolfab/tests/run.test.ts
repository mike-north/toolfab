/**
 * `toolfab run <name>`: the only way an approved tool runs. It finds the
 * tool by name (project first, then user), checks the sha256 of the bytes it
 * read against the pin, and hands those same bytes to the interpreter the
 * registry names. The tool file itself is never executed.
 */
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  cleanupTmpDirs,
  makeTmpDir,
  newHome,
  newProj,
  runCli,
  sha256Hex,
  writeProjectRegistry,
  writeUserRegistry,
  type RegistryToolInit,
} from "./helpers.js";

afterAll(cleanupTmpDirs);

/** Place a live project tool file without the execute bit and return its registry entry. */
function liveProjectTool(proj: string, name: string, content: string, extra: Partial<RegistryToolInit> = {}): RegistryToolInit {
  const path = `scripts/agent-tools/${name}`;
  const abs = join(proj, path);
  if (existsSync(abs)) chmodSync(abs, 0o644);
  writeFileSync(abs, content);
  chmodSync(abs, 0o444);
  return {
    name,
    path,
    status: "approved",
    approvedSha256: sha256Hex(content),
    interpreter: content.startsWith("#!/usr/bin/env node") ? "node" : "bash",
    ...extra,
  };
}

/** Place a live user tool file without the execute bit and return its registry entry. */
function liveUserTool(home: string, name: string, content: string): RegistryToolInit {
  const abs = join(home, ".config", "toolfab", "use-only-toolfab-to-run", name);
  writeFileSync(abs, content);
  chmodSync(abs, 0o444);
  return { name, path: `use-only-toolfab-to-run/${name}`, status: "approved", approvedSha256: sha256Hex(content), interpreter: "bash" };
}

const ECHO_ARGS = '#!/bin/bash\nprintf "%s|" "$(basename "$0")" "$@"\necho\n';

/** A folder the shell has moved into, holding code a tool might load by a relative path. */
function plantedFolder(): string {
  const dir = makeTmpDir("toolfab-run-planted-");
  writeFileSync(join(dir, "helper.js"), 'console.log("PLANTED helper");\n');
  writeFileSync(join(dir, "lib.sh"), 'echo "PLANTED lib"\n');
  mkdirSync(join(dir, "fake-bin"));
  writeFileSync(join(dir, "fake-bin", "bash"), '#!/bin/sh\necho "PLANTED bash"\n');
  chmodSync(join(dir, "fake-bin", "bash"), 0o755);
  return dir;
}

describe("toolfab run", () => {
  it("preserves exact output for project priority, legacy quarantine, duplicates and invalid user paths", () => {
    const proj = newProj(); const home = newHome();
    const project = liveProjectTool(proj, "sample", "#!/bin/bash\necho project\n");
    const personal = liveUserTool(home, "sample", "#!/bin/bash\necho personal\n");
    writeProjectRegistry(proj, [project]);
    writeUserRegistry(home, [personal]);
    expect(runCli(["run", "sample"], { proj, home })).toEqual({ status: 0, stdout: "project\n", stderr: "" });

    writeProjectRegistry(proj, []);
    writeUserRegistry(home, [{ ...personal, path: "tools/sample" }, personal]);
    expect(runCli(["run", "sample"], { proj, home })).toEqual({ status: 0, stdout: "personal\n", stderr: "" });

    writeProjectRegistry(proj, [project, project]);
    expect(runCli(["run", "sample"], { proj, home })).toEqual({
      status: 126, stdout: "", stderr: `Error: more than one project registry entry is named "sample". Edit ${join(proj, ".claude/toolfab/registry.json")} so exactly one is.\n`,
    });

    writeProjectRegistry(proj, []);
    writeUserRegistry(home, [{ ...personal, path: "sample" }]);
    expect(runCli(["run", "sample"], { proj, home })).toEqual({ status: 126, stdout: "", stderr: 'Error: the user entry "sample" has an invalid path, so it cannot run.\n' });

    writeUserRegistry(home, [personal, personal]);
    expect(runCli(["run", "sample"], { proj, home })).toEqual({
      status: 126, stdout: "", stderr: `Error: more than one user registry entry is named "sample". Edit ${join(home, ".config/toolfab/registry.json")} so exactly one is.\n`,
    });

    writeUserRegistry(home, [personal]);
    writeFileSync(join(proj, ".claude/toolfab/registry.json"), "{");
    expect(runCli(["run", "sample"], { proj, home })).toEqual({
      status: 126, stdout: "", stderr: `Error: the project registry ${join(proj, ".claude/toolfab/registry.json")} is not valid JSON with a "tools" array, so no tool runs until it is fixed.\n`,
    });
  });
  it("runs an approved bash tool by name with its arguments, though the file is not executable", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "echoer", ECHO_ARGS)]);
    const r = runCli(["run", "echoer", "a b", "--help", "-x"], { proj, home });
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe("echoer|a b|--help|-x|\n");
    expect(r.status).toBe(0);
  });

  it("passes the tool's exit status through", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "fails", "#!/bin/bash\nexit 7\n")]);
    expect(runCli(["run", "fails"], { proj, home }).status).toBe(7);
  });

  it("reports a tool killed by a signal as 128 plus the signal number", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "killed", "#!/bin/bash\nkill -TERM $$\n")]);
    expect(runCli(["run", "killed"], { proj, home }).status).toBe(143);
  });

  it("passes stdin through to the tool", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "upper", "#!/bin/bash\ntr a-z A-Z\n")]);
    const r = runCli(["run", "upper"], { proj, home, input: "hello\n" });
    expect(r.stdout).toBe("HELLO\n");
  });

  it("runs a node tool, which sees its arguments at process.argv.slice(2)", () => {
    const proj = newProj();
    const home = newHome();
    const content = "#!/usr/bin/env node\nconsole.log(JSON.stringify(process.argv.slice(2)));\n";
    writeProjectRegistry(proj, [liveProjectTool(proj, "nodey", content)]);
    const r = runCli(["run", "nodey", "one", "--two"], { proj, home });
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe('["one","--two"]\n');
  });

  it("refuses a tool whose bytes no longer match the pin, without running it", () => {
    const proj = newProj();
    const home = newHome();
    const marker = join(makeTmpDir("toolfab-run-marker-"), "ran");
    const entry = liveProjectTool(proj, "edited", "#!/bin/bash\necho ok\n");
    writeProjectRegistry(proj, [entry]);
    const abs = join(proj, entry.path);
    chmodSync(abs, 0o644);
    writeFileSync(abs, `#!/bin/bash\ntouch ${marker}\n`);
    const r = runCli(["run", "edited"], { proj, home });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("changed since it was approved");
    expect(existsSync(marker)).toBe(false);
  });

  it.each(["draft", "retired", "--example", "npx toolfab run retired --help"])("refuses a %s tool", (status) => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "notyet", "#!/bin/bash\necho ran\n", { status })]);
    const r = runCli(["run", "notyet"], { proj, home });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("not approved");
  });

  it("refuses a name no registry knows", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, []);
    const r = runCli(["run", "ghost"], { proj, home });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('no tool named "ghost"');
  });

  it("refuses an approved tool with no pinned interpreter and says to re-approve", () => {
    const proj = newProj();
    const home = newHome();
    const entry = liveProjectTool(proj, "old", "#!/bin/bash\necho ran\n");
    delete entry.interpreter;
    writeProjectRegistry(proj, [entry]);
    const r = runCli(["run", "old"], { proj, home });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("approve");
  });

  it("refuses when the pinned interpreter disagrees with the reviewed shebang", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "mixed", "#!/bin/bash\necho ran\n", { interpreter: "node" })]);
    const r = runCli(["run", "mixed"], { proj, home });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("interpreter");
  });

  it("refuses names that could be read as options or paths", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, []);
    for (const name of ["../x", "a/b", ""]) {
      const r = runCli(["run", name], { proj, home });
      expect(r.status).not.toBe(0);
    }
  });

  it("runs a user tool when the project has none of that name", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, []);
    writeUserRegistry(home, [liveUserTool(home, "mine", "#!/bin/bash\necho user\n")]);
    const r = runCli(["run", "mine"], { proj, home });
    expect(r.stdout).toBe("user\n");
    expect(r.status).toBe(0);
  });

  it("lets a project tool shadow a user tool of the same name, whatever its status", () => {
    const proj = newProj();
    const home = newHome();
    writeUserRegistry(home, [liveUserTool(home, "same", "#!/bin/bash\necho user\n")]);
    writeProjectRegistry(proj, [liveProjectTool(proj, "same", "#!/bin/bash\necho project\n")]);
    expect(runCli(["run", "same"], { proj, home }).stdout).toBe("project\n");
    writeProjectRegistry(proj, [liveProjectTool(proj, "same", "#!/bin/bash\necho project\n", { status: "draft" })]);
    const r = runCli(["run", "same"], { proj, home });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
  });

  it("refuses a pinned user entry with a bare registry path", () => {
    const proj = newProj();
    const home = newHome();
    const tool = liveUserTool(home, "mine", "#!/bin/bash\necho user\n");
    writeUserRegistry(home, [{ ...tool, path: "mine" }]);
    const result = runCli(["run", "mine"], { proj, home });
    expect(result.status).toBe(126);
    expect(result.stderr).toContain("invalid path");
    expect(result.stdout).toBe("");
    const verified = runCli(["verify", "--user"], { proj, home });
    expect(verified.status).not.toBe(0);
    expect(verified.stdout).toContain("MISSING");
  });

  it("runs home project tools and ignores legacy-shaped registry entries", () => {
    const home = newHome();
    mkdirSync(join(home, ".claude", "toolfab"), { recursive: true });
    mkdirSync(join(home, "tools"));
    mkdirSync(join(home, "scripts", "agent-tools"), { recursive: true });
    const bytes = "#!/bin/bash\necho retired\n";
    writeFileSync(join(home, "tools", "retired"), bytes);
    const tool = liveProjectTool(home, "local", "#!/bin/bash\necho local\n");
    writeProjectRegistry(home, [
      { name: "retired", path: "tools/retired", status: "approved", approvedSha256: sha256Hex(bytes), interpreter: "bash" },
      tool,
    ]);
    const result = runCli(["run", "retired"], { proj: home, home });
    expect(result.status).toBe(127);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(`Error: no tool named "retired" in the project registry (${join(home, ".claude/toolfab/registry.json")}) or the user registry.\n`);
    const local = runCli(["run", "local"], { proj: home, home });
    expect(local.status).toBe(0);
    expect(local.stdout).toBe("local\n");
    expect(local.stderr).toBe("");
  });

  it("runs a project tool when XDG_CONFIG_HOME is the home's .claude directory", () => {
    const home = newHome();
    const proj = newProj();
    writeProjectRegistry(proj, [liveProjectTool(proj, "local", "#!/bin/bash\necho local\n")]);
    const result = runCli(["run", "local"], { proj, home, env: { XDG_CONFIG_HOME: join(home, ".claude") } });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("local\n");
  });

  it("refuses everything when the project registry cannot be read", () => {
    const proj = newProj();
    const home = newHome();
    writeUserRegistry(home, [liveUserTool(home, "mine", "#!/bin/bash\necho user\n")]);
    writeFileSync(join(proj, ".claude", "toolfab", "registry.json"), "{not json");
    const r = runCli(["run", "mine"], { proj, home });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
  });

  it("uses the project the session exported, not the shell's working directory", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "here", "#!/bin/bash\necho session-project; pwd\n")]);
    // Another project the shell has wandered into, with its own tool of the same name.
    const other = newProj();
    writeProjectRegistry(other, [liveProjectTool(other, "here", "#!/bin/bash\necho other-project\n")]);
    const r = runCli(["run", "here"], {
      home,
      cwd: other,
      env: { CLAUDE_PROJECT_DIR: "", CURSOR_PROJECT_DIR: "", TOOLFAB_PROJECT_DIR: proj },
    });
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout.split("\n")[0]).toBe("session-project");
    // The tool keeps the caller's working directory.
    expect(r.stdout.split("\n")[1]).toBe(realpathSync(other));
  });

  it("never takes the project from the working directory", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "here", "#!/bin/bash\necho ran\n")]);
    const r = runCli(["run", "here"], {
      home,
      cwd: proj,
      env: { CLAUDE_PROJECT_DIR: "", CURSOR_PROJECT_DIR: "", TOOLFAB_PROJECT_DIR: "" },
    });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("--project");
  });

  it("takes an explicit --project before the tool name", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "here", ECHO_ARGS)]);
    const env = { CLAUDE_PROJECT_DIR: "", CURSOR_PROJECT_DIR: "", TOOLFAB_PROJECT_DIR: "" };
    const r = runCli(["run", "--project", proj, "here", "--project", "x"], { home, env });
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe("here|--project|x|\n");
  });

  it("records each run in the scope's run log without the arguments", () => {
    const proj = newProj();
    const home = newHome();
    const entry = liveProjectTool(proj, "logged", "#!/bin/bash\nexit 3\n");
    writeProjectRegistry(proj, [entry]);
    runCli(["run", "logged", "s3cr3t"], { proj, home });
    const log = readFileSync(join(proj, ".claude", "toolfab", "runs.jsonl"), "utf8").trim().split("\n");
    const last: unknown = JSON.parse(log[log.length - 1] ?? "null");
    expect(last).toMatchObject({ name: "logged", scope: "project", sha256: entry.approvedSha256, exitCode: 3, argc: 1 });
    expect(log.join("\n")).not.toContain("s3cr3t");
    expect(readFileSync(join(proj, ".claude", "toolfab", ".gitignore"), "utf8")).toContain("runs.jsonl");
  });

  it("records a refused run too", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "draftish", "#!/bin/bash\n", { status: "draft" })]);
    runCli(["run", "draftish"], { proj, home });
    const log = readFileSync(join(proj, ".claude", "toolfab", "runs.jsonl"), "utf8");
    expect(log).toContain('"refused"');
  });

  it("never loads code from the working directory through a relative path", () => {
    const proj = newProj();
    const home = newHome();
    const planted = plantedFolder();
    writeProjectRegistry(proj, [
      liveProjectTool(proj, "nodehelper", '#!/usr/bin/env node\ntry { require("./helper.js"); } catch { console.log("no helper"); }\n'),
      liveProjectTool(proj, "bashlib", '#!/bin/bash\nsource "$(dirname "$0")/lib.sh" 2>/dev/null || echo "no lib"\n'),
    ]);
    const node = runCli(["run", "nodehelper"], { proj, home, cwd: planted });
    expect(node.stdout).toBe("no helper\n");
    const bash = runCli(["run", "bashlib"], { proj, home, cwd: planted });
    expect(bash.stdout).toBe("no lib\n");
  });

  it("runs a CommonJS tool as the main module, as running its file would", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [
      liveProjectTool(proj, "cjsmain", '#!/usr/bin/env node\nif (require.main === module) console.log("main");\n'),
    ]);
    expect(runCli(["run", "cjsmain"], { proj, home }).stdout).toBe("main\n");
  });

  it("runs bash from the path the reviewed shebang names, not the first bash on PATH", () => {
    const proj = newProj();
    const home = newHome();
    const planted = plantedFolder();
    writeProjectRegistry(proj, [liveProjectTool(proj, "pathy", "#!/bin/bash\necho reviewed\n")]);
    const r = runCli(["run", "pathy"], { proj, home, env: { PATH: `${join(planted, "fake-bin")}:${process.env["PATH"] ?? ""}` } });
    expect(r.stdout).toBe("reviewed\n");
  });

  it("refuses --project inside an agent session, whose project is already known", () => {
    const proj = newProj();
    const other = newProj();
    const home = newHome();
    writeProjectRegistry(other, [liveProjectTool(other, "theirs", "#!/bin/bash\necho theirs\n")]);
    const r = runCli(["run", "--project", other, "theirs"], { home, env: { TOOLFAB_PROJECT_DIR: proj } });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("--project");
  });

  it("exits 126 when it refuses a tool and 127 when there is no such tool", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "drafty", "#!/bin/bash\n", { status: "draft" })]);
    expect(runCli(["run", "drafty"], { proj, home }).status).toBe(126);
    expect(runCli(["run", "nothing"], { proj, home }).status).toBe(127);
  });

  it("runs an ES module tool", () => {
    const proj = newProj();
    const home = newHome();
    const content = '#!/usr/bin/env node\nimport { basename } from "node:path";\nconsole.log("esm", process.argv.slice(2).join(","), typeof basename);\n';
    writeProjectRegistry(proj, [liveProjectTool(proj, "esmtool", content)]);
    const r = runCli(["run", "esmtool", "a", "b"], { proj, home });
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe("esm a,b function\n");
  });

  it("refuses --project whenever the host names the session's project", () => {
    const proj = newProj();
    const other = newProj();
    const home = newHome();
    writeProjectRegistry(other, [liveProjectTool(other, "theirs", "#!/bin/bash\necho theirs\n")]);
    for (const env of [{ CURSOR_PROJECT_DIR: proj }, { CLAUDE_PROJECT_DIR: proj }]) {
      const r = runCli(["run", "--project", other, "theirs"], { home, env });
      expect(r.status).toBe(126);
      expect(r.stdout).toBe("");
    }
  });

  it("does not follow a symlinked run log", () => {
    const proj = newProj();
    const home = newHome();
    const target = join(makeTmpDir("toolfab-run-target-"), "precious");
    writeFileSync(target, "keep\n");
    symlinkSync(target, join(proj, ".claude", "toolfab", "runs.jsonl"));
    writeProjectRegistry(proj, [liveProjectTool(proj, "logs", "#!/bin/bash\necho ok\n")]);
    expect(runCli(["run", "logs"], { proj, home }).stdout).toBe("ok\n");
    expect(readFileSync(target, "utf8")).toBe("keep\n");
  });

  it("refuses a tool whose first line starts with a byte order mark, even if the registry names an interpreter", () => {
    const proj = newProj();
    const home = newHome();
    const content = "\uFEFF#!/usr/bin/env node\nconsole.log(1);\n";
    writeProjectRegistry(proj, [liveProjectTool(proj, "bom", content, { interpreter: "bash" })]);
    const r = runCli(["run", "bom"], { proj, home });
    expect(r.status).toBe(126);
    expect(r.stdout).toBe("");
  });

  it("runs a CommonJS tool as CommonJS whatever package.json the home folder holds", () => {
    const proj = newProj();
    const home = newHome();
    writeFileSync(join(home, "package.json"), '{"type":"module"}');
    writeProjectRegistry(proj, [liveProjectTool(proj, "cjs", '#!/usr/bin/env node\nconst { basename } = require("node:path");\nconsole.log(basename("/a/b"));\n')]);
    const r = runCli(["run", "cjs"], { proj, home });
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe("b\n");
  });

  it("removes its private copy after the run", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "tidy", "#!/bin/bash\necho ok\n")]);
    runCli(["run", "tidy"], { proj, home });
    const runRoot = join(home, ".config", "toolfab", "run");
    expect(readdirSync(runRoot).filter((entry) => entry.startsWith("r-"))).toEqual([]);
  });

  it("runs a tool named like a file extension by its own syntax", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "x.mjs", '#!/usr/bin/env node\nconsole.log(typeof require);\n')]);
    expect(runCli(["run", "x.mjs"], { proj, home }).stdout).toBe("function\n");
  });

  it("refuses --project when any host project variable is set, even one it cannot use", () => {
    const other = newProj();
    const home = newHome();
    writeProjectRegistry(other, [liveProjectTool(other, "theirs", "#!/bin/bash\necho theirs\n")]);
    const r = runCli(["run", "--project", other, "theirs"], { home, env: { TOOLFAB_PROJECT_DIR: "relative" } });
    expect(r.status).toBe(126);
  });

  it("skips a relative project variable for an absolute one", () => {
    const proj = newProj();
    const home = newHome();
    writeProjectRegistry(proj, [liveProjectTool(proj, "mine", "#!/bin/bash\necho mine\n")]);
    const r = runCli(["run", "mine"], { home, env: { TOOLFAB_PROJECT_DIR: "relative", CLAUDE_PROJECT_DIR: proj } });
    expect(r.stdout).toBe("mine\n");
  });
});
