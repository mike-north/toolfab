#!/usr/bin/env node

// plugins/toolfab/src/toolfab-session.ts
import { appendFileSync, readFileSync } from "node:fs";
import { isAbsolute } from "node:path";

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
  if (!project || !isAbsolute(project) || project.includes("\n")) return;
  appendFileSync(envFile, `export TOOLFAB_PROJECT_DIR=${shellQuote(project)}
`);
}
try {
  main();
} catch {
}
