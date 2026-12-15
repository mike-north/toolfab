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
function _isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

// packages/toolfab/src/lib/read-regular.ts
import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";
function _readRegularFile(path) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!fstatSync(fd).isFile()) throw Object.assign(new Error("unsupported file type"), { code: "EFTYPE" });
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}
function _inspectionReason(error) {
  if (error instanceof Error && "code" in error && typeof error.code === "string") {
    if (error.code === "EFTYPE") return "unsupported file type";
    return error.code;
  }
  return "unreadable";
}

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

// packages/toolfab/src/commands/verify.ts
import { existsSync as existsSync2 } from "node:fs";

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

// packages/toolfab/src/commands/run.ts
var STALE_COPY_MS = 7 * 24 * 60 * 60 * 1e3;

// packages/toolfab/src/commands/list.ts
var MAX_INVENTORY_ENTRIES = 1e4;
function _inventoryPathKey(path, platform = process.platform) {
  if (platform !== "win32") return path.toString("hex");
  const normalized = Buffer.from(path);
  for (let i = 0; i < normalized.length; i++) if (normalized[i] === 47) normalized[i] = 92;
  return normalized.toString("hex");
}
function _inventoryDisplayChild(parent, name, joinPath = join2) {
  return joinPath(parent, name);
}
function inspectDirectories(kind, root, stateDir, scope, registry, budget) {
  const claimed = /* @__PURE__ */ new Set();
  if (scope) for (const entry of registry?.tools ?? []) {
    if (!entry) continue;
    const live = scope.normalizeRegistered(entry.path);
    if (live) claimed.add(_inventoryPathKey(Buffer.from(resolve2(scope.scriptAbs(live)))));
    const stagedPath = scope.normalizeStaged(_readStagedDraft(entry.staged)?.path);
    if (stagedPath) claimed.add(_inventoryPathKey(Buffer.from(resolve2(scope.stagedAbs(stagedPath)))));
  }
  const directories = kind === "project" ? [join2(root, "scripts", _USER_LIVE_DIR), join2(root, "scripts", "agent-tools"), join2(stateDir, "staging")] : [join2(stateDir, _USER_LIVE_DIR), join2(stateDir, "staging")];
  const inventory = { files: [], uninspected: [] };
  const display = (path) => kind === "project" ? relative(root, path) : path;
  const escapedFiles = /* @__PURE__ */ new Set();
  const failure = (path, error, escaped) => {
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory.uninspected.push({ path: display(path), reason, ...escaped ? { pathEncoding: "escaped" } : {} });
  };
  const queue = directories.map((path) => ({ path: Buffer.from(resolve2(path)), shown: resolve2(path), top: true, escaped: false }));
  for (const { path, shown, top, escaped } of queue) {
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
      failure(shown, error, escaped);
      continue;
    }
    if (!info.isDirectory()) {
      if (top) {
        inventory.uninspected.push({ path: display(shown), reason: "not a directory" });
      } else if (info.isFile() && !claimed.has(_inventoryPathKey(path))) {
        if (escaped) escapedFiles.add(inventory.files.length);
        inventory.files.push(display(shown));
      } else if (!info.isFile()) {
        inventory.uninspected.push({ path: display(shown), reason: "unsupported file type", ...escaped ? { pathEncoding: "escaped" } : {} });
      }
      continue;
    }
    if (budget.examined >= MAX_INVENTORY_ENTRIES) {
      inventory.uninspected.push({ path: display(shown), reason: "not fully inspected: entry limit reached", ...escaped ? { pathEncoding: "escaped" } : {} });
      continue;
    }
    const id = `${String(info.dev)}:${String(info.ino)}`;
    const previous = budget.directories.get(id);
    if (previous !== void 0) {
      inventory.uninspected.push({ path: display(shown), reason: `already inspected at ${displayPath(previous)}`, ...escaped ? { pathEncoding: "escaped" } : {} });
      continue;
    }
    let dir;
    try {
      dir = opendirSync(path, { encoding: "buffer" });
    } catch (error) {
      failure(shown, error, escaped);
      continue;
    }
    budget.directories.set(id, shown);
    try {
      while (budget.examined < MAX_INVENTORY_ENTRIES) {
        const entry = dir.readSync();
        if (!entry) break;
        const name = entry.name;
        if (!Buffer.isBuffer(name)) throw new Error("directory entry is not bytes");
        budget.examined++;
        const encoded = encodeName(name);
        queue.push({
          path: Buffer.concat([path, Buffer.from("/"), name]),
          shown: _inventoryDisplayChild(shown, encoded.name),
          top: false,
          escaped: escaped || encoded.escaped
        });
      }
      if (budget.examined >= MAX_INVENTORY_ENTRIES) {
        inventory.uninspected.push({ path: display(shown), reason: "not fully inspected: entry limit reached", ...escaped ? { pathEncoding: "escaped" } : {} });
      }
    } catch (error) {
      failure(shown, error, escaped);
    } finally {
      dir.closeSync();
    }
  }
  const sorted = inventory.files.map((path, index) => ({ path, escaped: escapedFiles.has(index) })).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  inventory.files = sorted.map((item) => item.path);
  const fileEncodings = sorted.flatMap((item, index) => item.escaped ? [{ index, pathEncoding: "escaped" }] : []);
  if (fileEncodings.length) inventory.fileEncodings = fileEncodings;
  inventory.uninspected.sort((a, b) => a.path.localeCompare(b.path));
  return inventory;
}
function encodeName(bytes) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  try {
    return { name: decoder.decode(bytes), escaped: false };
  } catch {
  }
  let result = "";
  for (let i = 0; i < bytes.length; ) {
    let decoded = "";
    let size = 0;
    for (let length = 1; length <= 4 && i + length <= bytes.length; length++) {
      try {
        decoded = decoder.decode(bytes.subarray(i, i + length));
        size = length;
        break;
      } catch {
      }
    }
    if (size) {
      result += decoded.replaceAll("\\", "\\\\");
      i += size;
    } else {
      result += `\\x${(bytes[i] ?? 0).toString(16).padStart(2, "0")}`;
      i++;
    }
  }
  return { name: result, escaped: true };
}
function displayPath(path) {
  return JSON.stringify(path).slice(1, -1).replace(/[\u007f-\u009f\u2028\u2029`|]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
function optionalText(value) {
  return typeof value === "string" ? value : "";
}
function parseRegistry(parsed) {
  if (!_isPlainObject(parsed) || !Array.isArray(parsed["tools"])) return null;
  const tools = parsed["tools"];
  if (!tools.every((tool) => tool === null || _isPlainObject(tool))) return null;
  return { ...parsed, tools };
}
function verifyForList(entry, scope) {
  const path = scope.normalizeRegistered(entry.path);
  const identity = _registeredToolName(entry);
  if (entry.status !== "approved" || !path || typeof entry.name === "string" && entry.name !== identity) return _verifyTool(entry, scope);
  const name = _metadataText(identity ?? "(unnamed)");
  try {
    const sha = _sha256OfBytes(_readRegularFile(scope.scriptAbs(path)));
    return { status: sha === entry.approvedSha256 ? "OK" : "DRIFTED", name, path };
  } catch (error) {
    const reason = _inspectionReason(error);
    return reason === "ENOENT" ? { status: "MISSING", name, path } : { status: "UNINSPECTED", name, path, reason };
  }
}
function buildScopeReport(label, scope, budget) {
  const regPath = scope.regPath;
  try {
    lstatSync(regPath);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { label, regPath, parseError: false, malformed: false, absent: true, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
    }
    const inventory2 = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory2.uninspected.push({ path: regPath, reason });
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inventory2, tools: [], drafts: [] };
  }
  try {
    if (!statSync2(regPath).isFile()) {
      const inventory2 = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
      inventory2.uninspected.push({ path: regPath, reason: "not a regular file" });
      return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inventory2, tools: [], drafts: [] };
    }
  } catch (error) {
    const inventory2 = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory2.uninspected.push({ path: regPath, reason });
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inventory2, tools: [], drafts: [] };
  }
  let registry;
  try {
    const bytes = _readRegularFile(regPath);
    let parsed;
    try {
      parsed = JSON.parse(bytes.toString("utf8"));
    } catch {
      parsed = null;
    }
    registry = parseRegistry(parsed);
  } catch (error) {
    const inventory2 = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
    inventory2.uninspected.push({ path: regPath, reason: _inspectionReason(error) });
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inventory2, tools: [], drafts: [] };
  }
  if (!registry) {
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }
  const entries = scope.homeProject ? registry.tools.filter((tool) => !_isLegacyUserRegistryPath(tool?.path)) : registry.tools;
  const tools = entries.filter((t) => Boolean(t)).map((entry) => {
    const line = verifyForList(entry, scope);
    const identity = _registeredToolName(entry);
    return {
      entry,
      identity,
      verify: line.status,
      verifiedPath: line.path,
      inspectionReason: line.reason,
      name: _metadataText(identity ?? ""),
      path: scope.kind === "user" && typeof entry.path === "string" ? entry.path.trim() : _metadataText(entry.path ?? ""),
      status: _metadataText(entry.status ?? ""),
      integrity: line.status,
      purpose: optionalText(entry.purpose),
      usage: optionalText(entry.args),
      run: typeof entry.name === "string" && typeof entry.path === "string" && typeof entry.status === "string" && entry.status === "approved" && scope.normalizeRegistered(entry.path) !== null ? runLine(identity, null) : null,
      shadowed: false,
      duplicate: false,
      identityUncertain: false,
      malformedMatch: false,
      malformed: typeof entry.name !== "string" || typeof entry.path !== "string" || typeof entry.status !== "string"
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
      const line = verifyForList(entry, scope);
      state = line.status === "OK" ? "pending" : "live-drifted-too";
    }
    const identity = _registeredToolName(entry);
    return { identity, staged, name: _metadataText(identity ?? ""), note: optionalText(staged.note), since: optionalText(staged.since), state };
  });
  const inventory = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, registry, budget);
  for (const tool of tools) {
    if (tool.status !== "approved") continue;
    const normalized = scope.normalizeRegistered(tool.entry.path);
    if (!normalized) continue;
    const absolute = scope.scriptAbs(normalized);
    const path = scope.kind === "project" ? relative(scope.root, absolute) : absolute;
    if (tool.inspectionReason && !inventory.uninspected.some((item) => item.path === path)) inventory.uninspected.push({ path, reason: tool.inspectionReason });
    try {
      if (!statSync2(absolute).isFile() && !inventory.uninspected.some((item) => item.path === path)) {
        inventory.uninspected.push({ path, reason: "unsupported file type" });
      }
    } catch (error) {
      const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
      if (reason !== "ENOENT" && !inventory.uninspected.some((item) => item.path === path)) inventory.uninspected.push({ path, reason });
    }
  }
  inventory.uninspected.sort((a, b) => a.path.localeCompare(b.path));
  return { label, regPath, parseError: false, malformed: tools.some((tool) => tool.malformed), absent: false, inventory, tools, drafts };
}
function runLine(identity, _project) {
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
  for (const report of reports) {
    const counts = /* @__PURE__ */ new Map();
    for (const tool of report.tools) if (typeof tool.identity === "string") counts.set(tool.identity, (counts.get(tool.identity) ?? 0) + 1);
    for (const tool of report.tools) {
      tool.duplicate = typeof tool.identity === "string" && (counts.get(tool.identity) ?? 0) > 1;
      if (tool.duplicate) tool.run = null;
    }
  }
  const unknown = reports.some((report) => report.tools.some((tool) => typeof tool.identity !== "string"));
  const projectParseError = reports.some((report) => report.label === "Project" && report.parseError);
  const malformedNames = new Set(reports.flatMap((report) => report.tools.filter((tool) => tool.malformed && typeof tool.identity === "string").map((tool) => tool.identity)));
  for (const report of reports) for (const tool of report.tools) {
    tool.identityUncertain = unknown || report.label === "User" && projectParseError;
    tool.malformedMatch = !tool.malformed && typeof tool.identity === "string" && malformedNames.has(tool.identity);
    if (tool.identityUncertain || tool.malformedMatch) tool.run = null;
  }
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
  const warnings = reports.filter((report) => report.parseError || report.malformed).map((report) => `Warning: ${report.label.toLowerCase()} registry ${warningPath(report.regPath)} is unreadable or malformed.`);
  const entries = reports.flatMap((report) => report.tools.map((tool) => ({ report, tool })));
  const priority = (item) => item.tool.run === null ? 0 : item.tool.integrity === "OK" ? 2 : 1;
  entries.sort((a, b) => priority(b) - priority(a));
  const lines = entries.map(({ report, tool }) => {
    const userScope = report.label === "User";
    const scope = report.label.toLowerCase();
    const entry = { name: tool.name, path: tool.path, args: tool.usage, permissionRule: typeof tool.entry.permissionRule === "string" ? tool.entry.permissionRule : "" };
    const notes = [tool.status === "approved" ? "" : `status: ${clean(tool.status, 120)}`, tool.shadowed ? "shadowed by project tool" : "", tool.duplicate ? "duplicate name" : "", tool.malformed ? "malformed" : "", tool.identityUncertain ? "identity uncertain" : "", tool.malformedMatch ? "malformed matching entry" : ""].filter(Boolean);
    const call = tool.run === null ? null : invocation(entry, userScope ? userDir ?? void 0 : void 0);
    const guidance = tool.run === null ? "" : call === null ? _unsupportedInvocationPathNote(userScope) : `run: ${call}`;
    return `${clean(tool.name, 120)} [${scope}] \u2014 ${clean(tool.purpose, 240)}${notes.map((note) => `; ${note}`).join("")}${guidance ? `; ${guidance}` : ""}`;
  });
  if (warnings.length === 0 && lines.length === 0) return;
  const result = [...warnings, ...lines.length ? ["Toolfab inherited registry entries (status only; not execution authorization):", "For details on one tool, run npx toolfab show <name>."] : []];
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
