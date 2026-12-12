/**
 * `toolfab analyze` — deterministic mining of .claude/toolfab/history.jsonl
 * (docs/toolfab/cli-surface.md §Verbs: the CLI emits facts; the agent adds
 * rubric judgment). History contents are sensitive: raw commands must never be
 * reproduced — only normalized, secret-redacted shapes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanupTmpDirs, newHome, newProj, runCli, writeLive, writeProjectRegistry } from "./helpers.js";

afterAll(cleanupTmpDirs);

/** Deterministic history line with a working directory for resolving the recorded invocation. */
function historyLine(command: string, exitCode = 0, cwd = "/proj"): string {
  return JSON.stringify({ ts: "2024-01-15T10:30:00Z", cwd, command, exitCode });
}

function writeHistory(proj: string, lines: string[]): void {
  writeFileSync(join(proj, ".claude", "toolfab", "history.jsonl"), lines.join("\n") + "\n");
}

describe("toolfab analyze", () => {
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

  it("credits an approved tool whose replacement prefix matches", () => {
    const proj = newProj();
    const sha = writeLive(proj, "gh-pr-comments", "#!/bin/bash\necho c\n");
    writeProjectRegistry(proj, [
      {
        name: "gh-pr-comments",
        path: "scripts/agent-tools/gh-pr-comments",
        status: "approved",
        approvedSha256: sha,
        replaces: ["gh api repos/*/pulls/*/comments"],
      },
    ]);
    writeHistory(proj, [historyLine("gh api repos/o/r/pulls/1/comments")]);
    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.stdout).toContain("`gh-pr-comments`");
    const candidates = r.stdout.split("## Watched but uncovered")[1] ?? "";
    expect(candidates).toContain("No watched clusters");
    expect(candidates).not.toContain("pulls/");
  });

  it("credits a runtime argument against an embedded wildcard and still checks literal paths", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{
      name: "stage-source", path: "scripts/agent-tools/stage-source", status: "approved", replaces: ["git add src/*.ts"],
    }]);
    writeHistory(proj, [
      historyLine("git add src/*.ts"), historyLine("git add src/one.ts"), historyLine("git add docs/one.ts"),
      historyLine("git add docs/*.ts"), historyLine("git add src/*.tsx"),
    ]);
    const result = runCli(["analyze"], { proj, home: newHome() });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("2 invocation(s) with an approved replacement");
    expect(result.stdout).toContain("`git add src/*.ts`");
    expect(result.stdout).not.toContain("`git add docs/one.ts`");
    expect(result.stdout).not.toContain("`git add docs/*.ts`");
    expect(result.stdout).not.toContain("`git add src/*.tsx`");
  });

  it("excludes approved scripts and CLI calls using the recorded working directory", () => {
    const proj = newProj();
    const sha = writeLive(proj, "report", "#!/bin/bash\nprintf 'report\\n'\n");
    const legacySha = writeLive(proj, "legacy", "#!/bin/bash\nprintf 'legacy\\n'\n");
    writeProjectRegistry(proj, [
      {
        name: "report", path: "scripts/agent-tools/report", status: "approved", approvedSha256: sha,
        replaces: ["bash *", "toolfab run report"],
      },
      { name: "legacy", path: "scripts/agent-tools/legacy", status: "approved", approvedSha256: legacySha },
    ]);
    writeHistory(proj, [
      historyLine("bash scripts/agent-tools/report", 0, proj),
      historyLine("bash ./report", 0, join(proj, "scripts", "agent-tools")),
      historyLine("bash scripts/agent-tools/legacy", 0, proj),
      historyLine("toolfab run report", 0, proj),
      historyLine("bash scripts/ordinary/report", 0, proj),
    ]);
    const result = runCli(["analyze"], { proj, home: newHome() });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("1 invocation(s) with an approved replacement");
    expect(result.stdout).toContain("`bash scripts/ordinary/report`");
    expect(result.stdout).not.toContain("`bash ./report`");
  });

  it("reports a single watched GitHub CLI API call without a replacement as a forge candidate", () => {
    const proj = newProj();
    writeHistory(proj, [historyLine("gh api user")]);

    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/## Watched but uncovered[\s\S]*`gh api user`/);
  });

  it("reports uncovered candidates even when replaced shapes fill the top-20 table", () => {
    const proj = newProj();
    writeProjectRegistry(proj, [{
      name: "show-ref", path: "scripts/agent-tools/show-ref", status: "approved", replaces: ["git show"],
    }]);
    const commands = Array.from({ length: 20 }, (_, index) => `git show branch-${String.fromCharCode(97 + index)}`);
    writeHistory(proj, [...commands, ...commands, "gh api rate_limit"].map((command) => historyLine(command)));

    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("Command clusters (top 20");
    const [table, candidates] = r.stdout.split("## Watched but uncovered");
    expect(table).not.toContain("gh api rate_limit");
    expect(candidates ?? "").toContain("`gh api rate_limit`");
  });

  it("reports at most 20 uncovered candidates in frequency and signature order", () => {
    const proj = newProj();
    const commands = Array.from({ length: 26 }, (_, index) => `kubectl get pods --namespace service-${String.fromCharCode(97 + index)}`);
    const frequent = "kubectl get pods --namespace service-z";
    const reverseOrder = [...commands].reverse();
    writeHistory(proj, [...reverseOrder, frequent].map((command) => historyLine(command)));

    const r = runCli(["analyze"], { proj, home: newHome() });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("27 watched invocation(s)");
    const candidates = r.stdout.split("## Watched but uncovered")[1] ?? "";
    const items = candidates.split("\n").filter((line) => line.startsWith("- "));
    expect(items).toEqual([`- 2× \`${frequent}\``, ...commands.slice(0, 19).map((command) => `- 1× \`${command}\``)]);
  });

  it("honors user and project watchlist layers for mining", () => {
    const proj = newProj();
    const home = newHome();
    const configDir = join(home, ".config", "toolfab");
    mkdirSync(configDir, { recursive: true });
    writeFileSync(join(configDir, "config.json"), JSON.stringify({
      watchlist: { add: ["^git status$", "^git log$"] },
    }));
    writeFileSync(join(proj, ".claude", "toolfab", "config.json"), JSON.stringify({
      watchlist: { remove: ["^git status$"], add: ["^git diff$"] },
    }));
    writeHistory(proj, ["git status", "git log", "git diff"].map((command) => historyLine(command)));

    const r = runCli(["analyze"], { proj, home });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).not.toContain("`git status`");
    const candidates = r.stdout.split("## Watched but uncovered")[1] ?? "";
    expect(candidates).toContain("`git diff`");
    expect(candidates).toContain("`git log`");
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
