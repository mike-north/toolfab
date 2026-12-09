/**
 * toolfab requires Node.js 22.18 or later. On an older Node it still runs, but
 * warns on stderr so the requirement is visible instead of only documented.
 */
import { afterAll, describe, expect, it } from "vitest";
import { _nodeVersionWarning } from "../src/lib/node-version.js";
import { cleanupTmpDirs, newHome, newProj, runCli } from "./helpers.js";

afterAll(cleanupTmpDirs);

describe("Node.js version requirement", () => {
  it("warns for Node.js older than 22.18, naming the running version", () => {
    const warning = _nodeVersionWarning("20.19.0");
    expect(warning).toContain("Node.js 22.18 or later");
    expect(warning).toContain("20.19.0");
    expect(_nodeVersionWarning("v22.17.1")).toContain("22.17.1");
    expect(_nodeVersionWarning("18.0.0")).not.toBeNull();
  });

  it("is silent on Node.js 22.18 and later", () => {
    expect(_nodeVersionWarning("22.18.0")).toBeNull();
    expect(_nodeVersionWarning("v22.23.5")).toBeNull();
    expect(_nodeVersionWarning("24.0.0")).toBeNull();
    expect(_nodeVersionWarning("25.1.0")).toBeNull();
  });

  it("does not warn when the CLI runs on a supported Node", () => {
    const r = runCli(["--version"], { proj: newProj(), home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
  });
});
