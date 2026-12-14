import { record as recordJson } from '../../../tests/json.js';
/**
 * The npm archive is a hard namespace boundary: stale local build output must
 * never restore the retired CLI or its registry behavior for consumers.
 * Exercise real prepack/build scripts in an isolated source mirror so packing
 * cannot race other suites that rebuild the repository's committed bundle.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLI, REPO_ROOT, cleanupTmpDirs, makeTmpDir } from "./helpers.js";

/** A representative retired bundle, used only to contaminate disposable dist output. */
const retiredName = "tool" + "smith";
const retiredBundle = readFileSync(CLI, "utf8")
  .replaceAll("toolfab", retiredName)
  .replaceAll("Toolfab", "Tool" + "smith")
  .replaceAll("TOOLFAB", retiredName.toUpperCase());
/** Reviewed shell bytes need no external service or presence-backed admission fixture. */
const draft = "#!/bin/bash\nprintf 'packaged tool\\n'\n";

/** Mirror only the build inputs and reuse installed dependencies without fetching or installing. */
function sourceMirror(): string {
  const mirror = makeTmpDir("toolfab-pack-source-");
  const pkg = join(mirror, "packages", "toolfab");
  mkdirSync(pkg, { recursive: true });
  for (const input of ["package.json", "README.md", "scripts", "src", "tsconfig.api.json"]) {
    cpSync(join(REPO_ROOT, "packages", "toolfab", input), join(pkg, input), { recursive: true });
  }
  symlinkSync(join(REPO_ROOT, "packages", "toolfab", "node_modules"), join(pkg, "node_modules"), "dir");
  const defaults = "plugins/toolfab/skills/toolfab/references/watchlist-defaults.json";
  mkdirSync(dirname(join(mirror, defaults)), { recursive: true });
  cpSync(join(REPO_ROOT, defaults), join(mirror, defaults));
  return pkg;
}

/** Seed both an executable and a nested old-path artifact to catch broad dist inclusion. */
function seedStaleOutput(pkg: string): void {
  const nested = join(pkg, "dist", retiredName);
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(pkg, "dist", `${retiredName}.mjs`), retiredBundle);
  writeFileSync(join(nested, "registry.json"), "stale output must not ship\n");
}

/** Read all namespace bytes, including staged/live files, to detect any old-state mutation. */
function snapshot(dir: string): Record<string, string> {
  return Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return [path.slice(dir.length), readFileSync(path).toString("base64")];
    }));
}

afterAll(cleanupTmpDirs);

