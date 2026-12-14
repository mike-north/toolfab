/** Inventory remains usable throughout a local-only repository's first tool lifecycle. */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { cleanupTmpDirs, ensureDistCliBuilt, makeTmpDir, REPO_ROOT, runCli } from "./helpers.js";

afterAll(cleanupTmpDirs);

it("runs the quick-start suggestions without a global installation", () => {
  const proj = makeTmpDir("toolfab-suggestions-repo-");
  const home = makeTmpDir("toolfab-suggestions-home-");
  const bin = makeTmpDir("toolfab-suggestions-bin-");
  execFileSync("git", ["init", "-q"], { cwd: proj });
  ensureDistCliBuilt();
  mkdirSync(join(proj, "node_modules", ".bin"), { recursive: true });
  symlinkSync(join(REPO_ROOT, "packages", "toolfab", "dist", "toolfab.mjs"), join(proj, "node_modules", ".bin", "toolfab"));
  symlinkSync(process.execPath, join(bin, "node"));
  symlinkSync(realpathSync(execFileSync("which", ["npx"], { encoding: "utf8" }).trim()), join(bin, "npx"));
  const env = { HOME: home, PATH: `${bin}:/usr/bin:/bin`, npm_config_offline: "true", npm_config_yes: "false" };
  expect(spawnSync("/bin/sh", ["-c", "command -v toolfab"], { env }).status).not.toBe(0);
  const run = (command: string) => {
    const result = spawnSync("/bin/sh", ["-c", command], { cwd: proj, env, encoding: "utf8" });
    expect(result.status, `${command}\n${result.stderr}${result.stdout}`).toBe(0);
    return result.stdout;
  };
  const empty = run("npx toolfab list");
  const initial = /^(`{3,})sh\n([\s\S]*?)\n\1$/m.exec(empty)?.[2];
  expect(initial).toBeDefined();
  const draft = run(initial ?? "");
  const next = draft.split("Next:\n")[1];
  expect(next).toBeDefined();
  expect(next).not.toMatch(/(?<!npx )\btoolfab\s+\S+/);
  const commands = [...(next ?? "").matchAll(/^(`{3,})sh\n([\s\S]*?)\n\1$/gm)].map((match) => match[2] ?? "").filter((command) => /npx toolfab (?:lint|approve)\b/.test(command));
  expect(commands).toHaveLength(2);
  expect(next).toContain("npx toolfab check");
  expect(next).toContain("npx toolfab draft my-tool");
  const readme = readFileSync(join(REPO_ROOT, "README.md"), "utf8");
  const example = /## Quick start in a local repository[\s\S]*?```bash\n([\s\S]*?)```/.exec(readme)?.[1];
  expect(example).toBeDefined();
  writeFileSync(join(proj, ".claude", "toolfab", "staging", "my-tool"), example ?? "");
  for (const command of commands) expect(run(command)).not.toContain("Next:");
  expect(run("npx toolfab approve scripts/use-only-toolfab-to-run/my-tool")).not.toContain("Next:");
  expect(run("./scripts/use-only-toolfab-to-run/my-tool World")).toBe("Hello World\n");
  expect(run("npx toolfab list")).toMatch(/\| my-tool \|[^\n]*\| approved \| OK \|/);
});

it.each(["absent", "empty"])("runs the printed next step with no global toolfab when the registry is %s", (state) => {
  const proj = makeTmpDir("toolfab-hint-repo-");
  const home = makeTmpDir("toolfab-hint-home-");
  const bin = makeTmpDir("toolfab-hint-bin-");
  execFileSync("git", ["init", "-q"], { cwd: proj });
  if (state === "empty") {
    mkdirSync(join(proj, ".claude", "toolfab"), { recursive: true });
    writeFileSync(join(proj, ".claude", "toolfab", "registry.json"), '{"version":1,"tools":[]}\n');
  }
  ensureDistCliBuilt();
  mkdirSync(join(proj, "node_modules", ".bin"), { recursive: true });
  symlinkSync(join(REPO_ROOT, "packages", "toolfab", "dist", "toolfab.mjs"), join(proj, "node_modules", ".bin", "toolfab"));
  symlinkSync(process.execPath, join(bin, "node"));
  symlinkSync(realpathSync(execFileSync("which", ["npx"], { encoding: "utf8" }).trim()), join(bin, "npx"));

  const listed = runCli(["list"], { cwd: proj, home });
  expect(listed.status, listed.stderr).toBe(0);
  const hint = /^(`{3,})sh\n([\s\S]*?)\n\1$/m.exec(listed.stdout)?.[2];
  expect(hint).toBeDefined();
  const path = `${bin}:/usr/bin:/bin`;
  expect(spawnSync("/bin/sh", ["-c", "command -v toolfab"], { env: { PATH: path } }).status).not.toBe(0);
  const result = spawnSync("/bin/sh", ["-c", hint ?? ""], {
    cwd: proj,
    env: { HOME: home, PATH: path, npm_config_offline: "true", npm_config_yes: "false" },
    encoding: "utf8",
  });
  expect(result.status, result.stderr + result.stdout).toBe(0);
  const inventory = runCli(["list"], { cwd: proj, home });
  expect(inventory.stdout).toMatch(/\| my-tool \|[^\n]*\| draft \|/);
});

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

  const draft = cli(["draft", "hello", "--example", "npx toolfab run hello --help", "--purpose", "Print a greeting", "--args", "<name>"]);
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

  expect(cli(["draft", "goodbye", "--example", "npx toolfab run goodbye --help", "--purpose", "Print a farewell"]).status).toBe(0);
  const mixed = cli(["list"]);
  expect(mixed.status, mixed.stderr).toBe(0);
  expect(mixed.stdout).toMatch(/\| hello \|[^\n]*\| approved \| OK \|/);
  expect(mixed.stdout).toMatch(/\| goodbye \|[^\n]*\| draft \|/);
});
