#!/usr/bin/env node

// plugins/toolfab/src/toolfab-session.ts
import { appendFileSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

// plugins/toolfab/src/input.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseRecord(text) {
  const value = JSON.parse(text);
  if (!isRecord(value)) throw new Error("Expected a JSON object");
  return value;
}

// plugins/toolfab/src/toolfab-session.ts
function shellQuote(value) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
function main() {
  if (process.env["CLAUDE_TOOLFAB_HOOK"] === "off") return;
  const envFile = process.env["CLAUDE_ENV_FILE"];
  if (!envFile) return;
  const input = parseRecord(readFileSync(0, "utf8"));
  const startingCwd = input["source"] === "startup" && typeof input["cwd"] === "string" ? input["cwd"] : "";
  const project = process.env["CLAUDE_PROJECT_DIR"] || startingCwd;
  const pluginRoot = process.env["CLAUDE_PLUGIN_ROOT"];
  const lines = [];
  if (project && isAbsolute(project) && !project.includes("\n")) {
    lines.push(`export TOOLFAB_PROJECT_DIR=${shellQuote(project)}`);
  }
  if (pluginRoot && isAbsolute(pluginRoot) && !pluginRoot.includes("\n")) {
    lines.push(`export PATH="$PATH":${shellQuote(join(pluginRoot, "bin"))}`);
  }
  if (lines.length > 0) appendFileSync(envFile, `${lines.join("\n")}
`);
}
try {
  main();
} catch {
}
