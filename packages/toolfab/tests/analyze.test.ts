/**
 * `toolfab analyze` — deterministic mining of .claude/toolfab/history.jsonl
 * (docs/toolfab/cli-surface.md §Verbs: the CLI emits facts; the agent adds
 * rubric judgment). History contents are sensitive: raw commands must never be
 * reproduced — only normalized, secret-redacted shapes.
 */
import { copyFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CLI, cleanupTmpDirs, makeTmpDir, newHome, newProj, runCli, writeLive, writeProjectRegistry } from "./helpers.js";

afterAll(cleanupTmpDirs);

/** Deterministic history line (fixed timestamps — never Date.now()). */
function historyLine(command: string, exitCode = 0, ts = "2024-01-15T10:30:00Z"): string {
  return JSON.stringify({ ts, cwd: "/proj", command, exitCode });
}

function writeHistory(proj: string, lines: string[]): void {
  writeFileSync(join(proj, ".claude", "toolfab", "history.jsonl"), lines.join("\n") + "\n");
}

describe("toolfab analyze", () => {
  it("lists up to 20 uncovered watched candidates independently of the top clusters", () => {
    const proj = newProj();
    const commands = Array.from({ length: 26 }, (_, index) => `kubectl get pods --namespace service-${String.fromCharCode(97 + index)}`);
    const frequent = commands[25] ?? "";
    writeHistory(proj, [...commands].reverse().concat(frequent).map((command) => historyLine(command)));
    const result = runCli(["analyze"], { proj, home: newHome() });
    expect(result.status, result.stderr).toBe(0);
    const candidates = result.stdout.split("## Watched but uncovered")[1] ?? "";
    expect(candidates).toMatch(/26 cluster\(s\) match.*(?:showing|shown) 20/i);
    const items = candidates.split("\n").filter((line) => line.startsWith("- "));
    expect(items).toEqual([`- 2× \`${frequent}\``, ...commands.slice(0, 19).map((command) => `- 1× \`${command}\``)]);
  });

  it("keeps uncovered candidates visible when covered clusters fill the top table", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{ name: "show-ref", path: "scripts/agent-tools/show-ref", status: "approved", covers: ["git show"] }]);
    const commands = Array.from({ length: 20 }, (_, index) => `git show branch-${String.fromCharCode(97 + index)}`);
    writeHistory(proj, [...commands, ...commands, ...commands, "gh api rate_limit"].map((command) => historyLine(command)));
    const result = runCli(["analyze"], { proj, home: newHome() });
    expect(result.status, result.stderr).toBe(0);
    const [table, candidates] = result.stdout.split("## Watched but uncovered");
    expect(table).not.toContain("gh api rate_limit");
    expect(candidates ?? "").toContain("`gh api rate_limit`");
  });
  it("reports not-enough-signal when the log is missing", () => {
    const r = runCli(["analyze"], { proj: newProj(), home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("not enough signal");
  });

  it("reports not-enough-signal when the log is empty/unparseable", () => {
    const proj = newProj();
    writeFileSync(join(proj, ".claude", "toolfab", "history.jsonl"), "not json\n{{{\n");
    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("not enough signal");
  });

  it("clusters the same broad operation with different volatile args into one row", () => {
    const proj = newProj();
    writeHistory(proj, [
      historyLine("gh api repos/o/r/pulls/101/comments"),
      historyLine("gh api repos/o/r/pulls/202/comments"),
      historyLine("gh api repos/o/r/pulls/303/comments", 1),
    ]);
    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("| 3 | 1 |"); // one cluster: count 3, 1 failure
    expect(r.stdout).toContain("pulls/N/comments");
    expect(r.stdout).not.toContain("101"); // volatile args masked
  });

  it("marks watched commands and lists watched-but-uncovered candidates", () => {
    const proj = newProj();
    // `gh api` is on the shipped watchlist (watchlist-defaults.json).
    writeHistory(proj, [historyLine("gh api repos/o/r/pulls/1/comments")]);
    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.stdout).toContain("| yes |");
    expect(r.stdout).toContain("primary candidates for forging");
  });

  it("credits an approved tool whose covers pattern matches", () => {
    const proj = newProj();
    const sha = writeLive(proj, "gh-pr-comments", "#!/bin/bash\necho c\n");
    writeProjectRegistry(proj, [
      {
        name: "gh-pr-comments",
        path: "scripts/agent-tools/gh-pr-comments",
        status: "approved",
        approvedSha256: sha,
        covers: ["gh\\s+api\\b.*comments"],
      },
    ]);
    writeHistory(proj, [historyLine("gh api repos/o/r/pulls/1/comments")]);
    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.stdout).toContain("`gh-pr-comments`");
  });

  it("never reproduces secrets from the log (sensitive contents)", () => {
    const proj = newProj();
    const cmds = [
      'curl -H "Authorization: Bearer ghp_abcdef1234567890abcd" https://api.example.com/x',
      "deploy --token=supersecretvalue123 --env prod",
      "slack-post xoxb-12345678-abcdefghijklmnop",
    ];
    // Repeat so clusters clear the count>=3 bar even if each is its own shape.
    writeHistory(proj, [...cmds, ...cmds, ...cmds].map((c) => historyLine(c)));
    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain("ghp_abcdef1234567890abcd");
    expect(r.stdout).not.toContain("supersecretvalue123");
    expect(r.stdout).not.toContain("xoxb-12345678");
  });

  it("masks secret-valued environment assignments (unquoted env secrets leaked into relay output)", () => {
    const proj = newProj();
    const cmd = "AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY aws s3 ls";
    writeHistory(proj, [historyLine(cmd), historyLine(cmd), historyLine(cmd)]);
    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain("wJalrXUtnFEMI");
    expect(r.stdout).toContain("AWS_SECRET_ACCESS_KEY=<redacted>");
  });

  it("classifies against the bundled shipped defaults when no plugin dir is reachable (npm install had an empty watchlist)", () => {
    // Copy the bundle out of the repo entirely and run it with
    // CLAUDE_PLUGIN_ROOT unset — the argv-relative plugin lookup fails, so
    // only the build-time-bundled defaults can classify `gh api` as watched.
    const bindir = makeTmpDir("toolfab-npm-sim-");
    const bin = join(bindir, "toolfab.mjs");
    copyFileSync(CLI, bin);
    const proj = newProj();
    writeHistory(proj, [historyLine("gh api repos/o/r/pulls/1/comments")]);
    const home = newHome();
    const env: Record<string, string | undefined> = {
      ...process.env,
      CLAUDE_PROJECT_DIR: proj,
      HOME: home,
      USERPROFILE: home,
      XDG_CONFIG_HOME: "",
      APPDATA: "",
    };
    delete env["CLAUDE_PLUGIN_ROOT"];
    const r = spawnSync(process.execPath, [bin, "analyze"], { env, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("| yes |");
    expect(r.stdout).toContain("primary candidates for forging");
  });

  it("output is deterministic across runs (byte-identical)", () => {
    const proj = newProj();
    writeHistory(proj, [
      historyLine("gh api repos/o/r/pulls/1/comments"),
      historyLine("git status --porcelain"),
      historyLine("git status --porcelain"),
      historyLine("git status --porcelain"),
    ]);
    const home = newHome();
    const a = runCli(["analyze"], { proj, home });
    const b = runCli(["analyze"], { proj, home });
    expect(a.stdout).toBe(b.stdout);
  });

  it("ends with the facts/judgment split marker for the agent's rubric layer", () => {
    const proj = newProj();
    writeHistory(proj, [historyLine("git status")]);
    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.stdout).toContain("Rubric judgment");
    expect(r.stdout).toContain("authoring-checklist.md");
  });
});
