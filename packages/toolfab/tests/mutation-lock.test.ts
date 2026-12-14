/** Concurrent lifecycle commands must observe completed registry and grant mutations. */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { CLI, cleanupTmpDirs, newHome, newProj, runCli } from "./helpers.js";

afterAll(cleanupTmpDirs);

/** A child and its collected outcome, used to overlap real CLI invocations. */
function launch(args: string[], proj: string, home: string, extra: NodeJS.ProcessEnv = {}): { child: ChildProcess; result: Promise<{ status: number; output: string }> } {
  const child = spawn(process.execPath, [CLI, ...args], {
    env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: "", APPDATA: "", CLAUDE_PROJECT_DIR: proj, ...extra },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => { output += chunk.toString(); });
  child.stderr.on("data", (chunk: Buffer) => { output += chunk.toString(); });
  const result = new Promise<{ status: number; output: string }>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (status) => { resolve({ status: status ?? -1, output }); });
  });
  return { child, result };
}

/** Stop at a real atomic rename so the competing command reaches the same state boundary. */
function pauseOnRename(proj: string, target: string, when: "before" | "after"): NodeJS.ProcessEnv {
  const preload = join(proj, "pause-rename.cjs");
  writeFileSync(preload, `const fs = require('node:fs');\nconst { syncBuiltinESMExports } = require('node:module');\nconst rename = fs.renameSync;\nfs.renameSync = function (from, to) { const hit = String(to) === process.env.PAUSE_TARGET; if (hit && process.env.PAUSE_WHEN === 'before') { fs.writeSync(1, 'PAUSED\\n'); process.kill(process.pid, 'SIGSTOP'); } rename(from, to); if (hit && process.env.PAUSE_WHEN === 'after') { fs.writeSync(1, 'PAUSED\\n'); process.kill(process.pid, 'SIGSTOP'); } };\nsyncBuiltinESMExports();\n`);
  return { NODE_OPTIONS: `--require=${preload}`, PAUSE_TARGET: target, PAUSE_WHEN: when };
}

/** Wait for the stopped process before starting its competitor. */
function paused(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { reject(new Error("approval did not pause")); }, 10000);
    child.stdout?.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("PAUSED")) { clearTimeout(timeout); resolve(); }
    });
    child.once("exit", () => { clearTimeout(timeout); reject(new Error("process exited before pause")); });
  });
}

it.skipIf(process.platform === "win32")("serializes two approvals of the same draft", async () => {
  const proj = newProj();
  const home = newHome();
  const opts = { proj, home };
  const live = "scripts/use-only-toolfab-to-run/report";
  expect(runCli(["draft", "report"], opts).status).toBe(0);
  const first = launch(["approve", live], proj, home, pauseOnRename(proj, join(proj, live), "after"));
  try {
    await paused(first.child);
    const second = launch(["approve", live], proj, home);
    await new Promise((resolve) => { setTimeout(resolve, 400); });
    first.child.kill("SIGCONT");
    const [a, b] = await Promise.all([first.result, second.result]);
    expect(a.status, a.output).toBe(0);
    expect(b.status, b.output).not.toBe(0);
    expect(existsSync(join(proj, live))).toBe(true);
    expect(runCli(["verify", live], opts).status).toBe(0);
  } finally { first.child.kill("SIGCONT"); }
});

it.skipIf(process.platform === "win32")("serializes home-project approval against personal revocation", async () => {
  const home = newHome();
  const opts = { proj: home, home };
  expect(runCli(["draft", "report", "--user"], opts).status).toBe(0);
  expect(runCli(["approve", "report", "--user"], opts).status).toBe(0);
  expect(runCli(["draft", "report"], opts).status).toBe(0);
  const settings = join(home, ".claude/settings.json");
  const revoke = launch(["revoke", "report", "--user"], home, home, pauseOnRename(home, settings, "before"));
  try {
    await paused(revoke.child);
    const approval = launch(["approve", "scripts/use-only-toolfab-to-run/report"], home, home);
    await new Promise((resolve) => { setTimeout(resolve, 400); });
    revoke.child.kill("SIGCONT");
    const [a, b] = await Promise.all([revoke.result, approval.result]);
    expect(a.status, a.output).toBe(0);
    expect(b.status, b.output).toBe(0);
    expect(readFileSync(settings, "utf8")).toContain("Bash(toolfab run report:*)");
    expect(runCli(["verify"], opts).status).toBe(0);
  } finally { revoke.child.kill("SIGCONT"); }
});