describe("npm artifact with stale pre-rename dist output", () => {
  let pkg: string;
  let unpacked: string;
  let entries: string[];

  beforeAll(() => {
    pkg = sourceMirror();
    seedStaleOutput(pkg);
    const tarball = join(makeTmpDir("toolfab-pack-archive-"), "toolfab.tgz");
    execFileSync("pnpm", ["pack", "--out", tarball], { cwd: pkg, stdio: "pipe" });
    entries = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" }).trim().split("\n");
    unpacked = makeTmpDir("toolfab-pack-consumer-");
    execFileSync("tar", ["-xzf", tarball, "-C", unpacked]);
  });

  it("packs only the intended executable, manifest and README", () => {
    expect([...entries].sort()).toEqual([
      "package/README.md", "package/dist/sh-ast-LICENSE", "package/dist/sh-ast-NOTICES.md", "package/dist/sh-ast.wasm", "package/dist/toolfab.mjs", "package/package.json",
    ]);
    for (const entry of entries) {
      expect(entry.toLowerCase()).not.toContain(retiredName);
      if (!entry.endsWith(".wasm")) expect(readFileSync(join(unpacked, entry), "utf8").toLowerCase()).not.toContain(retiredName);
    }
    const manifest = recordJson(readFileSync(join(unpacked, "package", "package.json"), "utf8"));
    expect(manifest['name']).toBe("toolfab");
    expect(manifest['bin']).toEqual({ toolfab: "dist/toolfab.mjs" });
  });

  it("removes stale output during prepack instead of leaving an old local executable", () => {
    expect(readdirSync(join(pkg, "dist"))).toEqual(["sh-ast-LICENSE", "sh-ast-NOTICES.md", "sh-ast.wasm", "toolfab.mjs"]);
  });

  it("ordinary build also replaces stale dist output", () => {
    const buildPkg = sourceMirror();
    seedStaleOutput(buildPkg);
    execFileSync("pnpm", ["run", "build"], { cwd: buildPkg, stdio: "pipe" });
    expect(readdirSync(join(buildPkg, "dist"))).toEqual(["sh-ast-LICENSE", "sh-ast-NOTICES.md", "sh-ast.wasm", "toolfab.mjs"]);
    // Internal analysis consumes strict declarations from the ordinary package build.
    expect(existsSync(join(buildPkg, 'temp/types/commands/lint.d.ts'))).toBe(true);
    expect(readFileSync(join(buildPkg, 'temp/types/commands/lint.d.ts'), 'utf8')).toContain('_lintGate');
  });

  it("the unpacked consumer reads and writes only new project and user state", () => {
    const state = makeTmpDir("toolfab-pack-state-");
    const project = join(state, "project");
    const home = join(state, "home");
    const cli = join(unpacked, "package", "dist", "toolfab.mjs");
    for (const [scope, stateDir, name, livePath] of [
      [project, join(project, ".claude/toolfab"), "new-project", "scripts/agent-tools/new-project"],
      [home, join(home, ".config/toolfab"), "new-user", "use-only-toolfab-to-run/new-user"],
    ] as const) {
      mkdirSync(join(stateDir, "staging"), { recursive: true });
      mkdirSync(join(scope, ".claude", retiredName), { recursive: true });
      writeFileSync(join(scope, ".claude", retiredName, "registry.json"), JSON.stringify({
        version: 1, tools: [{ name: "OLD_SENTINEL", path: "old-tool", status: "draft" }],
      }));
      writeFileSync(join(scope, ".claude", retiredName, "history.jsonl"), "old history sentinel\n");
      writeFileSync(join(stateDir, "staging", name), draft);
      writeFileSync(join(stateDir, "registry.json"), JSON.stringify({
        version: 1, tools: [{ name, path: livePath, status: "draft", staged: {
          path: scope === project ? `.claude/toolfab/staging/${name}` : `staging/${name}`,
        } }],
      }));
    }
    const oldProject = snapshot(join(project, ".claude", retiredName));
    const oldHome = snapshot(join(home, ".claude", retiredName));
    /** Use no plugin tree or installed user state: this is the unpacked npm consumer. */
    const run = (args: string[]) => spawnSync(process.execPath, [cli, ...args], {
      cwd: project, encoding: "utf8",
      env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: "", APPDATA: "", CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_ROOT: "" },
    });
    const help = run(["--help"]);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("toolfab approve");
    expect(help.stdout.toLowerCase()).not.toContain(retiredName);
    const list = run(["list"]);
    expect(list.status).toBe(0);
    expect(list.stdout).toContain("new-project");
    expect(list.stdout).toContain("new-user");
    expect(list.stdout).not.toContain("OLD_SENTINEL");
    for (const args of [["approve", "scripts/agent-tools/new-project"], ["approve", "new-user", "--user"]]) {
      const result = run(args);
      expect(result.status, result.stderr).toBe(0);
    }
    expect(readFileSync(join(project, "scripts/agent-tools/new-project"), "utf8")).toBe(draft);
    expect(readFileSync(join(home, ".config/toolfab/use-only-toolfab-to-run/new-user"), "utf8")).toBe(draft);
    for (const [scope, stateDir] of [[project, ".claude/toolfab"], [home, ".config/toolfab"]] as const) {
      expect(readFileSync(join(scope, stateDir, "registry.json"), "utf8")).toContain('"status": "approved"');
      expect(existsSync(join(scope, ".claude", "settings.json"))).toBe(true);
    }
    expect(snapshot(join(project, ".claude", retiredName))).toEqual(oldProject);
    expect(snapshot(join(home, ".claude", retiredName))).toEqual(oldHome);
  });
});
