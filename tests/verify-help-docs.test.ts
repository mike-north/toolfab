/** Verification guidance distinguishes retirement from shared-grant removal. */
import { readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { cleanupTmpDirs, newHome, newProj, runCli } from "../packages/toolfab/tests/helpers.js";

afterAll(cleanupTmpDirs);

it("documents retained shared grants in CLI help and its generated reference", () => {
  const help = runCli(["verify", "--help"], { proj: newProj(), home: newHome() });
  const reference = readFileSync("docs/cli.md", "utf8");
  expect(help.status).toBe(0);
  for (const text of [help.stdout, reference]) {
    expect(text).toMatch(/retired[^\n]*\n[^\n]*grant[^\n]*another approved/i);
    expect(text).not.toMatch(/retired[^\n]*no grant/i);
  }
});
