import { record as recordJson } from './json.js';
/** Hard-rename contract: only the new namespace participates in runtime state or installation. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

/** The old artifact fallback lets pre-rename tests expose semantic failures instead of module-not-found errors. */
const root = resolve(import.meta.dirname, "..");
const oldName = "tool" + "smith";
const plugin = join(root, "plugins", existsSync(join(root, "plugins", "toolfab")) ? "toolfab" : oldName);
const artifactName = existsSync(join(plugin, "scripts", "toolfab.mjs")) ? "toolfab" : oldName;
/** Every invocation gets a disposable home and project; installed user registries are never touched. */
const fixtures: string[] = [];
function fixture(): { project: string; home: string } {
  const base = mkdtempSync(join(tmpdir(), "toolfab-namespace-"));
  fixtures.push(base);
  const project = join(base, "project");
  const home = join(base, "home");
  for (const dir of [project, home]) mkdirSync(join(dir, ".claude"), { recursive: true });
  return { project, home };
}
/** Run an extracted executable with explicit state roots and optional hook payload. */
function run(file: string, args: string[], project: string, home: string, input?: string, extra: Record<string, string> = {}) {
  return spawnSync(file, args, {
    encoding: "utf8", ...(input === undefined ? {} : { input }),
    env: { ...process.env, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: "", APPDATA: "", CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_TOOLFAB_HOOK: "", ...extra },
  });
}
/** Flatten product files to detect residual installed identifiers, including generated adapters. */
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", "dist"].includes(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}
/**
 * The shipped plugin must not carry the old name, with one exception: the absolute link to the
 * one-time migration guide, whose file name necessarily contains it. Only that exact URL is exempt.
 */
const migrationGuideUrl = "https://github.com/mike-north/toolfab/blob/main/docs/migrating-from-" + oldName + ".md";
function withoutMigrationGuideLink(text: string): string { return text.replaceAll(migrationGuideUrl, ""); }
afterEach(() => { for (const path of fixtures.splice(0)) rmSync(path, { recursive: true, force: true }); });

