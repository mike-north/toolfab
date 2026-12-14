#!/usr/bin/env node

// plugins/toolfab/src/toolfab-inventory.ts
import { readFileSync as readFileSync3 } from "node:fs";
import { join as join4 } from "node:path";

// packages/toolfab/src/lib/invocation-path.ts
function _needsInvocationPathQuoting(path) {
  return path.length === 0 || /[^A-Za-z0-9._/+-]/.test(path);
}
function _unsupportedInvocationPathNote(userScope) {
  const instruction = userScope ? "Move your toolfab state directory (XDG_CONFIG_HOME/APPDATA) to a path without spaces or shell metacharacters." : "Use a project tool path without spaces or shell metacharacters.";
  return `Toolfab can't check this location in a command yet. ${instruction}`;
}

// packages/toolfab/src/commands/list.ts
import { existsSync as existsSync3, lstatSync, opendirSync, statSync as statSync2 } from "node:fs";
import { join as join2, relative, resolve as resolve2 } from "node:path";

// packages/toolfab/src/lib/run-rule.ts
import { posix as posix2 } from "node:path";

// packages/toolfab/src/lib/scope.ts
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { join, posix, resolve, win32 } from "node:path";
var SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;
var _USER_LIVE_DIR = "use-only-toolfab-to-run";
function _userStateDir(home, env, platform) {
  const path = platform === "win32" ? win32 : posix;
  const xdg = env["XDG_CONFIG_HOME"];
  const qualified = (value) => platform === "win32" ? /^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/.test(value) : path.isAbsolute(value);
  if (xdg && qualified(xdg)) return path.join(xdg, "toolfab");
  const appData = env["APPDATA"];
  if (platform === "win32" && appData && qualified(appData)) return path.join(appData, "toolfab");
  return path.join(home, ".config", "toolfab");
}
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
function _normalizeUserScopedPath(rawPath, prefix) {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim().replace(/^\.\//, "");
  if (!trimmed || trimmed === prefix) return null;
  const candidate = trimmed.includes("/") ? trimmed : `${prefix}/${trimmed}`;
  const normalized = _normalizePath(candidate);
  if (!normalized) return null;
  const segments = normalized.split("/");
  if (segments[0] !== prefix || segments.length < 2 || !segments[1]) return null;
  return normalized;
}
function _normalizeUserPath(rawPath) {
  return _normalizeUserScopedPath(rawPath, _USER_LIVE_DIR);
}
function _normalizeUserRegistryPath(rawPath) {
  const path = _normalizePath(rawPath);
  return path?.startsWith(_USER_LIVE_DIR + "/") ? path : null;
}
function _normalizeUserStagedPath(rawPath) {
  return _normalizeUserScopedPath(rawPath, "staging");
}
function _normalizeStagedProjectPath(rawPath) {
  const normalized = _normalizePath(rawPath);
  if (!normalized) return null;
  const segments = normalized.split("/");
  if (segments.length < 4 || !segments[3]) return null;
  if (segments[0] !== ".claude" || segments[1] !== "toolfab" || segments[2] !== "staging") return null;
  return normalized;
}
function _projectRoot() {
  return process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || process.cwd();
}
function _resolveHome() {
  try {
    const home = homedir();
    return typeof home === "string" && home ? home : null;
  } catch {
    return null;
  }
}
function _sameFile(a, b) {
  try {
    const left = statSync(a);
    const right = statSync(b);
    return left.dev === right.dev && left.ino === right.ino;
  } catch {
    return resolve(a) === resolve(b);
  }
}
function _registryPathFor(root) {
  return join(root, ".claude", "toolfab", "registry.json");
}
function _settingsPathFor(root) {
  return join(root, ".claude", "settings.json");
}
function _userRegistryPath(home) {
  return join(_userStateDir(home, process.env, process.platform), "registry.json");
}
function _isLegacyUserRegistryPath(path) {
  return typeof path === "string" && path.trim().replace(/^\.\//, "").startsWith("tools/");
}
function _userSettingsPath(home) {
  return join(home, ".claude", "settings.json");
}
function _resolveScope(userScope, projectRoot = _projectRoot()) {
  if (!userScope) {
    const root = projectRoot;
    const stateDir2 = join(root, ".claude", "toolfab");
    const regPath = _registryPathFor(root);
    const home2 = _resolveHome();
    const homeProject = home2 !== null && _sameFile(root, home2);
    const normalize = (path) => homeProject && _isLegacyUserRegistryPath(path) ? null : _normalizePath(path);
    const userRegistry = home2 ? _userRegistryPath(home2) : null;
    if (userRegistry && _sameFile(regPath, userRegistry)) {
      return {
        ok: false,
        error: `Error: the project registry (${regPath}) resolves to the user registry. Re-run with --user so paths resolve against the user state directory.
`
      };
    }
    return {
      ok: true,
      scope: {
        kind: "project",
        homeProject,
        root,
        stateDir: stateDir2,
        normalize,
        normalizeRegistered: normalize,
        normalizeStaged: _normalizeStagedProjectPath,
        regPath,
        settingsFile: _settingsPathFor(root),
        scriptAbs: (path) => join(root, path),
        stagedAbs: (stagedPath) => join(root, stagedPath),
        legacyRuleFor: (path) => `Bash(${path}:*)`,
        displayPath: (path) => path,
        invalidPathMessage: (rawPath) => `Error: invalid path "${rawPath}". Paths must be project-relative, contain no ".." segments, and use forward slashes only. Nothing written.
`,
        invalidStagedPathMessage: (rawPath) => `Error: invalid staged.path "${rawPath}" in the registry entry. It must be project-relative, under ".claude/toolfab/staging/", with no ".." segments. Nothing written.
`
      }
    };
  }
  const home = _resolveHome();
  if (!home) {
    return { ok: false, error: `Error: could not resolve the home directory for --user. Nothing written.
` };
  }
  const stateDir = _userStateDir(home, process.env, process.platform);
  return {
    ok: true,
    scope: {
      kind: "user",
      homeProject: false,
      root: home,
      stateDir,
      normalize: _normalizeUserPath,
      normalizeRegistered: _normalizeUserRegistryPath,
      normalizeStaged: _normalizeUserStagedPath,
      regPath: join(stateDir, "registry.json"),
      settingsFile: _userSettingsPath(home),
      scriptAbs: (path) => resolve(stateDir, path),
      stagedAbs: (stagedPath) => resolve(stateDir, stagedPath),
      legacyRuleFor: (_path, scriptAbs) => `Bash(${scriptAbs}:*)`,
      displayPath: (_path, scriptAbs) => scriptAbs,
      invalidPathMessage: (rawPath) => `Error: invalid tool "${rawPath}". Expected a bare tool name or "${_USER_LIVE_DIR}/<name>", with no ".." segments, resolving under ${join(stateDir, _USER_LIVE_DIR)}. Nothing written.
`,
      invalidStagedPathMessage: (rawPath) => `Error: invalid staged tool "${rawPath}" in the registry entry. Expected "staging/<name>", with no ".." segments, resolving under ${join(stateDir, "staging")}. Nothing written.
`
    }
  };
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

// packages/toolfab/src/lib/registry.ts
import { readFileSync } from "node:fs";
function _readJsonOrNull(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}
function _isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function _readRegistry(path) {
  const parsed = _readJsonOrNull(path);
  if (!_isPlainObject(parsed) || !Array.isArray(parsed["tools"])) return null;
  const tools = parsed["tools"];
  if (!tools.every((tool) => tool === null || _isPlainObject(tool))) return null;
  return { ...parsed, tools };
}
function _readStagedDraft(value) {
  if (!_isPlainObject(value) || typeof value["path"] !== "string") return null;
  return { ...value, path: value["path"] };
}
function _metadataText(value) {
  try {
    return String(value);
  } catch {
    return "";
  }
}

// packages/toolfab/src/commands/verify.ts
import { existsSync as existsSync2 } from "node:fs";

// packages/toolfab/src/lib/fsutil.ts
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync as readFileSync2,
  renameSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { createHash } from "node:crypto";
function _sha256OfBytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
function _sha256OfFile(absPath) {
  return _sha256OfBytes(readFileSync2(absPath));
}

// packages/toolfab/src/lib/suggested-command.ts
function _suggestToolfabCommand(argumentsText) {
  return `npx toolfab ${argumentsText}`;
}

// packages/toolfab/src/commands/verify.ts
function _verifyTool(tool, scope) {
  const name = _metadataText((tool ? _registeredToolName(tool) : null) ?? "(unnamed)");
  const rawToolPath = tool?.path ?? "(no path)";
  if (tool?.status === "retired") {
    return { status: "retired", name, path: _metadataText(rawToolPath) };
  }
  if (tool?.status !== "approved") {
    return { status: "draft", name, path: _metadataText(rawToolPath) };
  }
  const path = scope.normalizeRegistered(rawToolPath);
  if (!path) {
    return { status: "MISSING", name: _metadataText(tool.name ?? "(unnamed)"), path: _metadataText(rawToolPath) };
  }
  if (typeof tool.name === "string" && tool.name !== name) return { status: "RENAMED", name, path };
  const abs = scope.scriptAbs(path);
  if (!existsSync2(abs)) {
    return { status: "MISSING", name, path };
  }
  let sha;
  try {
    sha = _sha256OfFile(abs);
  } catch {
    return { status: "MISSING", name, path };
  }
  return sha === tool.approvedSha256 ? { status: "OK", name, path } : { status: "DRIFTED", name, path };
}

// packages/toolfab/src/commands/list.ts
var MAX_INVENTORY_ENTRIES = 1e4;
function inspectDirectories(kind, root, stateDir, scope, registry, budget) {
  const claimed = /* @__PURE__ */ new Set();
  if (scope) for (const entry of registry?.tools ?? []) {
    if (!entry) continue;
    const live = scope.normalizeRegistered(entry.path);
    if (live) claimed.add(resolve2(scope.scriptAbs(live)));
    const stagedPath = scope.normalizeStaged(_readStagedDraft(entry.staged)?.path);
    if (stagedPath) claimed.add(resolve2(scope.stagedAbs(stagedPath)));
  }
  const directories = kind === "project" ? [join2(root, "scripts", _USER_LIVE_DIR), join2(root, "scripts", "agent-tools"), join2(stateDir, "staging")] : [join2(stateDir, _USER_LIVE_DIR), join2(stateDir, "staging")];
  const inventory = { files: [], uninspected: [] };
  const display = (path) => kind === "project" ? relative(root, path) : path;
  const failure = (path, error) => {
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory.uninspected.push({ path: display(path), reason });
  };
  const queue = directories.map((path) => ({ path, top: true }));
  for (const { path, top } of queue) {
    let info;
    try {
      info = statSync2(path);
    } catch (error) {
      if (top && error instanceof Error && "code" in error && error.code === "ENOENT") {
        try {
          lstatSync(path);
        } catch (linkError) {
          if (linkError instanceof Error && "code" in linkError && linkError.code === "ENOENT") continue;
        }
      }
      failure(path, error);
      continue;
    }
    if (!info.isDirectory()) {
      if (top) {
        inventory.uninspected.push({ path: display(path), reason: "not a directory" });
      } else if (info.isFile() && !claimed.has(resolve2(path))) {
        inventory.files.push(display(path));
      } else if (!info.isFile()) {
        inventory.uninspected.push({ path: display(path), reason: "unsupported file type" });
      }
      continue;
    }
    if (budget.examined >= MAX_INVENTORY_ENTRIES) {
      inventory.uninspected.push({ path: display(path), reason: "not fully inspected: entry limit reached" });
      continue;
    }
    const id = `${String(info.dev)}:${String(info.ino)}`;
    const previous = budget.directories.get(id);
    if (previous !== void 0) {
      inventory.uninspected.push({ path: display(path), reason: `already inspected at ${displayPath(previous)}` });
      continue;
    }
    let dir;
    try {
      dir = opendirSync(path);
    } catch (error) {
      failure(path, error);
      continue;
    }
    budget.directories.set(id, path);
    try {
      while (budget.examined < MAX_INVENTORY_ENTRIES) {
        const entry = dir.readSync();
        if (!entry) break;
        budget.examined++;
        queue.push({
          path: join2(path, entry.name),
          top: false
        });
      }
      if (budget.examined >= MAX_INVENTORY_ENTRIES) {
        inventory.uninspected.push({ path: display(path), reason: "not fully inspected: entry limit reached" });
      }
    } catch (error) {
      failure(path, error);
    } finally {
      dir.closeSync();
    }
  }
  inventory.files.sort();
  inventory.uninspected.sort((a, b) => a.path.localeCompare(b.path));
  return inventory;
}
function displayPath(path) {
  return JSON.stringify(path).slice(1, -1).replace(/[\u007f-\u009f\u2028\u2029`|]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
function optionalText(value) {
  return typeof value === "string" ? value : "";
}
function buildScopeReport(label, scope, budget) {
  const regPath = scope.regPath;
  try {
    lstatSync(regPath);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { label, regPath, parseError: false, absent: true, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
    }
    return { label, regPath, parseError: true, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }
  const registry = _readRegistry(regPath);
  if (!registry) {
    return { label, regPath, parseError: true, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }
  const entries = scope.homeProject ? registry.tools.filter((tool) => !_isLegacyUserRegistryPath(tool?.path)) : registry.tools;
  const tools = entries.filter((t) => Boolean(t)).map((entry) => {
    const line = _verifyTool(entry, scope);
    const identity = _registeredToolName(entry);
    return {
      entry,
      identity,
      verify: line.status,
      verifiedPath: line.path,
      name: _metadataText(identity ?? ""),
      path: scope.kind === "user" ? optionalText(entry.path).trim() : _metadataText(entry.path ?? ""),
      status: _metadataText(entry.status ?? ""),
      integrity: line.status,
      purpose: optionalText(entry.purpose),
      usage: optionalText(entry.args),
      run: runLine(identity),
      shadowed: false
    };
  });
  const draftEntries = entries.flatMap((entry) => {
    if (entry === null) return [];
    const staged = _readStagedDraft(entry.staged);
    return staged ? [{ entry, staged }] : [];
  });
  const drafts = draftEntries.map(({ entry, staged }) => {
    const stagedRel = scope.normalizeStaged(staged.path);
    const stagedAbs = stagedRel ? scope.stagedAbs(stagedRel) : null;
    let state;
    if (!stagedAbs || !existsSync3(stagedAbs)) {
      state = "staged-missing";
    } else if (entry.status !== "approved") {
      state = "new";
    } else {
      const line = _verifyTool(entry, scope);
      state = line.status === "OK" ? "pending" : "live-drifted-too";
    }
    const identity = _registeredToolName(entry);
    return { identity, staged, name: _metadataText(identity ?? ""), note: optionalText(staged.note), since: optionalText(staged.since), state };
  });
  return { label, regPath, parseError: false, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, registry, budget), tools, drafts };
}
function runLine(identity) {
  if (typeof identity !== "string" || !/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(identity)) return null;
  return _suggestToolfabCommand(`run ${identity}`);
}
function _collectList(root = _projectRoot()) {
  const home = _resolveHome();
  const userRegistry = home ? _userRegistryPath(home) : null;
  const conflated = userRegistry !== null && _sameFile(_registryPathFor(root), userRegistry);
  const budget = { examined: 0, directories: /* @__PURE__ */ new Map() };
  const reports = [];
  if (!conflated) {
    const projectScope = _resolveScope(false, root);
    if (projectScope.ok) reports.push(buildScopeReport("Project", projectScope.scope, budget));
  }
  const userScope = _resolveScope(true);
  if (userScope.ok) reports.push(buildScopeReport("User", userScope.scope, budget));
  const projectNames = new Set((reports.find((report) => report.label === "Project")?.tools ?? []).map((tool) => tool.identity));
  for (const tool of reports.find((report) => report.label === "User")?.tools ?? []) {
    tool.shadowed = typeof tool.identity === "string" && projectNames.has(tool.identity);
    if (tool.shadowed) tool.run = null;
  }
  const extraInventory = conflated ? inspectDirectories("project", root, join2(root, ".claude", "toolfab"), null, null, budget) : null;
  return { reports, conflated, extraInventory };
}

// plugins/toolfab/src/input.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseRecord(text) {
  const value = JSON.parse(text);
  if (!isRecord(value)) throw new Error("Expected a JSON object");
  return value;
}
function parseInput(text) {
  const record = parseRecord(text);
  return { tool_name: record["tool_name"], hook_event_name: record["hook_event_name"], cwd: record["cwd"], ...isRecord(record["tool_input"]) ? { tool_input: record["tool_input"] } : {} };
}

// plugins/toolfab/src/user-state-dir.ts
import { homedir as homedir2 } from "node:os";
import { isAbsolute, join as join3, posix as posix3, relative as relative2, resolve as resolve3, sep, win32 as win322 } from "node:path";
var USER_LIVE_DIR = "use-only-toolfab-to-run";
function userStateDir(home, env, platform) {
  const path = platform === "win32" ? win322 : posix3;
  const xdg = env["XDG_CONFIG_HOME"];
  const qualified = (value) => platform === "win32" ? /^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/.test(value) : path.isAbsolute(value);
  if (xdg && qualified(xdg)) return path.join(xdg, "toolfab");
  const appData = env["APPDATA"];
  if (platform === "win32" && appData && qualified(appData)) return path.join(appData, "toolfab");
  return path.join(home, ".config", "toolfab");
}
function resolveHome() {
  try {
    return homedir2() || null;
  } catch {
    return null;
  }
}
function isUserToolPath(rawPath) {
  if (typeof rawPath !== "string") return false;
  const path = rawPath.trim().replace(/^\.\//, "");
  if (!path.startsWith(`${USER_LIVE_DIR}/`) || !/^[A-Za-z0-9._/-]+$/.test(path)) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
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
  const directPath = stateDir ? join4(stateDir, entry.path) : entry.path;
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
  const input = parseInput(readFileSync3(0, "utf8"));
  if (input.hook_event_name !== void 0 && input.hook_event_name !== "SessionStart" && input.hook_event_name !== "sessionStart") return;
  const root = process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || (typeof input.cwd === "string" ? input.cwd : "") || process.cwd();
  const home = resolveHome();
  const userDir = home ? userStateDir(home, process.env, process.platform) : null;
  const { reports } = _collectList(root);
  const warnings = reports.filter((report) => report.parseError).map((report) => `Warning: ${report.label.toLowerCase()} registry ${warningPath(report.regPath)} is unreadable or malformed.`);
  const project = reports.find((report) => report.label === "Project");
  const user = reports.find((report) => report.label === "User");
  const toEntry = (tool) => {
    const { entry, identity } = tool;
    if (typeof identity !== "string" || typeof entry.path !== "string" || typeof entry.status !== "string") return null;
    return { name: tool.name, path: tool.path, status: tool.status, purpose: tool.purpose, args: tool.usage, permissionRule: typeof entry.permissionRule === "string" ? entry.permissionRule : "" };
  };
  const projectEntries = (project?.tools ?? []).map(toEntry).filter((entry) => entry !== null);
  const userEntries = (user?.tools ?? []).filter((tool) => !tool.shadowed).map(toEntry).filter((entry) => entry !== null).filter((entry) => isUserToolPath(entry.path));
  const entries = [...projectEntries.map((entry) => ({ entry, scope: "project" })), ...userEntries.map((entry) => ({ entry, scope: "user" }))];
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
  const result = [...warnings, ...lines.length ? ["Toolfab inherited approved registry entries (status only; not execution authorization):"] : []];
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
