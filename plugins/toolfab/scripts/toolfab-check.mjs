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
function legacyUserStateDir(home) {
  return join(home, ".claude", "toolfab");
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
function userStateSpellings(stateDir, home, path) {
  const absolute = join(stateDir, path);
  const insideHome = relative(home, stateDir);
  if (isAbsolute(insideHome) || insideHome === ".." || insideHome.startsWith(`..${sep}`)) return [absolute];
  const suffix = posix.join(insideHome.split(sep).join("/"), path);
  return [absolute, `~/${suffix}`, `$HOME/${suffix}`];
}

// packages/toolfab/src/lib/invocation-path.ts
function _needsInvocationPathQuoting(path) {
  return path.length === 0 || /[^A-Za-z0-9._/+-]/.test(path);
}
function _formatPathArgument(path) {
  return _needsInvocationPathQuoting(path) ? "'" + path.replaceAll("'", "'\\''") + "'" : path;
}
function _unsupportedInvocationPathNote(userScope) {
  const instruction = userScope ? "Move your toolfab state directory (XDG_CONFIG_HOME/APPDATA) to a path without spaces or shell metacharacters." : "Use a project tool path without spaces or shell metacharacters.";
  return `Toolfab can't check this location in a command yet. ${instruction}`;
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

// plugins/toolfab/src/toolfab-check.ts
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join as join2, isAbsolute as isAbsolute2, basename, resolve as resolve2, sep as sep2 } from "node:path";
import { fileURLToPath } from "node:url";
var SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
var DEFAULT_WATCHLIST_PATH = join2(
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
  const cursorHost = isCursor || !!(process.env["CURSOR_PROJECT_DIR"] || process.env["CURSOR_PLUGIN_ROOT"]);
  const hostUsesRunRule = !cursorHost && !!process.env["CLAUDE_PROJECT_DIR"];
  const command = input.tool_input?.["command"];
  if (typeof command !== "string" || !command.trim()) return;
  if (invokesToolfabRun(command) && !runsToolfabRunAlone(command)) {
    deny(
      "Run `toolfab run <name> [args]` as a command on its own, without `npx` or another package runner; piping its output or redirecting it is fine. Nothing may come before it in the same command (no `cd`, `;`, `&&`, variable assignment, `env`, `eval` or subshell), and `--project` is not for agents. toolfab run always uses this session's project, whatever the current folder, so there is nothing to set up first. If this command only mentions toolfab in text, such as a multi-line commit message, write that text to a file and pass the file.",
      isCursor
    );
    return;
  }
  if (invokesCommittingPromotion(command)) {
    deny(
      "Promotion and retirement are human acts, run in the human's own terminal \u2014 never by an agent. Preview with `--dry-run`, then print the exact command and ask the user to run it themselves. See `/toolfab:approve`. If this command only mentions toolfab in text, write that text to a file with your file tool and pass the file.",
      isCursor
    );
    return;
  }
  const root = projectRoot(input);
  const home = resolveHome();
  const cwd = typeof input.cwd === "string" && input.cwd ? input.cwd : root;
  if (home && invokesLegacyUserTool(command, cwd, home)) {
    deny("This legacy user tool path is unregistered. Re-draft and approve the tool with --user before running it.", isCursor);
    return;
  }
  const userToolsDir = home ? userStateDir(home, process.env, process.platform) : null;
  const userRegistryPath = userToolsDir ? join2(userToolsDir, "registry.json") : null;
  const projectStateDir = join2(root, ".claude", "toolfab");
  const projectRegistryPath = join2(projectStateDir, "registry.json");
  const homeProject = home !== null && sameFile(root, home);
  const projectIsUserRegistry = userRegistryPath !== null && sameFile(projectRegistryPath, userRegistryPath);
  const registry = projectIsUserRegistry ? null : readJson(projectRegistryPath);
  const projectTools = (isArray(registry?.["tools"]) ? registry["tools"] : []).filter(isTool).filter((tool) => !homeProject || !isLegacyUserRegistryPath(tool.path));
  const projectNames = new Set(projectTools.filter((t) => typeof t.path === "string").map((t) => t.name));
  const userRegistry = userToolsDir ? readJson(userRegistryPath) : null;
  const rawUserTools = (isArray(userRegistry?.["tools"]) ? userRegistry["tools"] : []).filter(isTool);
  const userTools = rawUserTools.filter((t) => typeof t.path === "string" && isUserToolPath(t.path)).filter((t) => !projectNames.has(t.name)).map((t) => ({ ...t, path: t.path.trim().replace(/^\.\//, ""), _scope: "user", _root: userToolsDir ?? root }));
  const tools = [...projectTools.map((t) => ({ ...t, _scope: "project", _root: root })), ...userTools];
  if (tools.length === 0) return;
  const executables = commandSegments(command).map(firstExecutable);
  const invoked = tools.find(
    (tool) => typeof tool.path === "string" && executables.some((path) => path !== null && matchesTool(path, tool, cwd, home))
  );
  if (invoked) {
    if (hostUsesRunRule && hasRunRule(invoked)) {
      const name = _registeredToolName(invoked);
      deny(
        `\`${metadataText(name)}\` is an approved toolfab tool. Run it as \`toolfab run ${String(name)}${typeof invoked.args === "string" && invoked.args ? " " + invoked.args : ""}\`, on its own, not by its file path or through bash, sh, source, . or node. toolfab run checks the file before running it.`,
        isCursor
      );
      return;
    }
    const denial = hashDenial(invoked);
    if (denial) deny(denial, isCursor);
    return;
  }
  const projectConfigPath = join2(projectStateDir, "config.json");
  const userConfigPath = userToolsDir ? join2(userToolsDir, "config.json") : null;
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
    const path = displayPath(tool);
    const name = _registeredToolName(tool);
    const userScope = tool._scope === "user";
    const needsQuoting = _needsInvocationPathQuoting(path);
    const byName = hostUsesRunRule && (hasRunRule(tool) || userScope && needsQuoting && validToolName(name));
    if (!byName && needsQuoting) {
      deny(
        `The approved tool \`${metadataText(name)}\` covers this command \u2014 ${metadataText(tool.purpose || "see the registry")}. ` + _unsupportedInvocationPathNote(userScope),
        isCursor
      );
      return;
    }
    const runnable = byName ? `toolfab run ${String(name)}` : path;
    const call = `${runnable}${typeof tool.args === "string" && tool.args ? " " + tool.args : ""}`;
    deny(
      `A purpose-built, pre-approved tool already covers this. Run \`${call}\` (the approved \`${metadataText(name)}\` tool) instead of a one-off command \u2014 ${metadataText(tool.purpose || "see the registry")}. It exists precisely so this narrow operation is allowlisted while the broad command stays gated. If it genuinely does not fit, tell the user why and ask them to run the raw command.`,
      isCursor
    );
    return;
  }
}
function validToolName(name) {
  return typeof name === "string" && /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(name);
}
function hasRunRule(tool) {
  const name = _registeredToolName(tool);
  return validToolName(name) && tool.permissionRule === `Bash(toolfab run ${name}:*)`;
}
var TOOLFAB_TOKEN = /^(?:\S*\/)?toolfab(?:\.mjs)?$/;
function shellWords(command) {
  if (/\$'|\$\{/.test(command)) return null;
  let out = "";
  let i = 0;
  while (i < command.length) {
    const c = command[i] ?? "";
    if (c === "\\") {
      const escaped = command[i + 1] ?? "";
      out += /[;&|()<>{}!`$]/.test(escaped) ? "_" : escaped;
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
var SELECTOR_COMMAND = /^([ \t]*(?:pnpm[ \t]+(?:--filter|-F|--dir|-C)|npm[ \t]+(?:--prefix|-w|--workspace)|yarn[ \t]+(?:--cwd|workspace))[ \t]+)(?:[^\s;&|()`]*\/)?toolfab(?=[ \t]+run(?:\s|$))/;
function blankLeadingSelectors(words) {
  if (/\(\s*\)|function|alias/.test(words)) return words;
  const parts = words.split(/(\|\||&&|[\n;&|])/);
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i] ?? "";
    if (!SELECTOR_COMMAND.test(part)) break;
    parts[i] = part.replace(SELECTOR_COMMAND, "$1_");
  }
  return parts.join("");
}
function withoutRedirections(words) {
  return words.replace(/<<+-?/g, " ").replace(/(?<![\d&])(?:\{[A-Za-z_]\w*\}|\d*|&)[<>]+[&|]?[ \t]*[^\s;&|()<>`$]*/g, " ");
}
function invokesToolfabRun(command) {
  const words = shellWords(command);
  if (words === null) return /toolfab(?:\.mjs)?["']?\s+(?:["'$\\]|\S*run)/.test(command);
  return /(?:^|[\s;&|(`$!])(?:[^\s;&|()`$!]*\/)?toolfab(?:\.mjs)?\s+run(?=\s|$)/.test(
    blankLeadingSelectors(withoutRedirections(words))
  );
}
function runsToolfabRunAlone(command) {
  const words = shellWords(command);
  if (words === null || /[\n\r]/.test(words)) return false;
  const text = words.replace(/(?<!\d)\d*>&\d+-?|>&\d+-?/g, " ").replace(/&>>?/g, ">");
  if (/[;`&!]|\|\||\$\(|<\(|>\(/.test(text)) return false;
  for (const segment of text.split("|")) {
    if (!invokesToolfabRun(segment)) continue;
    const tokens = withoutRedirections(segment).trim().split(/\s+/);
    const at = /^(?:\S*\/)?node$/.test(tokens[0] ?? "") ? 1 : 0;
    if (!TOOLFAB_TOKEN.test(tokens[at] ?? "") || tokens[at + 1] !== "run") return false;
    if (tokens[at + 2] === "--project" || tokens[at + 2]?.startsWith("--project=")) return false;
  }
  return true;
}
function displayPath(tool) {
  if (tool._scope === "user" && tool._root) return join2(tool._root, tool.path);
  return projectRulePath(tool.path);
}
function projectRulePath(path) {
  if (!path.startsWith("./")) return path;
  const rest = path.slice(2);
  return rest.includes("/") && !rest.startsWith("/") ? rest : path;
}
function invokesLegacyUserTool(command, cwd, home) {
  const state = legacyUserStateDir(home);
  const directory = join2(state, "tools");
  const spellings = userStateSpellings(state, home, "tools");
  return commandSegments(command).some((segment) => {
    const word = firstExecutable(segment);
    if (!word) return false;
    if (spellings.some((path) => word.startsWith(path + "/") || word.startsWith(path + sep2))) return true;
    if (!word.includes("/") && !word.includes(sep2)) return false;
    return resolve2(cwd, word).startsWith(directory + sep2);
  });
}
function matchesTool(exec, tool, cwd, home) {
  const base = basename(tool.path);
  if (exec === base || exec === tool.name) return true;
  if (tool._scope === "project") return tool.path === exec || tool.path === exec.replace(/^\.\//, "") || basename(exec) === base;
  const userFile = join2(tool._root, tool.path);
  if (home && userStateSpellings(tool._root, home, tool.path).includes(exec)) return true;
  if (!exec.includes("/") && !exec.includes(sep2)) return false;
  const expanded = home ? exec.replace(/^(?:~|\$HOME)\//, () => `${home}/`) : exec;
  return sameFile(resolve2(cwd, expanded), userFile);
}
function commandSegments(command) {
  return command.split(/\|\||&&|[|;&\n]/);
}
var WRAPPER_ARG_FLAGS = {
  sudo: /* @__PURE__ */ new Set(["-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U", "--user", "--group", "--host", "--prompt", "--chdir", "--role", "--type", "--other-user"]),
  env: /* @__PURE__ */ new Set(["-u", "-C", "-S", "--unset", "--chdir", "--split-string", "--block-signal", "--default-signal", "--ignore-signal"]),
  time: /* @__PURE__ */ new Set(["-o", "-f", "--output", "--format"]),
  node: /* @__PURE__ */ new Set(["-r", "--require", "--import", "--loader", "-e", "--eval", "-p", "--print", "--env-file"])
};
function invokesCommittingPromotion(command) {
  const unquote = (t) => t.replace(/^['"]|['"]$/g, "");
  const isLegacyPath = (t) => /(^|\/)toolfab-approve\.mjs$/.test(unquote(t));
  const isCliPath = (t) => /(^|\/)toolfab(\.mjs)?$/.test(unquote(t));
  for (const segment of commandSegments(command.replace(/\\\r?\n/g, " "))) {
    const exe = firstExecutable(segment);
    if (!exe) continue;
    const tokens = segment.trim().split(/\s+/).filter(Boolean).map(unquote);
    const commits = !/--dry-run\b|--help\b|(^|\s)-h(\s|$)/.test(segment);
    if (commits && packageRunnerVerbs(tokens, tokens.indexOf(unquote(exe))).some(isCommittingVerb)) return true;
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
      if (commits && isCommittingVerb(verb)) return true;
    }
  }
  return false;
}
function isCommittingVerb(verb) {
  return verb === "approve" || verb === "revoke";
}
var PACKAGE_RUNNERS = /* @__PURE__ */ new Set(["npx", "pnpx", "bunx", "npm", "pnpm", "yarn", "bun"]);
var RUNNER_SUBCOMMANDS = /* @__PURE__ */ new Set(["exec", "dlx", "x", "run"]);
var RUNNER_SWITCHES = /* @__PURE__ */ new Set(["--", "-y", "--yes", "--no", "--no-install", "-q", "--quiet", "-s", "--silent", "-r", "--recursive", "--bun"]);
function packageRunnerVerbs(tokens, runnerIndex) {
  if (!PACKAGE_RUNNERS.has(basename(tokens[runnerIndex] ?? ""))) return [];
  const verbs = [];
  for (let i = runnerIndex + 1; i < tokens.length; i++) {
    const token = tokens[i] ?? "";
    if (/^toolfab(?:@\S*)?$/.test(token)) {
      const verb = tokens.slice(i + 1).find((next) => !next.startsWith("-"));
      if (verb !== void 0) verbs.push(verb);
      continue;
    }
    if (token === "workspace" && i === runnerIndex + 1) {
      i++;
      continue;
    }
    const previous = tokens[i - 1] ?? "";
    const optionValue = i > runnerIndex + 1 && previous.startsWith("-") && !RUNNER_SWITCHES.has(previous);
    if (!token.startsWith("-") && !RUNNER_SUBCOMMANDS.has(token) && !optionValue) break;
  }
  return verbs;
}
var WRAPPERS = /* @__PURE__ */ new Set(["bash", "sh", "env", "command", "exec", "sudo", "nohup", "time", "source", ".", "node"]);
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
  const approveCmd = tool._scope === "user" ? `/toolfab:approve ${_formatPathArgument(tool.path.trim().replace(/^\.\//, ""))} --user` : `/toolfab:approve ${_formatPathArgument(projectRulePath(tool.path))}`;
  if (tool.status !== "approved") {
    return `\`${metadataText(tool.name)}\` is registered but not yet approved. Have the user proofread it, then run \`${approveCmd}\` before using it.`;
  }
  const abs = isAbsolute2(tool.path) ? tool.path : join2(tool._root, tool.path);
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