describe("standalone hard namespace break", () => {
  it("advertises only the new command and help namespace", () => {
    const { project, home } = fixture();
    const result = run(process.execPath, [join(plugin, "scripts", `${artifactName}.mjs`), "--help"], project, home);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("toolfab approve");
    expect(result.stdout.toLowerCase()).not.toContain(oldName);
  });
  it.each([false, true])("does not consult an old registry (user scope: %s)", (user) => {
    const { project, home } = fixture();
    for (const dir of [project, home]) {
      mkdirSync(join(dir, ".claude", oldName));
      writeFileSync(join(dir, ".claude", oldName, "registry.json"), '{"version":1,"tools":[{"name":"OLD_SENTINEL","path":"x","status":"draft"}]}');
    }
    for (const dir of [join(project, ".claude", "toolfab"), join(home, ".config", "toolfab")]) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "registry.json"), '{"version":1,"tools":[]}');
    }
    const result = run(process.execPath, [join(plugin, "scripts", `${artifactName}.mjs`), user ? "verify" : "list", ...(user ? ["--user"] : [])], project, home);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("OLD_SENTINEL");
    if (!user) expect(result.stdout).toContain("toolfab");
  });
  it("logs only in the new project namespace, leaving old bytes unchanged", () => {
    const { project, home } = fixture();
    mkdirSync(join(project, ".claude", oldName));
    const oldLog = join(project, ".claude", oldName, "history.jsonl");
    writeFileSync(oldLog, "sentinel\n");
    const payload = JSON.stringify({ tool_name: "Bash", tool_input: { command: "echo namespace" }, tool_response: { exitCode: 0 } });
    const result = run("bash", [join(plugin, "scripts", `${artifactName}-log.sh`)], project, home, payload);
    expect(result.status).toBe(0);
    expect(readFileSync(oldLog, "utf8")).toBe("sentinel\n");
    expect(readFileSync(join(project, ".claude", "toolfab", "history.jsonl"), "utf8")).toContain("echo namespace");
  });
  it("never creates an old namespace when logging", () => {
    const { project, home } = fixture();
    run("bash", [join(plugin, "scripts", `${artifactName}-log.sh`)], project, home, JSON.stringify({ tool_name: "Bash", tool_input: { command: "true" } }));
    expect(existsSync(join(project, ".claude", oldName))).toBe(false);
    expect(existsSync(join(project, ".claude", "toolfab", "history.jsonl"))).toBe(true);
  });
  it("honors the new hook opt-out variable", () => {
    const { project, home } = fixture();
    run("bash", [join(plugin, "scripts", `${artifactName}-log.sh`)], project, home, JSON.stringify({ tool_name: "Bash" }), { CLAUDE_TOOLFAB_HOOK: "off" });
    expect(existsSync(join(project, ".claude", "toolfab"))).toBe(false);
    expect(existsSync(join(project, ".claude", oldName))).toBe(false);
  });
  it("ignores the old hook opt-out variable", () => {
    const { project, home } = fixture();
    run("bash", [join(plugin, "scripts", `${artifactName}-log.sh`)], project, home, JSON.stringify({ tool_name: "Bash" }), { [`CLAUDE_${oldName.toUpperCase()}_HOOK`]: "off" });
    expect(existsSync(join(project, ".claude", "toolfab", "history.jsonl"))).toBe(true);
  });
  it("ships one new package/bin identity and no old installed identifiers", () => {
    const manifest = recordJson(readFileSync(join(root, "packages", existsSync(join(root, "packages", "toolfab")) ? "toolfab" : oldName, "package.json"), "utf8"));
    expect(manifest['name']).toBe("toolfab");
    expect(manifest['bin']).toEqual({ toolfab: "dist/toolfab.mjs" });
    for (const path of files(plugin)) {
      expect(path.toLowerCase()).not.toContain(oldName);
      expect(withoutMigrationGuideLink(readFileSync(path, "utf8")).toLowerCase(), path).not.toContain(oldName);
    }
  });
  it("identifies toolprep as the future assessment owner in CLI feedback", () => {
    const { project, home } = fixture();
    const script = join(project, "draft.sh");
    writeFileSync(script, "#!/bin/bash\nprintf 'ok\\n'\n");
    const result = run(process.execPath, [join(plugin, "scripts", `${artifactName}.mjs`), "lint", script], project, home);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("toolprep");
    expect(result.stdout).toContain("Assessment stopgap");
  });
});

/** Architecture references marked as inherited so readers can distinguish them from the target product. */
const inheritedDocs = ["docs/concept.md", "docs/architecture.md"];

