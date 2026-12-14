/** Inventory remains usable throughout a local-only repository's first tool lifecycle. */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { cleanupTmpDirs, makeTmpDir, runCli } from "./helpers.js";

afterAll(cleanupTmpDirs);

it("lists empty, draft and approved tools in a new repository without a remote", () => {
  const proj = makeTmpDir("toolfab-local-repo-");
  const home = makeTmpDir("toolfab-local-home-");
  execFileSync("git", ["init", "-q"], { cwd: proj });
  expect(execFileSync("git", ["remote"], { cwd: proj, encoding: "utf8" }).trim()).toBe("");
  const cli = (args: string[]) => runCli(args, { cwd: proj, home });

  const empty = cli(["list"]);
  expect(empty.status, empty.stderr).toBe(0);
  expect(empty.stdout).toContain("no project tools registered");
  expect(empty.stdout).toContain("toolfab draft");

  const draft = cli(["draft", "hello", "--purpose", "Print a greeting", "--args", "<name>"]);
  expect(draft.status, draft.stderr).toBe(0);
  const listedDraft = cli(["list"]);
  expect(listedDraft.status, listedDraft.stderr).toBe(0);
  expect(listedDraft.stdout).toMatch(/\| hello \|[^\n]*\| draft \|[^\n]*Print a greeting[^\n]*<name>/);
  expect(listedDraft.stdout).toMatch(/\| hello \|[^\n]*\| new \|/);

  writeFileSync(join(proj, ".claude", "toolfab", "staging", "hello"), "#!/usr/bin/env bash\nprintf 'Hello %s\\n' \"$1\"\n");
  const preview = cli(["approve", "scripts/use-only-toolfab-to-run/hello", "--dry-run"]);
  expect(preview.status, preview.stderr + preview.stdout).toBe(0);
  const approved = cli(["approve", "scripts/use-only-toolfab-to-run/hello"]);
  expect(approved.status, approved.stderr + approved.stdout).toBe(0);
  const listedApproved = cli(["list"]);
  expect(listedApproved.status, listedApproved.stderr).toBe(0);
  expect(listedApproved.stdout).toMatch(/\| hello \|[^\n]*\| approved \| OK \|[^\n]*Print a greeting[^\n]*<name>/);
  expect(listedApproved.stdout).not.toContain("Pending drafts (project scope)");

  expect(cli(["draft", "goodbye", "--purpose", "Print a farewell"]).status).toBe(0);
  const mixed = cli(["list"]);
  expect(mixed.status, mixed.stderr).toBe(0);
  expect(mixed.stdout).toMatch(/\| hello \|[^\n]*\| approved \| OK \|/);
  expect(mixed.stdout).toMatch(/\| goodbye \|[^\n]*\| draft \|/);
});
