#!/usr/bin/env node

// plugins/toolfab/src/toolfab-inventory.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { resolve as resolve2 } from "node:path";

// plugins/toolfab/src/inherited-inventory.ts
import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

// plugins/toolfab/src/input.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseRecord(text) {
  const value = JSON.parse(text);
  if (!isRecord(value)) throw new Error("Expected a JSON object");
  return value;
}
function isArray(value) {
  return Array.isArray(value);
}
function parseInput(text) {
  const record = parseRecord(text);
  return { tool_name: record["tool_name"], hook_event_name: record["hook_event_name"], cwd: record["cwd"], ...isRecord(record["tool_input"]) ? { tool_input: record["tool_input"] } : {} };
}

// plugins/toolfab/src/inherited-inventory.ts
function readInventoryScope(root) {
  const path = join(root, ".claude", "toolfab", "registry.json");
  try {
    const data = parseRecord(readFileSync(path, "utf8"));
    if (!isArray(data["tools"])) throw new Error("invalid tools");
    const entries = [];
    for (const value of data["tools"]) {
      if (value === null) continue;
      if (!isRecord(value) || typeof value["name"] !== "string" || typeof value["path"] !== "string" || typeof value["status"] !== "string") throw new Error("invalid entry");
      entries.push({ name: value["name"], path: value["path"], status: value["status"], purpose: typeof value["purpose"] === "string" ? value["purpose"] : "", args: typeof value["args"] === "string" ? value["args"] : "", permissionRule: typeof value["permissionRule"] === "string" ? value["permissionRule"] : "" });
    }
    return { entries, warning: false, path };
  } catch (error) {
    const missing = isRecord(error) && error["code"] === "ENOENT";
    return { entries: [], warning: !missing, path };
  }
}
function sameRegistry(a, b) {
  try {
    const left = statSync(a);
    const right = statSync(b);
    return left.dev === right.dev && left.ino === right.ino;
  } catch {
    return resolve(a) === resolve(b);
  }
}

// plugins/toolfab/src/toolfab-inventory.ts
var OUTPUT_LIMIT = 8192;
function clean(value, limit) {
  return Array.from(value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, " ")).slice(0, limit).join("");
}
function warningPath(path) {
  const chars = Array.from(clean(path, 1e5));
  return chars.length <= 500 ? chars.join("") : `${chars.slice(0, 240).join("")}...${chars.slice(-257).join("")}`;
}
function invocation(entry, scope, home) {
  const byName = !process.argv.includes("--cursor") && !!process.env["CLAUDE_PROJECT_DIR"] && /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(entry.name) && entry.permissionRule === `Bash(toolfab run ${entry.name}:*)`;
  const path = byName ? `toolfab run ${entry.name}` : clean(scope === "user" ? resolve2(home, ".claude", "toolfab", entry.path) : entry.path, 500);
  const args = clean(entry.args, 160);
  return args.trim() ? `${path} ${args}` : path;
}
function output(text) {
  return process.argv.includes("--cursor") ? JSON.stringify({ additional_context: text }) : text;
}
function main() {
  if (process.env["CLAUDE_TOOLFAB_HOOK"] === "off") return;
  const input = parseInput(readFileSync2(0, "utf8"));
  if (input.hook_event_name !== void 0 && input.hook_event_name !== "SessionStart" && input.hook_event_name !== "sessionStart") return;
  const root = process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || (typeof input.cwd === "string" ? input.cwd : "") || process.cwd();
  const home = homedir();
  const user = readInventoryScope(home);
  const projectPath = `${root}/.claude/toolfab/registry.json`;
  const project = sameRegistry(projectPath, user.path) ? void 0 : readInventoryScope(root);
  const warnings = [project?.warning ? `Warning: project registry ${warningPath(project.path)} is unreadable or malformed.` : "", user.warning ? `Warning: user registry ${warningPath(user.path)} is unreadable or malformed.` : ""].filter(Boolean);
  const names = new Set(project?.entries.map((entry) => entry.name) ?? []);
  const entries = [...(project?.entries ?? []).map((entry) => ({ entry, scope: "project" })), ...user.entries.filter((entry) => !names.has(entry.name)).map((entry) => ({ entry, scope: "user" }))];
  const seen = /* @__PURE__ */ new Set();
  const lines = entries.filter(({ entry }) => {
    if (seen.has(entry.name)) return false;
    seen.add(entry.name);
    return entry.status === "approved";
  }).map(({ entry, scope }) => `${clean(entry.name, 120)} [${scope}] \u2014 ${clean(entry.purpose, 240)}; run: ${invocation(entry, scope, home)}`);
  if (warnings.length === 0 && lines.length === 0) return;
  const result = [...warnings, ...lines.length ? ["Toolfab inherited approved registry entries (status only; pins and permissions not verified):"] : []];
  const marker = "Inventory truncated; inspect registries for remaining entries.";
  for (const line of lines) {
    if (Buffer.byteLength(output([...result, line, marker].join("\n"))) > OUTPUT_LIMIT) {
      result.push(marker);
      break;
    }
    result.push(line);
  }
  process.stdout.write(output(result.join("\n")));
}
try {
  main();
} catch {
}
