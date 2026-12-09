/** Interpreter selection must assess staged bytes without executing them. */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { _lintGate } from "../src/commands/lint.js";
import { cleanupTmpDirs, makeTmpDir, newDraftTool, newHome, newProj, runCli, writeProjectRegistry, writeStaged } from "./helpers.js";

afterAll(cleanupTmpDirs);

describe("interpreter-aware proposal gate", () => {
  it("checks the captured bytes even when the display path contains different bytes", () => {
    const dir = makeTmpDir("toolfab-captured-");
    const path = join(dir, "draft");
    writeFileSync(path, "#!/usr/bin/env node\nconst x = ;\n");
    const valid = Buffer.from("#!/usr/bin/env node\nimport fs from 'node:fs';\n");
    const invalid = Buffer.from("#!/usr/bin/env node\nconst x = ;\n");
    expect(_lintGate(valid, path).errors).toEqual([]);
    writeFileSync(path, valid);
    expect(_lintGate(invalid, path).errors.map((finding) => finding.rule)).toContain("node-syntax");
  });

  it.each(["#!/usr/bin/env node", "#!/usr/bin/node"])("accepts a valid Node module with %s without executing it", (shebang) => {
    const dir = makeTmpDir("toolfab-node-gate-");
    const marker = join(dir, "executed");
    const file = join(dir, "draft");
    writeFileSync(file, `${shebang}\nimport { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, 'executed');\n`);
    const result = runCli(["lint", file], { proj: newProj(), home: newHome() });
    expect(existsSync(marker)).toBe(false);
    expect(result.stdout).not.toContain("bash-syntax");
    expect(result.status).toBe(0);
  });

  it.each([
    ["ordinary CommonJS", "const fs = require('node:fs');\nmodule.exports = fs;\n", 0],
    ["mixed module syntax and top-level return", "import fs from 'node:fs';\nreturn;\n", 1],
    ["CommonJS-only top-level return", "return;\n", 1],
  ])("checks %s using the single module grammar", (_name, body, status) => {
    const dir = makeTmpDir("toolfab-node-format-");
    const file = join(dir, "draft");
    writeFileSync(file, `#!/usr/bin/env node\n${body}`);
    const result = runCli(["lint", file], { proj: newProj(), home: newHome() });
    expect(result.status).toBe(status);
    if (status !== 0) expect(result.stdout).toContain("node-syntax");
  });

  it.each(["#!/usr/bin/env python3", "#!/usr/bin/env nodejs", "#!/bin/bash node", "#!/usr/bin/env -S node", "#!/bin/sh", "#!/usr/bin/node --help"])('refuses unsupported shebang %s by name', (shebang) => {
    const dir = makeTmpDir("toolfab-interpreter-");
    const file = join(dir, "draft");
    writeFileSync(file, `${shebang}\necho safe\n`);
    const result = runCli(["lint", file], { proj: newProj(), home: newHome() });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(shebang);
  });

  it("keeps shared secret flag warnings for Node drafts", () => {
    const dir = makeTmpDir("toolfab-node-shared-");
    const file = join(dir, "draft");
    writeFileSync(file, "#!/usr/bin/env node\nconst flag = '--token abc';\n");
    const result = runCli(["lint", file], { proj: newProj(), home: newHome() });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("no-secret-flags");
  });

  it("previews a valid staged Node draft without executing or promoting it", () => {
    const proj = newProj();
    const home = newHome();
    const marker = join(proj, "executed");
    const draft = `#!/usr/bin/env node\nimport { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, 'bad');\n`;
    writeStaged(proj, "node-tool", draft);
    writeProjectRegistry(proj, [newDraftTool("node-tool")]);
    const registry = join(proj, ".claude", "toolfab", "registry.json");
    const before = readFileSync(registry, "utf8");
    const result = runCli(["approve", "scripts/agent-tools/node-tool", "--dry-run"], { proj, home });
    expect(result.status).toBe(0);
    expect(existsSync(marker)).toBe(false);
    expect(readFileSync(registry, "utf8")).toBe(before);
    expect(existsSync(join(proj, "scripts", "agent-tools", "node-tool"))).toBe(false);
    expect(readFileSync(join(proj, ".claude", "toolfab", "staging", "node-tool"), "utf8")).toBe(draft);
  });

  it.skipIf(spawnSync("shellcheck", ["--version"], { stdio: "ignore" }).status !== 0)("retains ShellCheck errors and advisory warnings for Bash", () => {
    const dir = makeTmpDir("toolfab-shellcheck-");
    const file = join(dir, "draft");
    writeFileSync(file, '#!/bin/bash\nif [ "$x" == ]; then echo hi; fi\n');
    const error = runCli(["lint", file], { proj: newProj(), home: newHome() });
    expect(error.status).toBe(1);
    expect(error.stdout).toContain("error   shellcheck");
    writeFileSync(file, '#!/bin/bash\necho "$foo"\n');
    const warning = runCli(["lint", file], { proj: newProj(), home: newHome() });
    expect(warning.status).toBe(0);
    expect(warning.stdout).toContain("warning shellcheck");
  });

  it("rejects malformed Node syntax before either approval mode writes anything", () => {
    const proj = newProj();
    const home = newHome();
    const draft = "#!/usr/bin/env node\nimport { broken from 'node:fs';\n";
    writeStaged(proj, "node-tool", draft);
    writeProjectRegistry(proj, [newDraftTool("node-tool")]);
    const registry = join(proj, ".claude", "toolfab", "registry.json");
    const before = readFileSync(registry, "utf8");
    const lint = runCli(["lint", join(proj, ".claude", "toolfab", "staging", "node-tool")], { proj, home });
    const preview = runCli(["approve", "scripts/agent-tools/node-tool", "--dry-run"], { proj, home });
    const approval = runCli(["approve", "scripts/agent-tools/node-tool"], { proj, home });
    expect.soft(lint.status).toBe(1);
    expect.soft(lint.stdout).not.toContain("bash-syntax");
    expect.soft(preview.status).not.toBe(0);
    expect.soft(approval.status).not.toBe(0);
    expect.soft(readFileSync(registry, "utf8")).toBe(before);
    expect.soft(existsSync(join(proj, "scripts", "agent-tools", "node-tool"))).toBe(false);
    expect.soft(existsSync(join(proj, ".claude", "settings.json"))).toBe(false);
    const staged = join(proj, ".claude", "toolfab", "staging", "node-tool");
    expect.soft(existsSync(staged)).toBe(true);
    if (existsSync(staged)) expect.soft(readFileSync(staged, "utf8")).toBe(draft);
  });

  it.each(["#!/bin/bash", "#!/usr/bin/env bash"])("retains Bash syntax checking for %s", (shebang) => {
    const dir = makeTmpDir("toolfab-bash-gate-");
    const file = join(dir, "draft");
    writeFileSync(file, `${shebang}\nif then\n`);
    const result = runCli(["lint", file], { proj: newProj(), home: newHome() });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("bash-syntax");
  });
});

describe("a byte order mark before the shebang", () => {
  it("is refused, since the first line a reviewer sees would not be how the bytes run", () => {
    const result = _lintGate(Buffer.from("\uFEFF#!/usr/bin/env node\nconsole.log(1);\n"), "draft");
    expect(result.errors.map((finding) => finding.rule)).toContain("shebang");
  });
});
