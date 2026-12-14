#!/usr/bin/env node

// plugins/toolfab/src/toolfab-session.ts
import { appendFileSync, readFileSync } from "node:fs";
import { isAbsolute as isAbsolute2, join } from "node:path";

// plugins/toolfab/src/input.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseRecord(text) {
  const value = JSON.parse(text);
  if (!isRecord(value)) throw new Error("Expected a JSON object");
  return value;
}

// plugins/toolfab/src/session-project.ts
import { isAbsolute } from "node:path";
function sessionProject(input, env) {
  if (!env["CLAUDE_ENV_FILE"]) return null;
  const startingCwd = input.source === "startup" && typeof input.cwd === "string" ? input.cwd : "";
  const project = env["CLAUDE_PROJECT_DIR"] || startingCwd;
  return project && isAbsolute(project) && !project.includes("\n") ? project : null;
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
  const project = sessionProject(input, process.env);
  const pluginRoot = process.env["CLAUDE_PLUGIN_ROOT"];
  const lines = [];
  if (project) {
    lines.push(`export TOOLFAB_PROJECT_DIR=${shellQuote(project)}`);
  }
  if (pluginRoot && isAbsolute2(pluginRoot) && !pluginRoot.includes("\n")) {
    lines.push(`export PATH="$PATH":${shellQuote(join(pluginRoot, "bin"))}`);
  }
  if (lines.length > 0) appendFileSync(envFile, `${lines.join("\n")}
`);
}
try {
  main();
} catch {
}
