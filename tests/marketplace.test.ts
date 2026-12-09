/**
 * Marketplace manifests: every host that can install the plugin from this repository must
 * point at the same plugin directory, under the plugin's own name, and must take the plugin's
 * version from the plugin manifest rather than carrying a second copy that a release could leave stale.
 *
 * @see https://code.claude.com/docs/en/plugin-marketplaces
 * @see https://code.claude.com/docs/en/plugins/host-marketplace.md#release-a-new-version
 *   (Claude Code uses plugin.json's version when an entry sets one too, and `claude plugin validate`
 *   reports the mismatch)
 * @see https://developers.openai.com/codex/plugins/build (Codex marketplace: `.agents/plugins/marketplace.json`)
 * @see https://cursor.com/docs/plugins (Cursor marketplace: `.cursor-plugin/marketplace.json`)
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { record } from "./json.js";
import { _isArray } from "../packages/toolfab/src/lib/validation.js";

const root = resolve(import.meta.dirname, "..");
const pluginDir = "plugins/toolfab";

function readJson(path: string): Record<string, unknown> {
  return record(readFileSync(join(root, path), "utf8"));
}
function entries(path: string): Record<string, unknown>[] {
  const plugins = readJson(path)["plugins"];
  if (!_isArray(plugins)) throw new Error(`${path} has no plugins array`);
  return plugins.map((entry) => record(JSON.stringify(entry)));
}

/** Marketplace files per host, with the plugin manifest each host reads from the plugin directory. */
const hosts = [
  { host: "Claude Code", marketplace: ".claude-plugin/marketplace.json", manifest: ".claude-plugin/plugin.json" },
  { host: "Cursor", marketplace: ".cursor-plugin/marketplace.json", manifest: ".cursor-plugin/plugin.json" },
  { host: "Codex", marketplace: ".agents/plugins/marketplace.json", manifest: ".codex-plugin/plugin.json" },
  { host: "Open Plugins", marketplace: "marketplace.json", manifest: ".plugin/plugin.json" },
];

/** Codex nests the path as `{source: "local", path}`; the other hosts use a plain relative string. */
function sourcePath(entry: Record<string, unknown>): unknown {
  const source = entry["source"];
  return typeof source === "string" ? source : record(JSON.stringify(source))["path"];
}

describe.each(hosts)("$host marketplace", ({ marketplace, manifest }) => {
  it("names one marketplace, `toolfab`, listing exactly the toolfab plugin", () => {
    expect(readJson(marketplace)["name"]).toBe("toolfab");
    expect(entries(marketplace).map((entry) => entry["name"])).toEqual(["toolfab"]);
  });

  it("points at the plugin directory that holds this host's plugin manifest", () => {
    const [entry] = entries(marketplace);
    expect(entry).toBeDefined();
    expect(sourcePath(entry ?? {})).toBe(`./${pluginDir}`);
    expect(readJson(`${pluginDir}/${manifest}`)["name"]).toBe(entry?.["name"]);
  });

  it("carries no version of its own, so the plugin manifest is the single source", () => {
    for (const entry of entries(marketplace)) expect(entry).not.toHaveProperty("version");
  });
});

describe("plugin version source", () => {
  it("is recorded once in version.json and mirrored by every host plugin manifest", () => {
    const { version } = readJson(`${pluginDir}/version.json`);
    expect(typeof version).toBe("string");
    for (const { manifest } of hosts) expect(readJson(`${pluginDir}/${manifest}`)["version"]).toBe(version);
  });
});