it("takes over a stale settings lock before drafting", () => {
  const proj = newProj();
  const home = newHome();
  const lock = join(proj, ".claude/.toolfab.lock");
  const abandonedClaim = join(proj, ".claude/.toolfab.lock.claim-2147483647-00000000-0000-4000-8000-000000000000");
  writeFileSync(lock, JSON.stringify({ pid: 2147483647 }));
  writeFileSync(abandonedClaim, "");
  const result = runCli(["draft", "report"], { proj, home });
  expect(result.status, result.stderr).toBe(0);
  expect(existsSync(lock)).toBe(false);
  expect(existsSync(abandonedClaim)).toBe(false);
});

it.skipIf(process.platform === "win32")("does not remove a newly acquired lock during concurrent stale takeover", async () => {
  const proj = newProj();
  const home = newHome();
  const lock = join(proj, ".claude/.toolfab.lock");
  const firstPreload = join(proj, "pause-unlink.cjs");
  const secondPreload = join(proj, "pause-open.cjs");
  writeFileSync(lock, JSON.stringify({ pid: 2147483647 }));
  writeFileSync(firstPreload, `const fs = require('node:fs');\nconst { syncBuiltinESMExports } = require('node:module');\nconst unlink = fs.unlinkSync;\nlet once = true;\nfs.unlinkSync = function (path) { if (once && String(path) === process.env.LOCK_PATH) { once = false; fs.writeSync(1, 'PAUSED\\n'); process.kill(process.pid, 'SIGSTOP'); } return unlink(path); };\nsyncBuiltinESMExports();\n`);
  writeFileSync(secondPreload, `const fs = require('node:fs');\nconst { syncBuiltinESMExports } = require('node:module');\nconst open = fs.openSync;\nfs.openSync = function (path, flags, ...rest) { const fd = open(path, flags, ...rest); if (String(path) === process.env.LOCK_PATH && flags === 'wx') { fs.writeSync(1, 'PAUSED\\n'); process.kill(process.pid, 'SIGSTOP'); } return fd; };\nsyncBuiltinESMExports();\n`);
  const first = launch(["draft", "first"], proj, home, { NODE_OPTIONS: `--require=${firstPreload}`, LOCK_PATH: lock });
  let second: ReturnType<typeof launch> | undefined;
  try {
    await paused(first.child);
    second = launch(["draft", "second"], proj, home, { NODE_OPTIONS: `--require=${secondPreload}`, LOCK_PATH: lock });
    let secondPaused = false;
    const secondReady = paused(second.child).then(() => { secondPaused = true; });
    await new Promise((resolve) => { setTimeout(resolve, 400); });
    const acquiredWhileReaping = secondPaused;
    first.child.kill("SIGCONT");
    await secondReady;
    second.child.kill("SIGCONT");
    const [a, b] = await Promise.all([first.result, second.result]);
    expect(acquiredWhileReaping).toBe(false);
    expect(a.status, a.output).toBe(0);
    expect(b.status, b.output).toBe(0);
    const registry = readFileSync(join(proj, ".claude/toolfab/registry.json"), "utf8");
    expect(registry).toContain('"name": "first"');
    expect(registry).toContain('"name": "second"');
  } finally {
    first.child.kill("SIGCONT");
    second?.child.kill("SIGCONT");
  }
});

it("times out on a live settings lock while read-only checks remain available", () => {
  const proj = newProj();
  const home = newHome();
  const lock = join(proj, ".claude/.toolfab.lock");
  writeFileSync(lock, JSON.stringify({ pid: process.pid }));
  expect(runCli(["check", "git status"], { proj, home }).status).toBe(0);
  const result = runCli(["draft", "report"], { proj, home });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(lock);
  expect(existsSync(lock)).toBe(true);
});

it("waits for the settings lock before recovery", () => {
  const proj = newProj();
  const home = newHome();
  const lock = join(proj, ".claude/.toolfab.lock");
  const backupDir = join(proj, ".claude/.toolfab-settings-ABC123");
  mkdirSync(backupDir);
  writeFileSync(join(backupDir, "original"), '{"env":{"PROJECT":"daily"}}');
  writeFileSync(lock, JSON.stringify({ pid: process.pid }));
  const result = runCli(["check", "git status"], { proj, home });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(lock);
  expect(existsSync(join(backupDir, "original"))).toBe(true);
  expect(existsSync(join(proj, ".claude/settings.json"))).toBe(false);
});