/** Check inline local Markdown links; directories are valid targets unless an anchor is supplied. */
function brokenLinks(source: string, markdown: string): string[] {
  const broken: string[] = [];
  for (const match of markdown.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const destination = match[1];
    if (!destination || /^(?:[a-z]+:|\/\/)/i.test(destination)) { continue; }
    const [name = "", anchor] = destination.split("#");
    const target = name ? resolve(source, "..", decodeURIComponent(name)) : source;
    if (!existsSync(target)) { broken.push(destination); continue; }
    if (anchor) {
      const stat = statSync(target);
      if (!stat.isFile()) { broken.push(destination); continue; }
      const headings = [...readFileSync(target, "utf8").matchAll(/^#{1,6}\s+(.+)$/gm)]
        .map((heading) => (heading[1] ?? "").toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-"));
      if (!headings.includes(decodeURIComponent(anchor))) broken.push(destination);
    }
  }
  return broken;
}

describe("plugin documentation", () => {
  it("detects a missing relative destination and anchor", () => {
    const { project } = fixture();
    const source = join(project, "example.md");
    writeFileSync(source, "# Present\n");
    expect(brokenLinks(source, "[missing](missing.md) [anchor](#absent) [present](#present)"))
      .toEqual(["missing.md", "#absent"]);
  });
  it.each(["README.md", ...inheritedDocs])("links %s to the current product references", (name) => {
    const path = join(plugin, name);
    expect(existsSync(path), name).toBe(true);
    if (!existsSync(path)) { return; }
    const content = readFileSync(path, "utf8");
    expect(brokenLinks(path, content)).toEqual([]);
    for (const text of ["product-principles.md", "integration-guide.md", "AGENTS.md#ecosystem-map"]) {
      expect(content.toLowerCase()).toContain(text.toLowerCase());
    }
    expect(content).not.toMatch(/(?<!product-)principles\.md/i);
    expect(withoutMigrationGuideLink(content).toLowerCase()).not.toContain(oldName);
  });
  it.each(inheritedDocs)("marks %s as inherited behavior", (name) => {
    const content = readFileSync(join(plugin, name), "utf8").toLowerCase();
    expect(content).toMatch(/inherited.behavior/);
    for (const text of ["invocation hooks", "replacement prefixes", "staged/live", "attest-it", "extraction debt"]) {
      expect(content).toContain(text);
    }
  });
  it("describes the local lifecycle users get from the plugin", () => {
    const readme = readFileSync(join(plugin, "README.md"), "utf8").replace(/\s+/g, " ");
    expect(readme).toMatch(/review a staged script and its replacement prefixes/i);
    expect(readme).toMatch(/approval promotes the script.*?SHA-256 pin.*?prefixes/i);
    expect(readme).toMatch(/hook denies matching shell commands and directs agents to the approved tool/i);
    expect(readme).toMatch(/revocation retires the entry and removes the live file, retaining any grant that another approved entry still uses/i);
    expect(readme).toMatch(/attest-it admission seal/i);
    expect(readme).not.toMatch(/extraction debt/i);
  });
  it("describes the grant installed by the approval walkthrough", () => {
    const readme = readFileSync(join(plugin, "README.md"), "utf8");
    const walkthrough = readme.split("4. **The user reviews the draft.**")[1]?.split("5. **")[0] ?? "";
    expect(walkthrough).toContain("`Bash(toolfab run <name>:*)`");
  });
  it.each(["skills/toolfab/SKILL.md", "docs/architecture.md", "commands/approve.md"])(
    "documents that %s installs the grant before publishing approval",
    (document) => {
      // Inline command examples can contain dots that do not end the sentence.
      const text = readFileSync(join(plugin, document), "utf8").replace(/`[^`\n]*`/g, "`code`").replace(/\s+/g, " ");
      expect(text).toMatch(/(?:install|add)(?:s)? [^.]*?grant[^.]*?publish(?:es)? [^.]*?pin/i);
    },
  );
  it.each([
    ["project", "Purpose-built project scripts live", "Under `<user-state-dir>/`", false],
    ["user", "Global scripts are approved", "## Escape hatch", true],
  ])("describes the %s approval handoff", (_scope, start, end, user) => {
    const readme = readFileSync(join(plugin, "README.md"), "utf8");
    const startIndex = readme.indexOf(start);
    const endIndex = readme.indexOf(end, startIndex);
    expect(startIndex).toBeGreaterThanOrEqual(0);
    expect(endIndex).toBeGreaterThan(startIndex);
    const passage = readme.slice(startIndex, endIndex).replace(/\s+/g, " ");
    expect(passage).toMatch(/\/toolfab:approve/);
    expect(passage).toMatch(/only[^.]*--dry-run/i);
    expect(passage).toMatch(/expanded[^.]*committing command[^.]*human[^.]*own terminal/i);
    expect(passage).toMatch(user ? /approve[^`]*--user[^`]*--dry-run/ : /approve[^`]*<path>[^`]*--dry-run/);
    expect(passage).toMatch(user ? /approve[^`]*--user`/ : /approve[^`]*<path>`/);
  });
  it("links both documents from the README and skill references", () => {
    for (const path of [join(plugin, "README.md"), join(plugin, "skills/toolfab/SKILL.md")]) {
      const content = readFileSync(path, "utf8");
      for (const name of ["concept.md", "architecture.md"]) {
        const links = content.split("\n").filter((line) => line.includes(name)).join("\n");
        expect(links).toMatch(new RegExp(`\\]\\([^)]*${name.replace(".", "\\.")}\\)`));
        expect(brokenLinks(path, links)).toEqual([]);
      }
    }
    expect(existsSync(join(plugin, "docs/principles.md"))).toBe(false);
  });
});
