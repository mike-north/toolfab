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

it("describes staging replacement metadata on approved tools", () => {
  const help = runCli(["draft", "--help"], { proj: newProj(), home: newHome() });
  const reference = readFileSync("docs/cli.md", "utf8");
  for (const text of [help.stdout, reference]) {
    expect(text).not.toMatch(/only stages a script revision/i);
    expect(text).toMatch(/stages[\s\S]{0,100}replacement/i);
  }
});

it("explains that verification can recover settings from interrupted approval", () => {
  const help = runCli(["verify", "--help"], { proj: newProj(), home: newHome() });
  const reference = readFileSync("docs/cli.md", "utf8");
  for (const text of [help.stdout, reference]) {
    expect(text).not.toMatch(/verify — read-only/i);
    expect(text).toMatch(/recover[\s\S]{0,100}settings[\s\S]{0,100}interrupt/i);
  }
});

it("describes recovery for check and the top-level verify summary", () => {
  const opts = { proj: newProj(), home: newHome() };
  const top = runCli(["--help"], opts).stdout;
  const check = runCli(["check", "--help"], opts).stdout;
  const reference = readFileSync("docs/cli.md", "utf8");
  expect(top).not.toMatch(/verify[^\n]*read-only/i);
  for (const text of [check, reference]) {
    expect(text).not.toMatch(/permission flow\. Read-only/i);
    expect(text).toMatch(/settings[^\n]*recover|recover[^\n]*settings/i);
  }
  expect(top).toMatch(/revoke[^\n]*before changing[^\n]*location/i);
});
