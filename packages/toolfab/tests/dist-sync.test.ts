import { record as recordJson } from '../../../tests/json.js';
/**
 * The plugin ships a COMMITTED copy of the CLI bundle
 * (plugins/toolfab/scripts/toolfab.mjs) so marketplace installs need no
 * build step. This test rebuilds the bundle from src/ into a temp file and
 * requires byte-identity with the committed copy — a source edit without
 * `pnpm --filter toolfab build` fails here, so the committed
 * artifact can never silently drift from the TypeScript source.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CLI, REPO_ROOT, cleanupTmpDirs, makeTmpDir } from "./helpers.js";

afterAll(cleanupTmpDirs);

describe("committed plugin bundle", () => {
  it("is byte-identical to a fresh build from src/ (run `pnpm --filter toolfab build` if this fails)", () => {
    const tmp = makeTmpDir("toolfab-dist-sync-");
    const freshPath = join(tmp, "toolfab.mjs");
    execFileSync(process.execPath, [join(REPO_ROOT, "packages", "toolfab", "scripts", "build.ts"), "--out", freshPath], {
      stdio: "pipe",
    });
    const fresh = readFileSync(freshPath, "utf8");
    const committed = readFileSync(CLI, "utf8");
    expect(committed).toBe(fresh);
    // Compare the parser byte for byte without expanding the binary into
    // individual assertion values.
    const parser = readFileSync(join(REPO_ROOT, "plugins", "toolfab", "scripts", "sh-ast.wasm"));
    expect(parser.equals(readFileSync(join(tmp, "sh-ast.wasm"))), "the installed shell parser matches the build").toBe(true);
    expect(readFileSync(join(REPO_ROOT, "plugins", "toolfab", "scripts", "sh-ast-NOTICES.md"), "utf8"))
      .toEqual(readFileSync(join(tmp, "sh-ast-NOTICES.md"), "utf8"));
  });

  // The committed plugin copy is tracked as mode 100755 and the Version Packages commit rewrites it;
  // a build that left it non-executable would turn that commit into a mode change.
  it("leaves the rebuilt bundle executable (0o755), even over an existing non-executable file", () => {
    const tmp = makeTmpDir("toolfab-dist-mode-");
    const outPath = join(tmp, "toolfab.mjs");
    writeFileSync(outPath, "stale\n");
    chmodSync(outPath, 0o644);
    execFileSync(process.execPath, [join(REPO_ROOT, "packages", "toolfab", "scripts", "build.ts"), "--out", outPath], {
      stdio: "pipe",
    });
    expect(statSync(outPath).mode & 0o777).toBe(0o755);
    expect(statSync(CLI).mode & 0o777).toBe(0o755);
  });

  it("reports the package.json version for --version (never a hand-typed literal)", () => {
    const pkg = recordJson(readFileSync(join(REPO_ROOT, "packages", "toolfab", "package.json"), "utf8"));
    const out = execFileSync(process.execPath, [CLI, "--version"], { encoding: "utf8" });
    expect(out.trim()).toBe(pkg['version']);
  });
});
