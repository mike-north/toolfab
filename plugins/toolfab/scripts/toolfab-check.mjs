#!/usr/bin/env node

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
function isTool(value) {
  return isRecord(value) && typeof value["path"] === "string";
}
function metadataText(value) {
  return String(value);
}

// plugins/toolfab/src/toolfab-check.ts
import { readFileSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, isAbsolute, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
var SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
var DEFAULT_WATCHLIST_PATH = join(
  SCRIPT_DIR,
  "..",
  "skills",
  "toolfab",
  "references",
  "watchlist-defaults.json"
);
function main() {
  if (process.env["CLAUDE_TOOLFAB_HOOK"] === "off") return;
  let input;
  try {
    input = parseInput(readFileSync(0, "utf8"));
  } catch {
    return;
  }
  if (input.tool_name !== "Bash" && input.tool_name !== "Shell") return;
  const evt = input.hook_event_name;
  if (evt && evt !== "PreToolUse" && evt !== "preToolUse") return;
  const isCursor = input.tool_name === "Shell";
  const command = input.tool_input?.["command"];
  if (typeof command !== "string" || !command.trim()) return;
  if (invokesToolfabRun(command) && !runsToolfabRunAlone(command)) {
    deny(
      "Run `toolfab run <name> [args]` as a command on its own; piping its output or redirecting it is fine. Nothing may come before it in the same command (no `cd`, `;`, `&&`, variable assignment, `env`, `eval` or subshell), and `--project` is not for agents. toolfab run always uses this session's project, whatever the current folder, so there is nothing to set up first. If this command only mentions toolfab in text, such as a multi-line commit message, write that text to a file and pass the file.",
      isCursor
    );
    return;
  }
  if (invokesCommittingPromotion(command)) {
    deny(
      "Promotion and retirement are human acts, run in the human's own terminal \u2014 never by an agent. Preview with `--dry-run`, then print the exact command and ask the user to run it themselves. See `/toolfab:approve`.",
      isCursor
    );
    return;
  }
  const root = projectRoot(input);
  const home = resolveHome();
  const userToolsDir = home ? join(home, ".claude", "toolfab") : null;
  const userRegistryPath = userToolsDir ? join(userToolsDir, "registry.json") : null;
  const projectRegistryPath = join(root, ".claude", "toolfab", "registry.json");
  const projectIsUserRegistry = userRegistryPath !== null && sameFile(projectRegistryPath, userRegistryPath);
  const registry = projectIsUserRegistry ? null : readJson(projectRegistryPath);
  const projectTools = (isArray(registry?.["tools"]) ? registry["tools"] : []).filter(isTool);
  const projectNames = new Set(projectTools.filter((t) => typeof t.path === "string").map((t) => t.name));
  const userRegistry = userToolsDir ? readJson(userRegistryPath) : null;
  const rawUserTools = (isArray(userRegistry?.["tools"]) ? userRegistry["tools"] : []).filter(isTool);
  const userTools = rawUserTools.filter((t) => typeof t.path === "string" && isUserToolPath(t.path)).filter((t) => !projectNames.has(t.name)).map((t) => ({ ...t, _scope: "user", _root: userToolsDir ?? root }));
  const tools = [...projectTools.map((t) => ({ ...t, _scope: "project", _root: root })), ...userTools];
  const invoked = tools.find((t) => typeof t.path === "string" && invokesTool(command, t));
  if (invoked) {
    const denial = hashDenial(invoked);
    if (denial) deny(denial, isCursor);
    return;
  }
  const projectConfigPath = join(root, ".claude", "toolfab", "config.json");
  const userConfigPath = userToolsDir ? join(userToolsDir, "config.json") : null;
  const projectIsUserConfig = userConfigPath !== null && sameFile(projectConfigPath, userConfigPath);
  const userConfig = !projectIsUserConfig && userConfigPath ? readJson(userConfigPath) : null;
  const projectConfig = readJson(projectConfigPath);
  const watchlist = effectiveWatchlist(userConfig, projectConfig);
  if (!watchlist.some((re) => safeTest(re, command))) return;
  for (const tool of tools) {
    if (tool.status !== "approved") continue;
    const covers = isArray(tool.covers) ? tool.covers : [];
    const hit = covers.some((entry) => {
      const pattern = coverPattern(entry);
      return typeof pattern === "string" && safeTest(toRegExp(pattern), command);
    });
    if (!hit) continue;
    const call = `${displayPath(tool)}${typeof tool.args === "string" && tool.args ? " " + tool.args : ""}`;
    deny(
      `A purpose-built, pre-approved tool already covers this. Run \`${call}\` (the approved \`${metadataText(tool.name)}\` tool) instead of a one-off command \u2014 ${metadataText(tool.purpose || "see the registry")}. It exists precisely so this narrow operation is allowlisted while the broad command stays gated. If it genuinely does not fit, tell the user why and ask them to run the raw command.`,
      isCursor
    );
    return;
  }
}
var TOOLFAB_TOKEN = /^(?:\S*\/)?toolfab(?:\.mjs)?$/;
function shellWords(command) {
  if (/\$'|\$\{/.test(command)) return null;
  let out = "";
  let i = 0;
  while (i < command.length) {
    const c = command[i] ?? "";
    if (c === "\\") {
      out += command[i + 1] ?? "";
      i += 2;
    } else if (c === "'" || c === '"') {
      let span = "";
      let j = i + 1;
      while (j < command.length && command[j] !== c) {
        if (c === '"' && command[j] === "\\") {
          span += command[j + 1] ?? "";
          j += 2;
        } else {
          span += command[j] ?? "";
          j += 1;
        }
      }
      if (j >= command.length) return null;
      if (span.includes("\n") || c === '"' && (span.includes("$(") || span.includes("`"))) return null;
      out += /[\s;&|!`<>()]/.test(span) ? "_" : span;
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}
var COMMAND_BREAK = /[\n;&|()`{}!]|\$\(/;
var RUNS_NEXT = /* @__PURE__ */ new Set([
  "if",
  "then",
  "do",
  "else",
  "elif",
  "while",
  "until",
  "env",
  "sudo",
  "doas",
  "nohup",
  "time",
  "nice",
  "timeout",
  "xargs",
  "command",
  "exec",
  "builtin",
  "eval",
  "stdbuf",
  "npx",
  "bunx",
  "node",
  "pnpm",
  "npm",
  "yarn",
  "bun"
]);
var SELECTORS = {
  pnpm: /* @__PURE__ */ new Set(["--filter", "-F", "--dir", "-C"]),
  npm: /* @__PURE__ */ new Set(["--prefix", "-w", "--workspace"]),
  yarn: /* @__PURE__ */ new Set(["--cwd", "workspace"]),
  bun: /* @__PURE__ */ new Set(["--filter", "-F", "--cwd"])
};
var ASSIGNMENT = /^[A-Za-z_]\w*=/;
function programName(word) {
  return word.slice(word.lastIndexOf("/") + 1);
}
function commandWords(text) {
  return text.split(COMMAND_BREAK).map((part) => part.split(/[ \t]+/).filter(Boolean));
}
function isSelectorArgument(words, at) {
  let i = 0;
  while (i < at && ASSIGNMENT.test(words[i] ?? "")) i += 1;
  const program = words[i] ?? "";
  if (program.includes("=")) return false;
  const selectors = SELECTORS[programName(program)];
  if (!selectors) return false;
  for (i += 1; i < at; ) {
    const word = words[i] ?? "";
    if (selectors.has(word)) {
      if (i + 1 === at) return true;
      i += 2;
    } else if (word.startsWith("-")) {
      i += 1;
    } else {
      return false;
    }
  }
  return false;
}
function inCommandPosition(words, at) {
  for (let i = 0; i < at; i += 1) {
    const word = words[i] ?? "";
    if (RUNS_NEXT.has(programName(word))) return true;
    if (ASSIGNMENT.test(word) || word === "_" || /^\d*[<>]/.test(word)) {
      if (/^\d*[<>]+[&|]?$/.test(word)) i += 1;
      continue;
    }
    return false;
  }
  return true;
}
var CLI_WORD = /^(?:.*\/)?toolfab(?:\.mjs)?$/;
function invokesToolfabRun(command) {
  const words = shellWords(command);
  const raw = words === null;
  for (const spelled of commandWords(words ?? command)) {
    const simple = raw ? spelled.map((word) => word.replace(/["'\\]/g, "")) : spelled;
    for (let at = 0; at < simple.length - 1; at += 1) {
      if (!CLI_WORD.test(simple[at] ?? "") || isSelectorArgument(simple, at)) continue;
      const next = simple[at + 1] ?? "";
      if (next === "run") return true;
      if (!raw) continue;
      if (next.endsWith("run")) return true;
      if (/["'$\\]/.test(spelled[at + 1] ?? "") && inCommandPosition(simple, at)) return true;
    }
  }
  return false;
}
function runsToolfabRunAlone(command) {
  const words = shellWords(command);
  if (words === null || /[\n\r]/.test(words)) return false;
  const text = words.replace(/(?<!\d)\d*>&\d+-?/g, " ").replace(/&>>?/g, ">");
  if (/[;`&!]|\|\||\$\(|<\(|>\(/.test(text)) return false;
  for (const segment of text.split("|")) {
    if (!invokesToolfabRun(segment)) continue;
    const tokens = segment.trim().split(/\s+/);
    const at = /^(?:\S*\/)?node$/.test(tokens[0] ?? "") ? 1 : 0;
    if (!TOOLFAB_TOKEN.test(tokens[at] ?? "") || tokens[at + 1] !== "run") return false;
    if (tokens[at + 2] === "--project" || tokens[at + 2]?.startsWith("--project=")) return false;
  }
  return true;
}
function resolveHome() {
  try {
    const h = homedir();
    return typeof h === "string" && h ? h : null;
  } catch {
    return null;
  }
}
function sameFile(a, b) {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return resolve(a) === resolve(b);
  }
}
var SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;
function isUserToolPath(rawPath) {
  if (typeof rawPath !== "string") return false;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes("\\") || trimmed.startsWith("/")) return false;
  if (/^[A-Za-z]:/.test(trimmed)) return false;
  const stripped = trimmed.startsWith("./") ? trimmed.slice(2) : trimmed;
  if (!stripped || stripped.startsWith("/") || !SAFE_PATH_CHARS.test(stripped)) return false;
  const segments = stripped.split("/");
  if (segments.some((seg) => seg === ".." || seg === "." || seg === "")) return false;
  return segments[0] === "tools";
}
function displayPath(tool) {
  if (tool._scope === "user" && tool._root) return join(tool._root, tool.path);
  return projectRulePath(tool.path);
}
function projectRulePath(path) {
  if (!path.startsWith("./")) return path;
  const rest = path.slice(2);
  return rest.includes("/") && !rest.startsWith("/") ? rest : path;
}
function invokesTool(command, tool) {
  const base = basename(tool.path);
  const names = /* @__PURE__ */ new Set([tool.path, base]);
  if (typeof tool.name === "string") names.add(tool.name);
  if (tool._scope === "user" && tool._root) {
    names.add(join(tool._root, tool.path));
    names.add(`~/.claude/toolfab/${tool.path}`);
    names.add(`$HOME/.claude/toolfab/${tool.path}`);
  }
  return commandSegments(command).some((seg) => {
    const exec = firstExecutable(seg);
    if (!exec) return false;
    const norm = exec.replace(/^\.\//, "");
    return names.has(exec) || names.has(norm) || basename(norm) === base;
  });
}
function commandSegments(command) {
  return command.split(/\|\||&&|[|;&\n]/);
}
var WRAPPER_ARG_FLAGS = {
  sudo: /* @__PURE__ */ new Set(["-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U", "--user", "--group", "--host", "--prompt", "--chdir", "--role", "--type", "--other-user"]),
  env: /* @__PURE__ */ new Set(["-u", "-C", "-S", "--unset", "--chdir", "--split-string", "--block-signal", "--default-signal", "--ignore-signal"]),
  time: /* @__PURE__ */ new Set(["-o", "-f", "--output", "--format"])
};
function invokesCommittingPromotion(command) {
  const unquote = (t) => t.replace(/^['"]|['"]$/g, "");
  const isLegacyPath = (t) => /(^|\/)toolfab-approve\.mjs$/.test(unquote(t));
  const isCliPath = (t) => /(^|\/)toolfab(\.mjs)?$/.test(unquote(t));
  for (const segment of commandSegments(command)) {
    const exe = firstExecutable(segment);
    if (!exe) continue;
    const tokens = segment.trim().split(/\s+/).filter(Boolean).map(unquote);
    let scriptIdx = tokens.indexOf(unquote(exe));
    if (/^node(js)?$/.test(unquote(exe))) {
      let found = -1;
      for (let i = scriptIdx + 1; i < tokens.length; i++) {
        if (tokens[i]?.startsWith("-")) continue;
        found = i;
        break;
      }
      if (found === -1) continue;
      scriptIdx = found;
    }
    const script = tokens[scriptIdx];
    if (script === void 0) continue;
    if (isLegacyPath(script)) {
      if (!/--dry-run\b|--verify\b|--help\b|(^|\s)-h(\s|$)/.test(segment)) return true;
      continue;
    }
    if (isCliPath(script)) {
      let verb = null;
      for (let i = scriptIdx + 1; i < tokens.length; i++) {
        if (tokens[i]?.startsWith("-")) continue;
        verb = tokens[i];
        break;
      }
      if ((verb === "approve" || verb === "revoke") && !/--dry-run\b|--help\b|(^|\s)-h(\s|$)/.test(segment)) return true;
    }
  }
  return false;
}
var WRAPPERS = /* @__PURE__ */ new Set(["bash", "sh", "env", "command", "exec", "sudo", "nohup", "time"]);
function firstExecutable(segment) {
  const tokens = segment.trim().split(/\s+/).filter(Boolean);
  const isAssignment = (t) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(t);
  let i = 0;
  while (i < tokens.length && isAssignment(tokens[i] ?? "")) i++;
  while (i < tokens.length && WRAPPERS.has(tokens[i] ?? "")) {
    const argFlags = WRAPPER_ARG_FLAGS[tokens[i] ?? ""];
    i++;
    while (i < tokens.length) {
      const t = tokens[i];
      if (t === void 0) break;
      if (isAssignment(t)) {
        i++;
      } else if (t.startsWith("-")) {
        i++;
        if (t !== "--" && argFlags && argFlags.has(t) && i < tokens.length) i++;
      } else {
        break;
      }
    }
  }
  return tokens[i] || null;
}
function hashDenial(tool) {
  const shown = displayPath(tool);
  const approveCmd = tool._scope === "user" ? `/toolfab:approve ${tool.path.trim().replace(/^\.\//, "")} --user` : `/toolfab:approve ${projectRulePath(tool.path)}`;
  if (tool.status !== "approved") {
    return `\`${metadataText(tool.name)}\` is registered but not yet approved. Have the user proofread it, then run \`${approveCmd}\` before using it.`;
  }
  const abs = isAbsolute(tool.path) ? tool.path : join(tool._root, tool.path);
  let contents;
  try {
    contents = readFileSync(abs);
  } catch {
    return `\`${metadataText(tool.name)}\` is approved in the registry but its file (${shown}) could not be read. Restore it or re-run \`${approveCmd}\`.`;
  }
  const sha = createHash("sha256").update(contents).digest("hex");
  if (sha !== tool.approvedSha256) {
    return `\`${metadataText(tool.name)}\` (${shown}) has changed since it was approved (sha256 mismatch), so its prior approval no longer applies. Have the user re-review the new contents and run \`${approveCmd}\` to re-pin it.`;
  }
  return null;
}
function effectiveWatchlist(userConfig, projectConfig) {
  const defaults = readJson(DEFAULT_WATCHLIST_PATH);
  const defaultPatterns = isArray(defaults?.["watchlist"]) ? defaults["watchlist"].map((e) => isRecord(e) ? e["pattern"] : void 0).filter((p) => typeof p === "string") : [];
  let patterns = defaultPatterns;
  for (const config of [userConfig, projectConfig]) {
    patterns = applyWatchlistLayer(patterns, config);
  }
  return patterns.map((p) => toRegExp(p, "m")).filter((value) => value !== null);
}
function applyWatchlistLayer(patterns, config) {
  const watchlist = config?.["watchlist"];
  const remove = new Set(isRecord(watchlist) && isArray(watchlist["remove"]) ? watchlist["remove"] : []);
  const add = isRecord(watchlist) && isArray(watchlist["add"]) ? watchlist["add"].filter((p) => typeof p === "string") : [];
  return [.../* @__PURE__ */ new Set([...patterns.filter((p) => !remove.has(p)), ...add])];
}
function projectRoot(input) {
  return process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || (typeof input.cwd === "string" ? input.cwd : "") || process.cwd();
}
function readJson(path) {
  try {
    return parseRecord(readFileSync(path ?? "", "utf8"));
  } catch {
    return null;
  }
}
function coverPattern(entry) {
  if (typeof entry === "string") return entry;
  if (isRecord(entry) && typeof entry["pattern"] === "string") return entry["pattern"];
  return null;
}
function toRegExp(pattern, flags) {
  try {
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}
function safeTest(re, s) {
  if (!re) return false;
  try {
    return re.test(s);
  } catch {
    return false;
  }
}
function deny(reason, isCursor) {
  const payload = isCursor ? { permission: "deny", user_message: reason, agent_message: reason } : {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason
    }
  };
  process.stdout.write(JSON.stringify(payload));
}
main();
