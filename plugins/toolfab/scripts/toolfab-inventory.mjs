#!/usr/bin/env node

// plugins/toolfab/src/toolfab-inventory.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { join as join3 } from "node:path";

// packages/toolfab/src/lib/invocation-path.ts
function _needsInvocationPathQuoting(path) {
  return path.length === 0 || /[^A-Za-z0-9._/+-]/.test(path);
}
function _unsupportedInvocationPathNote(userScope) {
  const instruction = userScope ? "Move your toolfab state directory (XDG_CONFIG_HOME/APPDATA) to a path without spaces or shell metacharacters." : "Use a project tool path without spaces or shell metacharacters.";
  return `Toolfab can't check this location in a command yet. ${instruction}`;
}

// plugins/toolfab/src/inherited-inventory.ts
import { readFileSync } from "node:fs";
import { join as join2 } from "node:path";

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

// plugins/toolfab/src/user-state-dir.ts
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
var USER_LIVE_DIR = "use-only-toolfab-to-run";
function userStateDir(home, env, platform) {
  const path = platform === "win32" ? win32 : posix;
  const xdg = env["XDG_CONFIG_HOME"];
  const qualified = (value) => platform === "win32" ? /^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/.test(value) : path.isAbsolute(value);
  if (xdg && qualified(xdg)) return path.join(xdg, "toolfab");
  const appData = env["APPDATA"];
  if (platform === "win32" && appData && qualified(appData)) return path.join(appData, "toolfab");
  return path.join(home, ".config", "toolfab");
}
function resolveHome() {
  try {
    return homedir() || null;
  } catch {
    return null;
  }
}
function sameFile(a, b) {
  try {
    const left = statSync(a);
    const right = statSync(b);
    return left.dev === right.dev && left.ino === right.ino;
  } catch {
    return resolve(a) === resolve(b);
  }
}
function isLegacyUserRegistryPath(path) {
  return typeof path === "string" && path.trim().replace(/^\.\//, "").startsWith("tools/");
}
function isUserToolPath(rawPath) {
  if (typeof rawPath !== "string") return false;
  const path = rawPath.trim().replace(/^\.\//, "");
  if (!path.startsWith(`${USER_LIVE_DIR}/`) || !/^[A-Za-z0-9._/-]+$/.test(path)) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

// packages/toolfab/src/lib/run-rule.ts
import { posix as posix2 } from "node:path";

// packages/toolfab/src/lib/scope.ts
var SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;
function _normalizePath(rawPath) {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (trimmed.includes("\\")) return null;
  if (trimmed.startsWith("/")) return null;
  if (/^[A-Za-z]:/.test(trimmed)) return null;
  const stripped = trimmed.startsWith("./") ? trimmed.slice(2) : trimmed;
  if (!stripped || stripped.startsWith("/")) return null;
  if (!SAFE_PATH_CHARS.test(stripped)) return null;
  const segments = stripped.split("/");
  if (segments.some((seg) => seg === ".." || seg === "." || seg === "")) return null;
  return stripped;
}

// packages/toolfab/src/lib/run-rule.ts
var _TOOL_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
function _runRuleFor(name) {
  return `Bash(toolfab run ${name}:*)`;
}
function recordedApprovalName(tool) {
  if (typeof tool.approvedName === "string" && _TOOL_NAME.test(tool.approvedName)) return tool.approvedName;
  if (typeof tool.permissionRule === "string") {
    const name = /^Bash\(toolfab run ([^:]+):\*\)$/.exec(tool.permissionRule)?.[1];
    if (name && _TOOL_NAME.test(name) && _runRuleFor(name) === tool.permissionRule) return name;
    const path2 = /^Bash\((.+):\*\)$/.exec(tool.permissionRule)?.[1];
    if (path2 !== void 0) {
      const legacyName = posix2.basename(path2.replaceAll("\\", "/"));
      if (_TOOL_NAME.test(legacyName)) return legacyName;
    }
  }
  const path = _normalizePath(tool.path);
  if (path !== null) {
    const name = posix2.basename(path);
    if (_TOOL_NAME.test(name)) return name;
  }
  return null;
}
function _registeredToolName(tool) {
  return tool.status === "approved" ? recordedApprovalName(tool) ?? tool.name : tool.name;
}

// plugins/toolfab/src/inherited-inventory.ts
function readInventoryScope(stateDir, userScope = false) {
  const path = join2(stateDir, "registry.json");
  try {
    const data = parseRecord(readFileSync(path, "utf8"));
    if (!isArray(data["tools"])) throw new Error("invalid tools");
    const entries = [];
    for (const value of data["tools"]) {
      if (value === null) continue;
      if (!isRecord(value) || typeof value["name"] !== "string" || typeof value["path"] !== "string" || typeof value["status"] !== "string") throw new Error("invalid entry");
      const toolPath = value["path"];
      if (userScope && !isUserToolPath(toolPath)) continue;
      const identity = _registeredToolName({ name: value["name"], status: value["status"], approvedName: value["approvedName"], permissionRule: value["permissionRule"], path: value["path"] });
      const name = typeof identity === "string" ? identity : value["name"];
      entries.push({ name, path: userScope ? toolPath.trim() : toolPath, status: value["status"], purpose: typeof value["purpose"] === "string" ? value["purpose"] : "", args: typeof value["args"] === "string" ? value["args"] : "", permissionRule: typeof value["permissionRule"] === "string" ? value["permissionRule"] : "" });
    }
    return { entries, warning: false, path };
  } catch (error) {
    const missing = isRecord(error) && error["code"] === "ENOENT";
    return { entries: [], warning: !missing, path };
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
function invocation(entry, stateDir) {
  const directPath = stateDir ? join3(stateDir, entry.path) : entry.path;
  const validName = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(entry.name);
  const hostUsesRunRule = !process.argv.includes("--cursor") && !!process.env["CLAUDE_PROJECT_DIR"];
  const needsQuoting = _needsInvocationPathQuoting(directPath);
  const byName = hostUsesRunRule && validName && (entry.permissionRule === `Bash(toolfab run ${entry.name}:*)` || stateDir !== void 0 && needsQuoting);
  if (!byName && needsQuoting) return null;
  const path = byName ? `toolfab run ${entry.name}` : clean(directPath, 500);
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
  const home = resolveHome();
  const userDir = home ? userStateDir(home, process.env, process.platform) : null;
  const user = userDir ? readInventoryScope(userDir, true) : void 0;
  const projectDir = join3(root, ".claude", "toolfab");
  const homeProject = home !== null && sameFile(root, home);
  const project = user && sameFile(join3(projectDir, "registry.json"), user.path) ? void 0 : readInventoryScope(projectDir);
  const warnings = [project?.warning ? `Warning: project registry ${warningPath(project.path)} is unreadable or malformed.` : "", user?.warning ? `Warning: user registry ${warningPath(user.path)} is unreadable or malformed.` : ""].filter(Boolean);
  const projectEntries = (project?.entries ?? []).filter((entry) => !homeProject || !isLegacyUserRegistryPath(entry.path));
  const names = new Set(projectEntries.map((entry) => entry.name));
  const entries = [...projectEntries.map((entry) => ({ entry, scope: "project" })), ...(user?.entries ?? []).filter((entry) => !names.has(entry.name)).map((entry) => ({ entry, scope: "user" }))];
  const seen = /* @__PURE__ */ new Set();
  const lines = entries.flatMap(({ entry, scope }) => {
    if (seen.has(entry.name)) return [];
    seen.add(entry.name);
    if (entry.status !== "approved") return [];
    const userScope = scope === "user";
    const call = invocation(entry, userScope ? userDir ?? void 0 : void 0);
    const guidance = call === null ? _unsupportedInvocationPathNote(userScope) : `run: ${call}`;
    return [`${clean(entry.name, 120)} [${scope}] \u2014 ${clean(entry.purpose, 240)}; ${guidance}`];
  });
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
