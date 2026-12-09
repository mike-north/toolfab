/**
 * toolfab requires Node.js 24 or later. On an older Node it still runs, but
 * warns on stderr so the requirement is visible instead of only documented.
 */
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { _NO_NODE_WARNING_ENV, _nodeVersionWarning } from "../src/lib/node-version.js";
import { CLI, cleanupTmpDirs, newHome, newProj, runCli } from "./helpers.js";

afterAll(cleanupTmpDirs);

describe("Node.js version requirement", () => {
  it("warns for Node.js older than 24, naming the running version", () => {
    const warning = _nodeVersionWarning("22.23.5");
    expect(warning).toContain("Node.js 24 or later");
    expect(warning).toContain("22.23.5");
    expect(_nodeVersionWarning("18.0.0")).not.toBeNull();
  });

  it("is silent on Node.js 24 and later", () => {
    expect(_nodeVersionWarning("24.0.0")).toBeNull();
    expect(_nodeVersionWarning("25.1.0")).toBeNull();
  });

  it("names the variable that silences it", () => {
    expect(_nodeVersionWarning("22.23.5")).toContain("TOOLFAB_NO_NODE_WARNING=1");
  });

  it("is silenced by TOOLFAB_NO_NODE_WARNING set to anything but empty or 0", () => {
    expect(_NO_NODE_WARNING_ENV).toBe("TOOLFAB_NO_NODE_WARNING");
    expect(_nodeVersionWarning("22.23.5", { TOOLFAB_NO_NODE_WARNING: "1" })).toBeNull();
    expect(_nodeVersionWarning("22.23.5", { TOOLFAB_NO_NODE_WARNING: "true" })).toBeNull();
    expect(_nodeVersionWarning("22.23.5", { TOOLFAB_NO_NODE_WARNING: "0" })).not.toBeNull();
    expect(_nodeVersionWarning("22.23.5", { TOOLFAB_NO_NODE_WARNING: "" })).not.toBeNull();
  });

  it("does not warn when the CLI runs on a supported Node", () => {
    const r = runCli(["--version"], { proj: newProj(), home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
  });

  const node22 = ["/opt/node22/bin/node"].find((p) => existsSync(p));
  it.skipIf(!node22)("prints the warning on stderr and still runs on Node.js 22", () => {
    const r = spawnSync(node22 ?? "node", [CLI, "--version"], { encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
    expect(r.stderr).toContain("Node.js 24 or later");
  });

  it.skipIf(!node22)("prints nothing on stderr on Node.js 22 with TOOLFAB_NO_NODE_WARNING=1", () => {
    const r = spawnSync(node22 ?? "node", [CLI, "--version"], {
      encoding: "utf8",
      env: { ...process.env, TOOLFAB_NO_NODE_WARNING: "1" },
    });
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
  });
});
