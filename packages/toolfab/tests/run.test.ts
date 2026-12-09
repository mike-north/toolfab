/**
 * `toolfab run <name>`: the only way an approved tool runs. It finds the
 * tool by name (project first, then user), checks the sha256 of the bytes it
 * read against the pin, and hands those same bytes to the interpreter the
 * registry names. The tool file itself is never executed.
 */
import { chmodSync, existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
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
  const abs = join(home, ".claude", "toolfab", "tools", name);
  writeFileSync(abs, content);
  chmodSync(abs, 0o444);
  return { name, path: `tools/${name}`, status: "approved", approvedSha256: sha256Hex(content), interpreter: "bash" };
}

const ECHO_ARGS = '#!/bin/bash\nprintf "%s|" "$0" "$@"\necho\n';

describe("toolfab run", () => {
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

  it.each(["draft", "retired"])("refuses a %s tool", (status) => {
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
});
