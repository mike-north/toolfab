/**
 * Protects the plugin's skill entry point from competing command names.
 * Repository inventory can rule out local collisions; only a manual host check
 * can establish bare-name resolution in a user's installed plugin environment.
 */
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

/** The shipped inventory, rather than a synthetic name list, defines collisions. */
const PLUGIN = join(import.meta.dirname, "..", "plugins", "toolfab");
/** Disposable inventory copies let negative controls exercise the same guard. */
const fixtures: string[] = [];

/**
 * Keep both filename and declared name reserved: host precedence is uncertain,
 * so an override must not hide a collision under either naming convention.
 * This reads simple scalar name forms, not general YAML: a whitespace-separated
 * trailing comment is outside the name, while a hash inside quotes or without
 * separating whitespace is part of the name.
 */
function commandNames(file: string, text: string): string[] {
  const filename = basename(file, extname(file));
  if (extname(file) !== ".md") { return [filename]; }
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1] ?? "";
  const declared = /^name:[ \t]*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^'"\r\n]+?))(?:[ \t]+#[^\r\n]*)?[ \t]*\r?$/m.exec(frontmatter);
  const name = declared?.[1] ?? declared?.[2] ?? declared?.[3];
  return name === undefined ? [filename] : [filename, name.replace(/^toolfab:/, "")];
}

/** Reject competing command entries using the complete on-disk plugin inventory. */
function assertNoCommandSkillCollisions(plugin: string): void {
  const skills = readdirSync(join(plugin, "skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(plugin, "skills", entry.name, "SKILL.md")))
    .map((entry) => entry.name);
  for (const entry of readdirSync(join(plugin, "commands"), { withFileTypes: true })) {
    if (!entry.isFile() || ![".md", ".toml"].includes(extname(entry.name))) { continue; }
    const text = readFileSync(join(plugin, "commands", entry.name), "utf8");
    for (const name of commandNames(entry.name, text)) {
      if (skills.includes(name)) {
        throw new Error(`commands/${entry.name} collides with skill ${name}`);
      }
    }
  }
}

/** Clone real inventory so injected competitors cannot modify shipped files. */
function inventoryWithCommand(file: string, text: string): string {
  const fixture = mkdtempSync(join(tmpdir(), "toolfab-bare-entry-"));
  fixtures.push(fixture);
  cpSync(PLUGIN, fixture, { recursive: true });
  writeFileSync(join(fixture, "commands", file), text);
  return fixture;
}

/** Only the no-arguments section owns the bare entry routing contract. */
function noArgumentsSection(): string {
  const skill = readFileSync(join(PLUGIN, "skills", "toolfab", "SKILL.md"), "utf8");
  const section = /^## When invoked with no arguments\r?\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(skill)?.[1];
  if (section === undefined) { throw new Error("Missing no-arguments forge section"); }
  return section;
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) { rmSync(fixture, { recursive: true, force: true }); }
});

describe("bare /toolfab inventory", () => {
  it("ships no command file named after the toolfab skill", () => {
    for (const extension of ["md", "toml"]) {
      expect(existsSync(join(PLUGIN, "commands", `toolfab.${extension}`))).toBe(false);
    }
  });

  it("has no command filename or declared name competing with a shipped skill", () => {
    expect(() => { assertNoCommandSkillCollisions(PLUGIN); }).not.toThrow();
  });

  it.each([
    ["toolfab.md", "---\nname: toolfab:forge\n---\n"],
    ["toolfab.toml", 'description = "competitor"\n'],
    ["forge.md", "---\nname: toolfab\n---\n"],
    ["forge.md", "---\nname: toolfab:toolfab\n---\n"],
    ["forge.md", '---\nname: "toolfab:toolfab"\n---\n'],
    ["forge.md", "---\nname: 'toolfab:toolfab'\n---\n"],
    ["forge.md", "---\nname: toolfab:toolfab # collision\n---\n"],
    ["forge.md", '---\nname: "toolfab:toolfab" # collision\n---\n'],
    ["forge.md", "---\nname: 'toolfab:toolfab' # collision\n---\n"],
  ])("rejects competing inventory entry %s (%s)", (file, text) => {
    const plugin = inventoryWithCommand(file, text);
    expect(() => { assertNoCommandSkillCollisions(plugin); }).toThrow(`commands/${file} collides with skill toolfab`);
  });

  it.each([
    ["forge.md", '---\nname: "toolfab:forge"\n---\n'],
    ["forge.md", '---\nname: "toolfab:toolfab # literal" # comment\n---\n'],
    ["forge.md", "---\nname: 'toolfab:toolfab # literal' # comment\n---\n"],
    ["forge.md", "---\nname: toolfab:toolfab#literal\n---\n"],
    ["forge.md", "---\ndescription: No declared name\n---\n"],
    ["forge.md", "No frontmatter\nname: toolfab:toolfab\n"],
    ["forge.toml", 'description = "No name override"\n'],
  ])("accepts non-competing inventory entry %s (%s)", (file, text) => {
    expect(() => { assertNoCommandSkillCollisions(inventoryWithCommand(file, text)); }).not.toThrow();
  });
});

describe("bare /toolfab guidance", () => {
  it("advertises bare invocation in the skill description", () => {
    const skill = readFileSync(join(PLUGIN, "skills", "toolfab", "SKILL.md"), "utf8");
    const description = /^---\n[\s\S]*?description: >-\n([\s\S]*?)\n---/.exec(skill)?.[1];
    expect(description).toMatch(/invoked bare, as \/toolfab with no arguments/);
  });

  it("routes no-arguments invocation through the existing forge flow", () => {
    const section = noArgumentsSection();
    for (const pointer of ["tool-curator", "capability brief", "staging", "/toolfab:approve", "Before running a watched command", "references/authoring-checklist.md", "Forging a tool"]) {
      expect(section).toContain(pointer);
    }
  });

  it("requires one visible Nothing to forge reply and a useful next step", () => {
    const section = noArgumentsSection();
    expect(section).toContain("Nothing to forge");
    expect(section).toContain("one visible");
    expect(section).toContain("/toolfab:analyze");
  });

  it("leaves raw history access to the redacting reader", () => {
    const section = noArgumentsSection();
    expect(section).not.toMatch(/history\.jsonl/);
    expect(section).toContain("redacting reader");
  });
});
