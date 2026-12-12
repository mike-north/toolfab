import { record as recordJson } from '../../../tests/json.js';
/**
 * The npm archive is a hard namespace boundary: stale local build output must
 * never restore the retired CLI or its registry behavior for consumers.
 * Exercise real prepack/build scripts in an isolated source mirror so packing
 * cannot race other suites that rebuild the repository's committed bundle.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { constants, cpSync, existsSync, globSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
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

/** Copy only the installed pnpm entries reached by toolfab's importer and its dependency links. */
function mirrorDependencies(mirror: string, pkg: string): void {
  const root = realpathSync(REPO_ROOT);
  const store = join(root, "node_modules", ".pnpm");
  const mirrorStore = join(mirror, "node_modules", ".pnpm");
  const importer = join(root, "packages", "toolfab", "node_modules");
  const pending = [importer];
  const copied = new Set<string>();
  const copy = { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE };
  for (let modules = pending.pop(); modules !== undefined; modules = pending.pop()) {
    // A dependency link sits directly under node_modules or inside one npm scope.
    for (const entry of globSync(["*", "@*/*"], { cwd: modules })) {
      const link = join(modules, entry);
      if (!lstatSync(link).isSymbolicLink()) continue;
      const target = relative(store, realpathSync(link));
      const [key, child] = target.split(sep);
      if (isAbsolute(readlinkSync(link)) || isAbsolute(target) || !key || key === ".." || child !== "node_modules") {
        throw new Error(`Expected a relative link into the pnpm virtual store at ${link}`);
      }
      if (copied.has(key)) continue;
      copied.add(key);
      cpSync(join(store, key), join(mirrorStore, key), copy);
      pending.push(join(store, key, "node_modules"));
    }
  }
  // Keep pnpm's relative layout inside the fixture so its lifecycle scripts
  // can relink dependencies without touching the checkout's importer.
  cpSync(importer, join(pkg, "node_modules"), copy);
}

/** Mirror the build inputs without sharing writable dependencies or outputs with the checkout. */
function sourceMirror(): string {
  const mirror = makeTmpDir("toolfab-pack-source-");
  const pkg = join(mirror, "packages", "toolfab");
  mkdirSync(pkg, { recursive: true });
  for (const input of ["package.json", "README.md", "scripts", "src", "tsconfig.api.json"]) {
    cpSync(join(REPO_ROOT, "packages", "toolfab", input), join(pkg, input), { recursive: true });
  }
  mirrorDependencies(mirror, pkg);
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
    // Confirm isolation before pnpm starts, since it can rewrite module links.
    const mirror = realpathSync(dirname(dirname(pkg)));
    for (const name of ["node_modules", "node_modules/sh-analysis", "node_modules/sh-ast"]) {
      expect(realpathSync(join(pkg, name))).toContain(`${mirror}${sep}`);
    }
    seedStaleOutput(pkg);
    const tarball = join(makeTmpDir("toolfab-pack-archive-"), "toolfab.tgz");
    execFileSync("pnpm", ["pack", "--out", tarball], { cwd: pkg, stdio: "pipe" });
    entries = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" }).trim().split("\n");
    unpacked = makeTmpDir("toolfab-pack-consumer-");
    execFileSync("tar", ["-xzf", tarball, "-C", unpacked]);
  });

  afterAll(() => {
    // Build from the checkout without changing the committed plugin artifact.
    const out = join(makeTmpDir("toolfab-after-pack-"), "toolfab.mjs");
    execFileSync(process.execPath, [join(REPO_ROOT, "packages/toolfab/scripts/build.ts"), "--out", out], { stdio: "pipe" });
    expect(existsSync(out)).toBe(true);
  });

  it("packs the executable, shell parser and package metadata", () => {
    expect([...entries].sort()).toEqual([
      "package/README.md", "package/dist/sh-ast-NOTICES.md", "package/dist/sh-ast.wasm", "package/dist/toolfab.mjs", "package/package.json",
    ]);
    expect(readFileSync(join(unpacked, "package/dist/sh-ast-NOTICES.md"), "utf8")).toContain("## picomatch");
    for (const entry of entries) {
      expect(entry.toLowerCase()).not.toContain(retiredName);
      if (!entry.endsWith(".wasm")) expect(readFileSync(join(unpacked, entry), "utf8").toLowerCase()).not.toContain(retiredName);
    }
    const manifest = recordJson(readFileSync(join(unpacked, "package", "package.json"), "utf8"));
    expect(manifest['name']).toBe("toolfab");
    expect(manifest['bin']).toEqual({ toolfab: "dist/toolfab.mjs" });
  });

  it("removes stale output during prepack instead of leaving an old local executable", () => {
    expect(readdirSync(join(pkg, "dist")).sort()).toEqual(["sh-ast-NOTICES.md", "sh-ast.wasm", "toolfab.mjs"]);
  });

  it("omits workspace-only tooling from the isolated package dependencies", () => {
    const workspaceTool = realpathSync(join(REPO_ROOT, "node_modules", "vitest"));
    const workspacePath = relative(realpathSync(REPO_ROOT), workspaceTool);

    expect(existsSync(join(dirname(dirname(pkg)), workspacePath))).toBe(false);
  });

  it("ordinary build also replaces stale dist output", () => {
    const buildPkg = sourceMirror();
    seedStaleOutput(buildPkg);
    execFileSync("pnpm", ["run", "build"], { cwd: buildPkg, stdio: "pipe" });
    expect(readdirSync(join(buildPkg, "dist")).sort()).toEqual(["sh-ast-NOTICES.md", "sh-ast.wasm", "toolfab.mjs"]);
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
        version: 1, tools: [{ name, path: livePath, status: "draft", replaces: [`printf ${name}`], staged: {
          path: scope === project ? `.claude/toolfab/staging/${name}` : `staging/${name}`,
        } }],
      }));
    }
    const oldProject = snapshot(join(project, ".claude", retiredName));
    const oldHome = snapshot(join(home, ".claude", retiredName));
    /** Use no plugin tree or installed user state: this is the unpacked npm consumer. */
    const run = (args: string[]) => spawnSync(process.execPath, [cli, ...args], {
      cwd: project, encoding: "utf8",
      env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: "", APPDATA: "", CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_ROOT: "", CODEX_HOME: "" },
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
    const explanation = run(["check", "printf new-project"]);
    expect(explanation.status, explanation.stderr).toBe(0);
    expect(explanation.stdout).toContain("would redirect");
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
