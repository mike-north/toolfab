#!/usr/bin/env node

// src/lib/validation.ts
function _isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function _isArray(value) {
  return Array.isArray(value);
}
function _required(value) {
  if (value === void 0 || value === null) throw new Error("Expected a defined value");
  return value;
}
function _errorMessage(value) {
  return value instanceof Error ? value.message : String(value);
}

// src/commands/approve.ts
import { chmodSync, existsSync as existsSync6, lstatSync as lstatSync2, mkdtempSync as mkdtempSync2, readFileSync as readFileSync5, readlinkSync, renameSync as renameSync2, rmSync as rmSync2, statSync as statSync3, symlinkSync, unlinkSync as unlinkSync2, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname4, join as join4 } from "node:path";
import { isDeepStrictEqual } from "node:util";

// src/lib/fsutil.ts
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
import { spawnSync } from "node:child_process";
import { dirname, join as join2 } from "node:path";

// src/lib/registry.ts
import { readFileSync } from "node:fs";

// src/lib/scope.ts
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, posix, resolve, win32 } from "node:path";
var SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;
var _USER_LIVE_DIR = "use-only-toolfab-to-run";
function _userStateDir(home, env, platform) {
  const path2 = platform === "win32" ? win32 : posix;
  const xdg = env["XDG_CONFIG_HOME"];
  const qualified = (value) => platform === "win32" ? /^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/.test(value) : path2.isAbsolute(value);
  if (xdg && qualified(xdg)) return path2.join(xdg, "toolfab");
  const appData = env["APPDATA"];
  if (platform === "win32" && appData && qualified(appData)) return path2.join(appData, "toolfab");
  return path2.join(home, ".config", "toolfab");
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
  const path2 = _normalizePath(rawPath);
  return path2?.startsWith(_USER_LIVE_DIR + "/") ? path2 : null;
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
var SESSION_PROJECT_VARIABLES = ["TOOLFAB_PROJECT_DIR", "CLAUDE_PROJECT_DIR", "CURSOR_PROJECT_DIR"];
function _sessionProjectDir() {
  for (const key of SESSION_PROJECT_VARIABLES) {
    const dir = process.env[key];
    if (dir && isAbsolute(dir)) return resolve(dir);
  }
  return null;
}
function _hostNamesProject() {
  return SESSION_PROJECT_VARIABLES.some((key) => Boolean(process.env[key]));
}
function _projectRoot() {
  return _sessionProjectDir() ?? process.cwd();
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
function _legacyUserStateDir(home) {
  return join(home, ".claude", "toolfab");
}
function _isLegacyUserRegistryPath(path2) {
  return typeof path2 === "string" && path2.trim().replace(/^\.\//, "").startsWith("tools/");
}
function _isQuarantinedRegistryPath(path2, kind, homeProject = false) {
  return (kind === "user" || homeProject) && _isLegacyUserRegistryPath(path2);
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
    const normalize = (path2) => homeProject && _isLegacyUserRegistryPath(path2) ? null : _normalizePath(path2);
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
        scriptAbs: (path2) => join(root, path2),
        stagedAbs: (stagedPath) => join(root, stagedPath),
        legacyRuleFor: (path2) => `Bash(${path2}:*)`,
        displayPath: (path2) => path2,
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
      scriptAbs: (path2) => resolve(stateDir, path2),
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

// src/lib/registry.ts
function _readJsonOrNull(path2) {
  try {
    return JSON.parse(readFileSync(path2, "utf8"));
  } catch {
    return null;
  }
}
function _isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function _readRegistry(path2) {
  const parsed = _readJsonOrNull(path2);
  if (!_isPlainObject(parsed) || !Array.isArray(parsed["tools"])) return null;
  const tools = parsed["tools"];
  if (!tools.every((tool) => tool === null || _isPlainObject(tool))) return null;
  return { ...parsed, tools };
}
function _readStagedDraft(value) {
  if (!_isPlainObject(value) || typeof value["path"] !== "string") return null;
  return { ...value, path: value["path"] };
}
function _pendingReplaces(entry, staged) {
  return staged.replaces === void 0 ? entry.replaces : staged.replaces;
}
function _metadataText(value) {
  try {
    return String(value);
  } catch {
    return "";
  }
}
function _findToolEntry(tools, path2) {
  const byNormalForm = path2.includes("/");
  const matches = [];
  tools.forEach((t, i) => {
    if (!t) return;
    if (t.path === path2 || byNormalForm && _normalizePath(t.path) === path2) matches.push(i);
  });
  const [only] = matches;
  if (matches.length === 1 && only !== void 0) return { index: only, ambiguous: false };
  return { index: -1, ambiguous: matches.length > 1 };
}
function _ambiguousEntryMessage(path2) {
  return `Error: more than one registry entry has a path that names "${path2}". Edit the registry so exactly one entry names it. Nothing written.
`;
}

// src/lib/fsutil.ts
function _sha256OfBytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
function _sha256OfFile(absPath) {
  return _sha256OfBytes(readFileSync2(absPath));
}
function _atomicWrite(path2, content) {
  const dir = dirname(path2);
  mkdirSync(dir, { recursive: true });
  const tmpDir = mkdtempSync(join2(dir, ".toolfab-approve-"));
  const tmpFile = join2(tmpDir, "tmp");
  try {
    if (Buffer.isBuffer(content)) writeFileSync(tmpFile, content);
    else writeFileSync(tmpFile, content, "utf8");
    renameSync(tmpFile, path2);
  } finally {
    try {
      rmSync(tmpDir, { recursive: true, force: true });
    } catch {
    }
  }
}
function _toJsonFile(obj) {
  return JSON.stringify(obj, null, 2) + "\n";
}
function _readSettingsStrict(path2) {
  if (!existsSync(path2)) return { ok: true, value: {} };
  let raw;
  try {
    raw = readFileSync2(path2, "utf8");
  } catch (err) {
    return { ok: false, reason: `could not read ${path2}: ${_errorMessage(err)}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      reason: `${path2} exists but is not valid JSON; refusing to overwrite it \u2014 fix the JSON and re-run.`
    };
  }
  if (!_isPlainObject(parsed)) {
    return {
      ok: false,
      reason: `${path2} exists but its top level is not a JSON object; refusing to overwrite it \u2014 fix the JSON and re-run.`
    };
  }
  if ("permissions" in parsed && !_isPlainObject(parsed["permissions"])) {
    return {
      ok: false,
      reason: `${path2} has a "permissions" field that is not a JSON object; refusing to overwrite it \u2014 fix the JSON and re-run.`
    };
  }
  const permissions = parsed["permissions"];
  if (_isPlainObject(permissions) && "allow" in permissions && !Array.isArray(permissions["allow"])) {
    return {
      ok: false,
      reason: `${path2} has a "permissions.allow" field that is not a JSON array; refusing to overwrite it \u2014 fix the JSON and re-run.`
    };
  }
  return { ok: true, value: parsed };
}
var chflagsAvailableCache;
function _chflagsAvailable() {
  if (chflagsAvailableCache === void 0) {
    try {
      const r = spawnSync("which", ["chflags"], { stdio: "ignore" });
      chflagsAvailableCache = r.status === 0;
    } catch {
      chflagsAvailableCache = false;
    }
  }
  return chflagsAvailableCache;
}
function _tryChflags(flag, absPath) {
  if (!_chflagsAvailable()) {
    return { ok: false, reason: "chflags is not available on this platform (non-macOS/BSD)" };
  }
  try {
    const r = spawnSync("chflags", [flag, absPath], { stdio: "pipe" });
    if (r.status !== 0) {
      const stderr = (r.stderr?.toString() ?? "").trim();
      return { ok: false, reason: stderr || `chflags ${flag} exited with status ${String(r.status)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: _errorMessage(err) };
  }
}

// src/lib/diff.ts
function _unifiedLineDiff(oldText, newText) {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i2 = n - 1; i2 >= 0; i2--) {
    const row = _required(lcs[i2]);
    const next = _required(lcs[i2 + 1]);
    for (let j2 = m - 1; j2 >= 0; j2--) {
      row[j2] = a[i2] === b[j2] ? _required(next[j2 + 1]) + 1 : Math.max(_required(next[j2]), _required(row[j2 + 1]));
    }
  }
  const lines = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      lines.push(`  ${_required(a[i])}`);
      i++;
      j++;
    } else if (_required(_required(lcs[i + 1])[j]) >= _required(_required(lcs[i])[j + 1])) {
      lines.push(`- ${_required(a[i])}`);
      i++;
    } else {
      lines.push(`+ ${_required(b[j])}`);
      j++;
    }
  }
  while (i < n) {
    lines.push(`- ${_required(a[i])}`);
    i++;
  }
  while (j < m) {
    lines.push(`+ ${_required(b[j])}`);
    j++;
  }
  return lines.join("\n");
}

// src/lib/invocation-path.ts
function _needsInvocationPathQuoting(path2) {
  return path2.length === 0 || /[^A-Za-z0-9._/+-]/.test(path2);
}
function _formatPathArgument(path2) {
  return _needsInvocationPathQuoting(path2) ? "'" + path2.replaceAll("'", "'\\''") + "'" : path2;
}
function _formatLifecyclePathArgument(path2) {
  return _formatPathArgument(path2.includes("/") ? path2 : `./${path2}`);
}
function _unsupportedInvocationPathNote(userScope) {
  const instruction = userScope ? "Move your toolfab state directory (XDG_CONFIG_HOME/APPDATA) to a path without spaces or shell metacharacters." : "Use a project tool path without spaces or shell metacharacters.";
  return `Toolfab can't check this location in a command yet. ${instruction}`;
}

// src/lib/grant-ownership.ts
import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname as dirname2, resolve as resolve2 } from "node:path";
function settingsProject(settings) {
  try {
    const target = realpathSync(settings);
    const directory = dirname2(target);
    return basename(target) === "settings.json" && basename(directory) === ".claude" ? dirname2(directory) : null;
  } catch {
    return null;
  }
}
function grantWriters(scope) {
  const home = _resolveHome();
  const roots = /* @__PURE__ */ new Set([_projectRoot(), scope.root, home, settingsProject(scope.settingsFile)]);
  const writers = [...roots].flatMap((root) => root === null ? [] : [{
    kind: "project",
    registry: _registryPathFor(root),
    settings: _settingsPathFor(root),
    homeProject: home !== null && _sameFile(root, home)
  }]);
  if (home !== null) {
    writers.unshift({ kind: "user", registry: _userRegistryPath(home), settings: _userSettingsPath(home), homeProject: false });
  }
  return writers;
}
function approvalGrant(tool, writer) {
  if (typeof tool.permissionRule === "string" && tool.permissionRule) return tool.permissionRule;
  if (writer.kind === "project") {
    const path3 = _normalizePath(tool.path);
    return path3 === null ? null : `Bash(${path3}:*)`;
  }
  const path2 = _normalizeUserRegistryPath(tool.path);
  return path2 === null ? null : `Bash(${resolve2(dirname2(writer.registry), path2)}:*)`;
}
function _hasOtherGrantOwner(scope, path2, rule) {
  const seen = [];
  for (const writer of grantWriters(scope)) {
    if (!_sameFile(writer.settings, scope.settingsFile) || seen.some((registry) => _sameFile(registry, writer.registry))) continue;
    seen.push(writer.registry);
    try {
      if (lstatSync(writer.registry, { throwIfNoEntry: false }) === void 0) continue;
    } catch {
      process.stderr.write(`Warning: could not read registry ${writer.registry}; its grants cannot be checked.
`);
      continue;
    }
    const current = _readRegistry(writer.registry);
    if (current === null) {
      process.stderr.write(`Warning: could not read registry ${writer.registry}; its grants cannot be checked.
`);
      continue;
    }
    const selected = _sameFile(writer.registry, scope.regPath) ? _findToolEntry(current.tools, path2).index : -1;
    if (current.tools.some((tool, index) => index !== selected && tool?.status === "approved" && !_isQuarantinedRegistryPath(tool.path, writer.kind, writer.homeProject) && approvalGrant(tool, writer) === rule)) {
      return true;
    }
  }
  return false;
}

// src/lib/lifecycle-target.ts
import { existsSync as existsSync2, statSync as statSync2 } from "node:fs";

// src/lib/run-rule.ts
import { posix as posix2 } from "node:path";
var _TOOL_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
function _runRuleFor(name) {
  return `Bash(toolfab run ${name}:*)`;
}
function recordedApprovalName(tool) {
  if (typeof tool.approvedName === "string" && _TOOL_NAME.test(tool.approvedName)) return tool.approvedName;
  if (typeof tool.permissionRule === "string") {
    const name = /^Bash\(toolfab run ([^:]+):\*\)$/.exec(tool.permissionRule)?.[1];
    if (name && _TOOL_NAME.test(name) && _runRuleFor(name) === tool.permissionRule) return name;
    const path3 = /^Bash\((.+):\*\)$/.exec(tool.permissionRule)?.[1];
    if (path3 !== void 0) {
      const legacyName = posix2.basename(path3.replaceAll("\\", "/"));
      if (_TOOL_NAME.test(legacyName)) return legacyName;
    }
  }
  const path2 = _normalizePath(tool.path);
  if (path2 !== null) {
    const name = posix2.basename(path2);
    if (_TOOL_NAME.test(name)) return name;
  }
  return null;
}
function _registeredToolName(tool) {
  return tool.status === "approved" ? recordedApprovalName(tool) ?? tool.name : tool.name;
}
function _wasRetiredAs(tool, name) {
  return tool.status === "retired" && recordedApprovalName(tool) === name;
}

// src/lib/suggested-command.ts
function _suggestToolfabCommand(argumentsText) {
  return `npx toolfab ${argumentsText}`;
}

// src/lib/lifecycle-target.ts
function conflictingTargets(scope, verb, name, path2, orphan) {
  const user = scope.kind === "user" ? " --user" : "";
  const preview = verb === "verify" ? "" : " --dry-run";
  return {
    ok: false,
    error: `Error: "${name}" selects both a name and a different ${orphan ? "unregistered path" : "entry"} in ${scope.kind} scope. Nothing written.
By name: \`${_suggestToolfabCommand(`${verb} --name ${name}${user}${preview}`)}\`
By path: \`${_suggestToolfabCommand(`${verb} ${_formatPathArgument(`./${path2}`)}${user}${preview}`)}\`
`
  };
}
function hasOrphanTarget(scope, path2) {
  const live = scope.scriptAbs(path2);
  if (existsSync2(live)) {
    try {
      return statSync2(live).isFile();
    } catch {
      return false;
    }
  }
  const settings = _readSettingsStrict(scope.settingsFile);
  if (!settings.ok || !_isRecord(settings.value["permissions"])) {
    return false;
  }
  const allow = settings.value["permissions"]["allow"];
  const rule = scope.legacyRuleFor(path2, live);
  return _isArray(allow) && allow.includes(rule) && !_hasOtherGrantOwner(scope, path2, rule);
}
function _resolveLifecycleTarget(scope, tools, verb, argument, requestedPath, nameOnly = false) {
  const name = argument.trim();
  const bare = _TOOL_NAME.test(name);
  if (nameOnly && !bare) {
    return { ok: false, error: `Error: --name requires a bare tool name in the ${scope.kind} registry. Nothing written.
` };
  }
  const requested = nameOnly ? { index: -1, ambiguous: false } : _findToolEntry(tools, requestedPath);
  if (requested.ambiguous) return { ok: false, error: _ambiguousEntryMessage(requestedPath) };
  if (!bare) return { ok: true, path: requestedPath, index: requested.index };
  const eligible = tools.filter((tool) => tool !== null && !_isQuarantinedRegistryPath(tool.path, scope.kind, scope.homeProject) && (verb === "revoke" || tool.status === "approved"));
  let matches = eligible.filter((tool) => _registeredToolName(tool) === name);
  if (verb === "revoke" && matches.length === 0) {
    matches = eligible.filter((tool) => {
      if (!_wasRetiredAs(tool, name)) return false;
      const path2 = scope.normalizeRegistered(tool.path);
      return path2 !== null && existsSync2(scope.scriptAbs(path2));
    });
  }
  const named2 = matches[0];
  const orphan = verb === "revoke" && !nameOnly && requested.index === -1 && matches.some((tool) => scope.normalizeRegistered(tool.path) !== requestedPath) && hasOrphanTarget(scope, requestedPath);
  const collides = requested.index !== -1 && matches.some((tool) => tools[requested.index] !== tool);
  const selectName = nameOnly || verb === "revoke";
  if (matches.length > 1 && (selectName || collides)) {
    return { ok: false, error: `Error: more than one ${scope.kind} registry entry is named "${name}". Use the recorded live path. Nothing written.
` };
  }
  if (collides || orphan) return conflictingTargets(scope, verb, name, requestedPath, orphan);
  if (selectName && named2 !== void 0) {
    const path2 = scope.normalizeRegistered(named2.path);
    if (path2 === null) {
      return { ok: false, error: `Error: the ${scope.kind} registry entry "${name}" has an invalid live path. Nothing written.
` };
    }
    const found = _findToolEntry(tools, path2);
    if (found.ambiguous) return { ok: false, error: _ambiguousEntryMessage(path2) };
    if (tools[found.index] !== named2) {
      return { ok: false, error: `Error: the ${scope.kind} registry entry "${name}" does not have a unique recorded path. Nothing written.
` };
    }
    return { ok: true, path: path2, index: found.index };
  }
  if (nameOnly) {
    if (verb === "verify" && eligible.some((tool) => tool.name === name && _registeredToolName(tool) !== name)) {
      return { ok: false, error: `Error: "${name}" is a renamed approval; revoke the approval and re-approve the new name.
` };
    }
    return { ok: false, error: `Error: no matching tool named "${name}" in the ${scope.kind} registry. Nothing written.
` };
  }
  return { ok: true, path: requestedPath, index: requested.index };
}

// src/lib/name-reservation.ts
function _nameReservationError(scope, registry, index, name) {
  const { kind, homeProject, regPath } = scope;
  for (const [i, tool] of registry.tools.entries()) {
    if (i === index || tool === null || _isQuarantinedRegistryPath(tool.path, kind, homeProject)) continue;
    if (_registeredToolName(tool) !== name) continue;
    if (scope.normalizeRegistered(tool.path) === null) {
      return `Error: the ${kind} registry entry for "${name}" in ${regPath} has an invalid path. Fix the registry first. Nothing written.
`;
    }
    if (tool.status === "approved") {
      return `Error: approved ${kind} tool "${_metadataText(tool.name ?? "(unnamed)")}" in ${regPath} holds the approved name "${name}". Revoke that entry by its recorded live path before re-drafting. Nothing written.
`;
    }
    return `Error: another entry in ${regPath} is also named "${name}". \`toolfab run\` finds a tool by name, so each name must be unique within a registry. Rename one. Nothing written.
`;
  }
  return null;
}

// src/commands/lint.ts
import { existsSync as existsSync3, readFileSync as readFileSync3 } from "node:fs";
import { spawnSync as spawnSync2 } from "node:child_process";

// src/lib/interpreter.ts
function _readShebang(text) {
  const firstLine = (text.split("\n", 1)[0] ?? "").replace(/\r$/, "");
  if (firstLine.startsWith("\uFEFF")) return { interpreter: null, missingShebang: false, firstLine, program: null };
  if (!firstLine.startsWith("#!")) return { interpreter: "bash", missingShebang: true, firstLine, program: "bash" };
  const direct = /^#![ \t]*(\/(?:[^\s/]+\/)*(bash|node))[ \t]*$/.exec(firstLine);
  const env = /^#![ \t]*\/usr\/bin\/env[ \t]+(bash|node)[ \t]*$/.exec(firstLine);
  const name = direct?.[2] ?? env?.[1];
  const interpreter = name === "bash" || name === "node" ? name : null;
  const program = direct?.[1] ?? env?.[1] ?? null;
  return { interpreter, missingShebang: false, firstLine, program: interpreter ? program : null };
}
function _isInterpreter(value) {
  return value === "bash" || value === "node";
}

// src/commands/lint.ts
var PENDING_FORGE_RULES = [
  "contract-header-present",
  "require-declares-usage",
  "side-effect-honesty",
  "timeout-discipline",
  "exit-code-map-integrity",
  "runtime-pin-and-prelude",
  "docs-drift",
  "confirm-for-severe",
  "rationale-for-authority",
  "composition-declares-inputs",
  "no-inline-config"
];
var _bashAvailable;
function bashAvailable() {
  if (_bashAvailable === void 0) {
    try {
      _bashAvailable = spawnSync2("bash", ["-c", "true"], { stdio: "ignore" }).status === 0;
    } catch {
      _bashAvailable = false;
    }
  }
  return _bashAvailable;
}
var _shellcheckAvailable;
function shellcheckAvailable() {
  if (_shellcheckAvailable === void 0) {
    try {
      _shellcheckAvailable = spawnSync2("shellcheck", ["--version"], { stdio: "ignore" }).status === 0;
    } catch {
      _shellcheckAvailable = false;
    }
  }
  return _shellcheckAvailable;
}
function _lintGate(bytes, displayPath2) {
  const errors = [];
  const warnings = [];
  const skipped = [];
  const text = bytes.toString("utf8");
  if (bytes.length === 0) {
    errors.push({ rule: "non-empty", message: `${displayPath2} is empty \u2014 there is nothing to review or promote.` });
    return { errors, warnings, pending: [...PENDING_FORGE_RULES], skipped };
  }
  if (bytes.includes(0)) {
    errors.push({
      rule: "text-script",
      message: `${displayPath2} contains NUL bytes \u2014 forged tools are text scripts, not binaries.`
    });
    return { errors, warnings, pending: [...PENDING_FORGE_RULES], skipped };
  }
  const shebang = _readShebang(text);
  const interpreter = shebang.interpreter ?? "unsupported";
  if (shebang.missingShebang) {
    warnings.push({
      rule: "shebang",
      message: `missing shebang \u2014 forged tools should declare their interpreter.`
    });
  } else if (!shebang.interpreter) {
    errors.push({ rule: "shebang", message: `unsupported interpreter shebang "${shebang.firstLine}".` });
  }
  if (interpreter === "node") {
    const result = spawnSync2(process.execPath, ["--check", "--input-type=module"], {
      input: bytes,
      stdio: ["pipe", "ignore", "pipe"]
    });
    if (result.status !== 0) {
      const stderr = (result.stderr?.toString() ?? "").trim();
      errors.push({ rule: "node-syntax", message: `node --check rejected the script or could not run${stderr ? `: ${stderr}` : "."}` });
    }
  }
  if (interpreter === "bash") {
    if (bashAvailable()) {
      const r = spawnSync2("bash", ["-n"], { input: bytes, stdio: ["pipe", "ignore", "pipe"] });
      if (r.status !== 0) {
        const stderr = (r.stderr?.toString() ?? "").trim().replace(/^bash: line /gm, "line ");
        errors.push({
          rule: "bash-syntax",
          message: `bash -n rejected the script${stderr ? `: ${stderr}` : ""}.`
        });
      }
    } else {
      skipped.push({ rule: "bash-syntax", message: "bash is not available on this machine; syntax check skipped." });
    }
    if (shellcheckAvailable()) {
      const err = spawnSync2("shellcheck", ["--severity=error", "--shell=bash", "--format=gcc", "-"], {
        input: bytes,
        stdio: ["pipe", "pipe", "ignore"]
      });
      if (err.status !== 0) {
        const lines = (err.stdout?.toString() ?? "").trim().split("\n").filter(Boolean);
        for (const line of lines) {
          errors.push({ rule: "shellcheck", message: line.replace(/^-:/, "") });
        }
        if (lines.length === 0) {
          errors.push({ rule: "shellcheck", message: `shellcheck --severity=error failed (exit ${String(err.status)}).` });
        }
      }
      const warn = spawnSync2("shellcheck", ["--severity=warning", "--shell=bash", "--format=gcc", "-"], {
        input: bytes,
        stdio: ["pipe", "pipe", "ignore"]
      });
      if (warn.status !== 0) {
        const lines = (warn.stdout?.toString() ?? "").trim().split("\n").filter(Boolean);
        const errorSet = new Set(errors.map((e) => e.message));
        for (const line of lines) {
          const msg = line.replace(/^-:/, "");
          if (!errorSet.has(msg)) warnings.push({ rule: "shellcheck", message: msg });
        }
      }
    } else {
      skipped.push({
        rule: "shellcheck",
        message: "shellcheck is not installed; static analysis skipped (install it with brew install shellcheck or apt install shellcheck)."
      });
    }
  }
  if (/^\s*read\s+(-[a-zA-Z]*p|.*\s-p\s)/m.test(text) || /\bselect\s+\w+\s+in\b/.test(text)) {
    warnings.push({
      rule: "no-interactivity",
      message: "interactive prompt detected (`read -p` / `select`) \u2014 forged tools must fail fast instead of prompting."
    });
  }
  if (/--(token|password|secret|api-key)[= ]/i.test(text)) {
    warnings.push({
      rule: "no-secret-flags",
      message: "a --token/--password/--secret style flag appears \u2014 secrets travel via files or stdin, never flags."
    });
  }
  return { errors, warnings, pending: [...PENDING_FORGE_RULES], skipped };
}
function _renderLintReport(result) {
  const lines = [];
  for (const e of result.errors) lines.push(`error   ${e.rule}: ${e.message}`);
  for (const w of result.warnings) lines.push(`warning ${w.rule}: ${w.message}`);
  for (const s of result.skipped) lines.push(`skipped ${s.rule}: ${s.message}`);
  return lines.length ? lines.join("\n") + "\n" : "";
}
var LINT_RULE_CONCEPTS_URL = "https://github.com/mike-north/toolfab/blob/main/docs/toolfab/lint-rule-concepts.md";
function skippedNote(skipped) {
  const names = [...new Set(skipped.map((finding) => finding.rule === "bash-syntax" ? "bash -n" : finding.rule))];
  return names.length ? ` (${names.join(", ")} not run)` : "";
}
function _runLint({ file }) {
  if (!existsSync3(file)) {
    process.stderr.write(`Error: ${file} does not exist.
`);
    return 1;
  }
  let bytes;
  try {
    bytes = readFileSync3(file);
  } catch (err) {
    process.stderr.write(`Error: could not read ${file}: ${_errorMessage(err)}
`);
    return 1;
  }
  const result = _lintGate(bytes, file);
  const report = _renderLintReport(result);
  if (report) process.stdout.write(report);
  process.stdout.write(
    `Assessment stopgap: this checks syntax (bash -n, or Node module syntax), shellcheck when installed, and draft sanity.
It does not check what the script reaches (commands, network, files, credentials); review that yourself.
Not checked yet: ${String(result.pending.length)} planned rules, coming with toolprep (${LINT_RULE_CONCEPTS_URL}).
` + (result.errors.length ? `FAIL: ${String(result.errors.length)} error(s) \u2014 fix in staging and re-run.
` : `PASS${result.warnings.length ? ` with ${String(result.warnings.length)} warning(s)` : ""}${skippedNote(result.skipped)}.
`)
  );
  return result.errors.length ? 1 : 0;
}

// src/commands/revoke.ts
import { existsSync as existsSync4, unlinkSync } from "node:fs";
function killAfter(step) {
  if (process.env["TOOLFAB_REVOKE_KILL_AFTER"] === step) {
    process.stderr.write(`[toolfab-revoke test fault injection] killed after step "${step}"
`);
    process.exit(9);
  }
}
function _revokeCommandFor(scope, registry, index, path2) {
  const entry = _required(registry.tools[index]);
  const name = _registeredToolName(entry);
  let argument = _formatLifecyclePathArgument(path2);
  if (typeof name === "string" && _TOOL_NAME.test(name)) {
    const requestedPath = scope.normalize(name);
    if (requestedPath !== null) {
      const selected = _resolveLifecycleTarget(scope, registry.tools, "revoke", name, requestedPath);
      if (selected.ok && selected.index === index && selected.path === path2) argument = name;
    }
  }
  return _suggestToolfabCommand(`revoke ${argument}${scope.kind === "user" ? " --user" : ""}`);
}
function _runRevoke({ rawPath, nameOnly, commit, userScope }) {
  const resolution = _resolveScope(userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const scope = resolution.scope;
  const requestedPath = scope.normalize(rawPath);
  if (!requestedPath) {
    process.stderr.write(scope.invalidPathMessage(rawPath));
    return 1;
  }
  const regPath = scope.regPath;
  let registry = null;
  if (existsSync4(regPath)) {
    registry = _readRegistry(regPath);
    if (!registry) {
      process.stderr.write(
        `Error: ${regPath} is not a valid registry (malformed JSON or missing "tools" array). Nothing written.
`
      );
      return 1;
    }
  }
  const target = _resolveLifecycleTarget(scope, registry?.tools ?? [], "revoke", rawPath, requestedPath, nameOnly);
  if (!target.ok) {
    process.stderr.write(target.error);
    return 1;
  }
  const { path: path2, index: idx } = target;
  const entry = idx !== -1 ? _required(_required(registry).tools[idx]) : null;
  const identity = entry && _registeredToolName(entry);
  const noRegistryEntryNote = registry ? `No registry entry found for "${path2}"` : `No registry found at ${regPath}`;
  const liveAbs = scope.scriptAbs(path2);
  const liveExistsNow = existsSync4(liveAbs);
  const rule = typeof entry?.permissionRule === "string" && entry.permissionRule ? entry.permissionRule : scope.legacyRuleFor(path2, liveAbs);
  const settingsFile = scope.settingsFile;
  const alreadyRetired = entry?.status === "retired";
  if (!commit) {
    const settingsPreview = _readSettingsStrict(settingsFile);
    let ruleGranted2;
    if (!settingsPreview.ok) {
      ruleGranted2 = null;
    } else {
      const permissions = _isRecord(settingsPreview.value["permissions"]) ? settingsPreview.value["permissions"] : {};
      const allowList = _isArray(permissions["allow"]) ? permissions["allow"] : null;
      ruleGranted2 = allowList?.includes(rule) ?? false;
    }
    const retained = ruleGranted2 === true && _hasOtherGrantOwner(scope, path2, rule);
    const granted = retained ? "yes (would be kept for another approval)" : ruleGranted2 ? "yes (would be removed)" : "no (already absent)";
    const ruleLine = !settingsPreview.ok ? `Permission rule: cannot determine (settings.json is malformed; revoke would fail closed and write nothing)` : `Permission rule: ${rule}
Rule currently granted: ${granted}`;
    process.stdout.write(
      [
        entry ? `Tool: ${_metadataText(identity ?? "(unnamed)")}` : `${noRegistryEntryNote} \u2014 checking for an orphaned grant/live file.`,
        `Live path: ${scope.displayPath(path2, liveAbs)}`,
        `Current status: ${_metadataText(entry?.status ?? "(no registry entry)")}`,
        ruleLine,
        `Live file present: ${liveExistsNow ? "yes (would be removed)" : "no (already absent)"}`,
        !settingsPreview.ok ? "DRY RUN \u2014 nothing written; the commit run would fail closed until settings.json is fixed." : (entry ? alreadyRetired : true) && (ruleGranted2 === false || retained) && !liveExistsNow ? "Already fully retired \u2014 revoke would be a clean no-op." : "DRY RUN \u2014 nothing written; re-run without --dry-run to apply."
      ].join("\n") + "\n"
    );
    return 0;
  }
  const settingsCheck = _readSettingsStrict(settingsFile);
  if (!settingsCheck.ok) {
    process.stderr.write(`Error: ${settingsCheck.reason} Nothing written.
`);
    return 1;
  }
  const settingsBefore = settingsCheck.value;
  const permissionsBefore = _isRecord(settingsBefore["permissions"]) ? settingsBefore["permissions"] : {};
  const allowBefore = _isArray(permissionsBefore["allow"]) ? permissionsBefore["allow"] : [];
  const ruleGranted = allowBefore.includes(rule);
  const ruleRetained = ruleGranted && _hasOtherGrantOwner(scope, path2, rule);
  const ruleRemoved = ruleGranted && !ruleRetained;
  if (ruleRemoved) {
    const allowAfter = allowBefore.filter((r) => r !== rule);
    _atomicWrite(
      settingsFile,
      _toJsonFile({
        ...settingsBefore,
        permissions: { ...permissionsBefore, allow: allowAfter }
      })
    );
  }
  killAfter("revoke-rule");
  const statusChanged = entry !== null && !alreadyRetired;
  if (statusChanged && registry) {
    const retiredEntry = { ...entry, status: "retired" };
    const toolsRetired = registry.tools.slice();
    toolsRetired[idx] = retiredEntry;
    _atomicWrite(regPath, _toJsonFile({ ...registry, tools: toolsRetired }));
  }
  killAfter("revoke-registry");
  let liveRemoved = false;
  if (liveExistsNow) {
    if (_chflagsAvailable()) {
      const nouchgResult = _tryChflags("nouchg", liveAbs);
      if (!nouchgResult.ok) {
        process.stderr.write(
          [
            `Error: could not clear the immutable flag before removing the live file.`,
            `  path: ${liveAbs}`,
            `  flag: uchg (chflags nouchg failed: ${nouchgResult.reason})`,
            `  State so far: the permission rule and registry registration are already removed \u2014`,
            `  this tool cannot be invoked via the standing grant regardless. Only the on-disk file remains.`,
            `  Remedy: run \`chflags nouchg ${_formatPathArgument(liveAbs)}\` by hand to diagnose (permissions, ownership), then re-run revoke.`
          ].join("\n") + "\n"
        );
        return 1;
      }
    }
    try {
      unlinkSync(liveAbs);
      liveRemoved = true;
    } catch (err) {
      process.stderr.write(
        [
          `Error: could not remove the live file: ${_errorMessage(err)}`,
          `  path: ${liveAbs}`,
          `  State so far: the permission rule and registry registration are already removed \u2014`,
          `  this tool cannot be invoked via the standing grant regardless. Only the on-disk file remains.`,
          `  Remedy: remove ${liveAbs} by hand, then re-run revoke to confirm convergence.`
        ].join("\n") + "\n"
      );
      return 1;
    }
  }
  killAfter("revoke-live");
  if (!ruleRemoved && !statusChanged && !liveRemoved) {
    process.stdout.write(
      entry ? `Already retired: ${_metadataText(identity ?? path2)} \u2014 nothing to do.
` : `${noRegistryEntryNote} \u2014 no stale grant or live file either. Nothing to do.
`
    );
    return 0;
  }
  process.stdout.write(
    [
      entry ? `Revoked ${_metadataText(identity ?? "(unnamed)")} (${scope.displayPath(path2, liveAbs)}):` : `Tore down orphaned capability at ${scope.displayPath(path2, liveAbs)} (no registry entry for this path):`,
      ruleRemoved ? `Removed rule from ${settingsFile} permissions.allow.` : ruleRetained ? `Kept the rule in ${settingsFile} for another approval.` : `Rule already absent from ${settingsFile} (no-op).`,
      entry ? statusChanged ? `Registry entry marked status: retired.` : `Registry entry already status: retired (no-op).` : `No registry entry to update.`,
      liveRemoved ? `Live file removed.` : `Live file already absent (no-op).`
    ].join("\n") + "\n"
  );
  return 0;
}

// src/lib/replaces.ts
function _readReplaces(value) {
  if (!Array.isArray(value) || value.length === 0) return null;
  const prefixes = [];
  for (const text of value) {
    if (typeof text !== "string" || !text.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(text.replaceAll("	", ""))) {
      return null;
    }
    prefixes.push({ text, words: text.trim().split(/\s+/) });
  }
  return prefixes;
}

// src/lib/attestation.ts
import { existsSync as existsSync5, mkdirSync as mkdirSync2, readFileSync as readFileSync4, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname as dirname3, join as join3 } from "node:path";
import { spawnSync as spawnSync3 } from "node:child_process";
var _ADMISSION_GATE_ID = "toolfab-admission";
var _ADMISSION_SUITE_NAME = "toolfab-admission";
function _attestItConfigPath(root) {
  return join3(root, ".attest-it", "config.yaml");
}
function _signerPinPath(root) {
  return join3(root, ".attest-it", "toolfab-admission-signer.json");
}
function _readSignerPin(root) {
  const path2 = _signerPinPath(root);
  if (!existsSync5(path2)) return null;
  try {
    const parsed = JSON.parse(readFileSync4(path2, "utf8"));
    if (_isRecord(parsed) && typeof parsed["slug"] === "string" && typeof parsed["publicKey"] === "string" && typeof parsed["pinnedAt"] === "string") {
      return { slug: parsed["slug"], publicKey: parsed["publicKey"], pinnedAt: parsed["pinnedAt"] };
    }
    return null;
  } catch {
    return null;
  }
}
function _writeSignerPin(root, pin) {
  const path2 = _signerPinPath(root);
  mkdirSync2(dirname3(path2), { recursive: true });
  writeFileSync2(path2, JSON.stringify(pin, null, 2) + "\n", "utf8");
}
function _extractTeamPublicKey(yamlText, slug) {
  const teamMatch = /^team:\s*$/m.exec(yamlText);
  if (!teamMatch) return null;
  const afterTeam = yamlText.slice(teamMatch.index + teamMatch[0].length);
  const lines = afterTeam.split("\n");
  let inEntry = false;
  for (const line of lines) {
    if (line.length > 0 && /^\S/.test(line)) break;
    if (new RegExp(`^ {2}${slug}:\\s*$`).test(line)) {
      inEntry = true;
      continue;
    }
    if (inEntry) {
      if (/^ {2}\S/.test(line)) break;
      const m = /^\s*publicKey:\s*(\S+)\s*$/.exec(line);
      if (m?.[1]) return m[1];
    }
  }
  return null;
}
function _isAdmissionConfigured(root) {
  const configPath = _attestItConfigPath(root);
  if (!existsSync5(configPath)) return false;
  if (!existsSync5(_signerPinPath(root))) return false;
  let text;
  try {
    text = readFileSync4(configPath, "utf8");
  } catch {
    return false;
  }
  return new RegExp(`^gates:\\n(?:.*\\n)*? {2}${_ADMISSION_GATE_ID}:\\s*$`, "m").test(text) && new RegExp(`^suites:\\n(?:.*\\n)*? {2}${_ADMISSION_SUITE_NAME}:\\s*$`, "m").test(text);
}
function _loadAdmissionState(root) {
  if (!_isAdmissionConfigured(root)) {
    return {
      ok: false,
      reason: `attest-it admission is not fully configured for this project \u2014 run \`toolfab approve --setup\``
    };
  }
  const pin = _readSignerPin(root);
  if (!pin) {
    return { ok: false, reason: `no signer pin recorded at ${_signerPinPath(root)} \u2014 run \`toolfab approve --setup\`` };
  }
  return { ok: true, pin };
}
var CLEAN_TREE_PATHSPECS = [".claude/toolfab", ".attest-it/config.yaml", ".attest-it/toolfab-admission-signer.json"];
function _checkCleanTree(root) {
  const result = spawnSync3("git", ["status", "--porcelain", "--", ...CLEAN_TREE_PATHSPECS], {
    cwd: root,
    encoding: "utf8"
  });
  if (result.error) {
    return { ok: false, reason: `could not check git status: ${result.error.message}` };
  }
  if (result.status !== 0) {
    return { ok: false, reason: `\`git status\` exited ${String(result.status)}: ${result.stderr.trim()}` };
  }
  if (result.stdout.trim().length > 0) {
    return {
      ok: false,
      reason: "the sealed surface (.claude/toolfab/) and/or the admission trust anchor (.attest-it/config.yaml, .attest-it/toolfab-admission-signer.json) has uncommitted changes \u2014 attest-it seals committed content in a clean git tree, and the trust anchor must be just as tamper-evident; commit everything, then re-seal"
    };
  }
  return { ok: true };
}
function _verifyAdmissionSeal(root, pin) {
  let spawned;
  try {
    spawned = spawnSync3("attest-it", ["verify", _ADMISSION_GATE_ID, "--json"], {
      cwd: root,
      encoding: "utf8"
    });
  } catch (err) {
    return { ok: false, reason: `could not run attest-it: ${_errorMessage(err)}` };
  }
  if (spawned.error) {
    const code = spawned.error.code;
    return {
      ok: false,
      reason: code === "ENOENT" ? "attest-it is not installed / not on PATH \u2014 install it (npm install -g attest-it) to use the admission gate" : `could not run attest-it: ${spawned.error.message}`
    };
  }
  let parsed;
  try {
    const value = JSON.parse(spawned.stdout);
    if (!_isArray(value) || !value.every(isGateResult)) throw new Error("Invalid verification result");
    parsed = value;
  } catch (err) {
    return {
      ok: false,
      reason: `\`attest-it verify --json\` produced unparseable output: ${_errorMessage(err)}. stderr: ${spawned.stderr.trim()}`
    };
  }
  const result = parsed.find((r) => r.gateId === _ADMISSION_GATE_ID);
  if (!result) {
    return { ok: false, reason: `attest-it verify returned no result for gate "${_ADMISSION_GATE_ID}"` };
  }
  if (result.state === "MISSING") {
    return {
      ok: false,
      reason: `no admission seal found for gate "${_ADMISSION_GATE_ID}" \u2014 a human must run \`attest-it run --suite ${_ADMISSION_SUITE_NAME}\` in their own terminal before promotion`
    };
  }
  if (result.state !== "VALID" || !result.seal) {
    return {
      ok: false,
      reason: `admission seal is ${result.state}${result.message ? `: ${result.message}` : ""} (AC2/AC6)`
    };
  }
  const seal = result.seal;
  if (seal.sealedBy !== pin.slug) {
    return {
      ok: false,
      reason: `admission seal was signed by "${seal.sealedBy}", which does not match the signer pinned at setup ("${pin.slug}") \u2014 promotion refuses rather than trust a working-tree-editable enrollment`
    };
  }
  let configText;
  try {
    configText = readFileSync4(_attestItConfigPath(root), "utf8");
  } catch (err) {
    return { ok: false, reason: `could not re-read attest-it config to verify the pinned signer's key: ${_errorMessage(err)}` };
  }
  const currentKey = _extractTeamPublicKey(configText, pin.slug);
  if (currentKey !== pin.publicKey) {
    return {
      ok: false,
      reason: `the "${pin.slug}" team member's public key in .attest-it/config.yaml no longer matches the key pinned at setup \u2014 promotion refuses rather than trust a working-tree-editable key swap`
    };
  }
  return { ok: true, fingerprint: seal.fingerprint, seal };
}
var PRESENCE_BACKED_KEY_TYPES = /* @__PURE__ */ new Set(["1password", "yubikey"]);
function _isPresenceBackedKeyType(type) {
  return PRESENCE_BACKED_KEY_TYPES.has(type);
}
function isGateResult(value) {
  if (!_isRecord(value) || typeof value["gateId"] !== "string" || typeof value["state"] !== "string") return false;
  if (value["message"] !== void 0 && typeof value["message"] !== "string") return false;
  const seal = value["seal"];
  return seal === void 0 || _isRecord(seal) && ["gateId", "fingerprint", "timestamp", "sealedBy", "signature"].every((key) => typeof seal[key] === "string");
}

// src/commands/approve.ts
import { spawnSync as spawnSync4 } from "node:child_process";
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
function killAfter2(step) {
  if (process.env["TOOLFAB_APPROVE_KILL_AFTER"] === step) {
    process.stderr.write(`[toolfab-approve test fault injection] killed after step "${step}"
`);
    process.exit(9);
  }
}
function maybeCorruptRegistryForTest(regPath) {
  if (process.env["TOOLFAB_APPROVE_CORRUPT_REGISTRY_STEP6"] === "1") {
    writeFileSync3(regPath, "not valid json {{{ this simulates corruption", "utf8");
  }
}
function restoreApproval(rollback) {
  for (const { path: path2, undo } of rollback.reverse()) {
    try {
      undo();
    } catch (error) {
      process.stderr.write(`Error: could not restore ${path2}: ${_errorMessage(error)}.
`);
    }
  }
}
function restoreLive(path2, placed, previous) {
  if (!readFileSync5(path2).equals(placed)) return;
  if (_chflagsAvailable()) {
    const cleared = _tryChflags("nouchg", path2);
    if (!cleared.ok) throw new Error(cleared.reason);
  }
  if (previous === null) {
    unlinkSync2(path2);
    return;
  }
  _atomicWrite(path2, previous.bytes);
  chmodSync(path2, previous.mode);
  if (previous.mode === 365) _tryChflags("uchg", path2);
}
function snapshotSettings(path2) {
  const entry = lstatSync2(path2, { throwIfNoEntry: false });
  if (entry === void 0) return null;
  if (entry.isSymbolicLink()) return { kind: "link", target: readlinkSync(path2) };
  if (!entry.isFile()) throw new Error("settings entry is not a regular file or symlink");
  return { kind: "file", bytes: readFileSync5(path2), mode: entry.mode & 4095 };
}
function restoreSettings(path2, snapshot) {
  if (snapshot === null) {
    unlinkSync2(path2);
    return;
  }
  if (snapshot.kind === "file") {
    _atomicWrite(path2, snapshot.bytes);
    chmodSync(path2, snapshot.mode);
    return;
  }
  const dir = mkdtempSync2(join4(dirname4(path2), ".toolfab-restore-"));
  try {
    const link = join4(dir, "settings");
    symlinkSync(snapshot.target, link);
    renameSync2(link, path2);
  } finally {
    rmSync2(dir, { recursive: true, force: true });
  }
}
function restoreGrant(path2, snapshot, written, added, removed) {
  const currentEntry = lstatSync2(path2, { throwIfNoEntry: false });
  if (currentEntry === void 0) return;
  if (currentEntry.isFile() && readFileSync5(path2, "utf8") === written) {
    restoreSettings(path2, snapshot);
    return;
  }
  if (added === null && removed === null) return;
  const current = _readSettingsStrict(path2);
  if (!current.ok) throw new Error(current.reason);
  const permissions = _isRecord(current.value["permissions"]) ? current.value["permissions"] : {};
  const allow = _isArray(permissions["allow"]) ? permissions["allow"] : [];
  const restored = added === null ? [...allow] : allow.filter((grant) => grant !== added);
  if (removed !== null && !restored.includes(removed)) restored.push(removed);
  if (!isDeepStrictEqual(restored, allow)) {
    _atomicWrite(path2, _toJsonFile({ ...current.value, permissions: { ...permissions, allow: restored } }));
  }
}
function migrateProtection(registry, scope) {
  const notes = [];
  for (const tool of registry.tools) {
    if (tool?.status !== "approved" || typeof tool.path !== "string") continue;
    const normalized = scope.normalizeRegistered(tool.path);
    if (!normalized) continue;
    const abs = scope.scriptAbs(normalized);
    if (!existsSync6(abs)) continue;
    let mode;
    try {
      mode = statSync3(abs).mode & 511;
    } catch {
      continue;
    }
    if (mode === 365) continue;
    try {
      chmodSync(abs, 365);
    } catch (err) {
      notes.push(`Warning: could not protect pre-existing live tool ${abs}: ${_errorMessage(err)}`);
      continue;
    }
    const flagResult = _tryChflags("uchg", abs);
    notes.push(
      flagResult.ok ? `Migrated pre-existing live tool ${abs} to 0555 + uchg.` : `Migrated pre-existing live tool ${abs} to 0555 (uchg unavailable: ${flagResult.reason}).`
    );
  }
  return notes;
}
function _runApprove({ rawPath, nameOnly, commit, userScope }) {
  const resolution = _resolveScope(userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const scope = resolution.scope;
  const requestedPath = scope.normalize(rawPath);
  if (!requestedPath) {
    process.stderr.write(scope.invalidPathMessage(rawPath));
    return 1;
  }
  const regPath = scope.regPath;
  if (!existsSync6(regPath)) {
    process.stderr.write(
      `Error: no registry found at ${regPath}. Create a draft entry first \u2014 see skills/toolfab/references/registry-schema.md. Nothing written.
`
    );
    return 1;
  }
  const registry = _readRegistry(regPath);
  if (!registry) {
    process.stderr.write(
      `Error: ${regPath} is not a valid registry (malformed JSON or missing "tools" array). Nothing written.
`
    );
    return 1;
  }
  const target = _resolveLifecycleTarget(scope, registry.tools, "approve", rawPath, requestedPath, nameOnly);
  if (!target.ok) {
    process.stderr.write(target.error);
    return 1;
  }
  const { path: path2, index: idx } = target;
  if (idx === -1) {
    process.stderr.write(
      `Error: no registry entry found with path "${path2}". This tool only pins the hash and grants the permission \u2014 it does not invent name/purpose/args/scope/replaces. Author a draft entry first (see skills/toolfab/references/registry-schema.md). Nothing written.
`
    );
    return 1;
  }
  const entry = _required(registry.tools[idx]);
  const toolName = _registeredToolName(entry);
  const proposedName = entry.name;
  if (entry.status === "approved" && typeof toolName === "string" && proposedName !== toolName) {
    const revoke = _revokeCommandFor(scope, registry, idx, path2);
    process.stderr.write(
      `Error: "${_metadataText(proposedName)}" was approved as "${toolName}". Run \`${revoke}\` and re-draft. Nothing written.
`
    );
    return 1;
  }
  const staged = _readStagedDraft(entry.staged);
  if (!staged) {
    process.stderr.write(
      `Error: registry entry "${path2}" has no "staged" draft to promote. Author the draft under the staging namespace and add a "staged" field to the entry first \u2014 see skills/toolfab/references/registry-schema.md. Nothing written.
`
    );
    return 1;
  }
  const stagedRelPath = scope.normalizeStaged(staged.path);
  if (!stagedRelPath) {
    process.stderr.write(scope.invalidStagedPathMessage(staged.path));
    return 1;
  }
  const stagedAbs = scope.stagedAbs(stagedRelPath);
  if (!existsSync6(stagedAbs)) {
    process.stderr.write(`Error: staged draft not found at ${stagedAbs}. Nothing written.
`);
    return 1;
  }
  let stagedBytes;
  try {
    stagedBytes = readFileSync5(stagedAbs);
  } catch (err) {
    process.stderr.write(`Error: could not read ${stagedAbs}: ${_errorMessage(err)}. Nothing written.
`);
    return 1;
  }
  const stagedSha = _sha256OfBytes(stagedBytes);
  const lint = _lintGate(stagedBytes, stagedAbs);
  if (lint.errors.length > 0) {
    process.stderr.write(
      `Error: the staged draft fails the proposal gate (toolfab lint). Fix it in staging and re-run.
` + _renderLintReport(lint) + `Nothing written.
`
    );
    return 1;
  }
  const lintNotes = lint.warnings.map((w) => `Lint warning: ${w.rule}: ${w.message}`);
  const interpreter = _readShebang(stagedBytes.toString("utf8")).interpreter;
  if (!interpreter) {
    process.stderr.write(`Error: the staged draft does not name an interpreter toolfab can run. Nothing written.
`);
    return 1;
  }
  const liveAbs = scope.scriptAbs(path2);
  const isRevision = existsSync6(liveAbs);
  let liveTextBefore = "";
  if (isRevision) {
    try {
      liveTextBefore = readFileSync5(liveAbs, "utf8");
    } catch {
      liveTextBefore = "";
    }
  }
  if (typeof toolName !== "string" || !_TOOL_NAME.test(toolName)) {
    process.stderr.write(
      `Error: registry entry "${path2}" needs a "name" of letters, digits, ".", "_" or "-" (not starting with "." or "-"): it is the name \`toolfab run\` runs the tool by. Nothing written.
`
    );
    return 1;
  }
  const reservation = _nameReservationError(scope, registry, idx, toolName);
  if (reservation) {
    process.stderr.write(reservation);
    return 1;
  }
  const rule = _runRuleFor(toolName);
  const declaration = _pendingReplaces(entry, staged);
  const replacements = _readReplaces(declaration);
  if (declaration !== void 0 && replacements === null) {
    process.stderr.write('Error: "replaces" must be a non-empty list of one-line command prefixes. Nothing written.\n');
    return 1;
  }
  const settingsFile = scope.settingsFile;
  const settingsExists = existsSync6(settingsFile);
  const rawSettings = settingsExists ? readRegistrylike(settingsFile) : {};
  const existingSettings = _isRecord(rawSettings) ? rawSettings : null;
  const settingsMalformed = settingsExists && existingSettings === null;
  const allowList = existingSettings && _isRecord(existingSettings["permissions"]) && _isArray(existingSettings["permissions"]["allow"]) ? existingSettings["permissions"]["allow"] : null;
  const alreadyGranted = allowList?.includes(rule) ?? false;
  const previousRule = typeof entry.permissionRule === "string" && entry.permissionRule !== rule ? entry.permissionRule : null;
  if (!commit) {
    const reviewSurface = isRevision ? _unifiedLineDiff(liveTextBefore, stagedBytes.toString("utf8")) : stagedBytes.toString("utf8");
    process.stdout.write(
      [
        `Tool: ${toolName}`,
        `Kind: ${isRevision ? "revision (diff against current live)" : "new tool (full text)"}`,
        `Live path: ${scope.displayPath(path2, liveAbs)}`,
        `Staged draft: ${staged.path}${staged.note ? ` \u2014 ${_metadataText(staged.note)}` : ""}`,
        `Computed sha256 (staged): ${stagedSha}`,
        `Interpreter: ${interpreter}`,
        `Permission rule: ${rule}`,
        ...replacements ? ["Replacement prefixes:", ...replacements.map(({ text }) => `  ${text}`)] : [],
        ...previousRule !== null && allowList?.includes(previousRule) && !_hasOtherGrantOwner(scope, path2, previousRule) ? [`Previous rule to remove: ${_metadataText(previousRule)}`] : [],
        `Already in settings.json: ${settingsMalformed ? "unknown (settings.json is not valid JSON \u2014 the commit run will refuse until it is fixed)" : alreadyGranted ? "yes" : "no"}`,
        ...lintNotes,
        "",
        "--- review surface ---",
        reviewSurface,
        "--- end review surface ---",
        "",
        "DRY RUN \u2014 nothing written; re-run without --dry-run to apply."
      ].join("\n") + "\n"
    );
    return 0;
  }
  const settingsCheck = _readSettingsStrict(settingsFile);
  if (!settingsCheck.ok) {
    process.stderr.write(`Error: ${settingsCheck.reason} Nothing written.
`);
    return 1;
  }
  const admissionNotes = [];
  if (scope.kind === "project" && _isAdmissionConfigured(scope.root)) {
    const dirty = _checkCleanTree(scope.root);
    if (!dirty.ok) {
      process.stderr.write(`Error: admission refused \u2014 ${dirty.reason}. Nothing written.
`);
      return 1;
    }
    const admission = _loadAdmissionState(scope.root);
    if (!admission.ok) {
      process.stderr.write(`Error: admission refused \u2014 ${admission.reason}. Nothing written.
`);
      return 1;
    }
    const interactive = process.stdin.isTTY && process.stdout.isTTY;
    const sealCommand = `attest-it run --suite ${_ADMISSION_SUITE_NAME}`;
    if (interactive && process.env["TOOLFAB_ATTEST_IT_SKIP_RUN"] !== "1") {
      process.stdout.write(`
Sealing admission \u2014 running \`${sealCommand}\` in this terminal:

`);
      const sealResult = spawnSync4("attest-it", ["run", "--suite", _ADMISSION_SUITE_NAME], {
        cwd: scope.root,
        stdio: "inherit"
      });
      if (sealResult.error || sealResult.status !== 0) {
        process.stderr.write(
          `
Error: admission sealing did not complete successfully. Nothing written.
`
        );
        return 1;
      }
    } else {
      const pollMs = Number(process.env["TOOLFAB_ATTEST_IT_POLL_MS"] ?? "2000");
      const pollAttempts = Number(process.env["TOOLFAB_ATTEST_IT_POLL_ATTEMPTS"] ?? "3");
      process.stdout.write(
        [
          "",
          "This tool is not the human sealing this admission (no interactive terminal here).",
          `Run this yourself, in your OWN terminal, then re-run approve:`,
          "",
          `  ${sealCommand}`,
          "",
          `Polling for the resulting seal (${String(pollAttempts)} attempt(s), ${String(pollMs)}ms apart)...`
        ].join("\n") + "\n"
      );
      let found = false;
      let lastReason = "no seal check ran";
      for (let attempt = 0; attempt < pollAttempts; attempt++) {
        const check2 = _verifyAdmissionSeal(scope.root, admission.pin);
        if (check2.ok) {
          found = true;
          break;
        }
        lastReason = check2.reason;
        if (attempt < pollAttempts - 1) {
          sleepSync(pollMs);
        }
      }
      if (!found) {
        process.stderr.write(
          `
Error: no valid admission seal appeared (${lastReason}). Run \`${sealCommand}\` in your own terminal, then re-run approve. Nothing written.
`
        );
        return 1;
      }
    }
    const verifyResult = _verifyAdmissionSeal(scope.root, admission.pin);
    if (!verifyResult.ok) {
      process.stderr.write(`Error: admission refused \u2014 ${verifyResult.reason}. Nothing written.
`);
      return 1;
    }
    admissionNotes.push(
      `Admission sealed and verified (attest-it gate "${_ADMISSION_SUITE_NAME}", fingerprint ${verifyResult.fingerprint}).`
    );
  }
  const rollback = [];
  let action = "preserve the current live script";
  let grantNotes;
  let placedSha;
  let placedInterpreter;
  let uchgResult;
  let staleRegistryNote = null;
  try {
    const previousLive = isRevision ? { bytes: readFileSync5(liveAbs), mode: statSync3(liveAbs).mode & 4095 } : null;
    if (isRevision && _chflagsAvailable()) {
      const cleared = _tryChflags("nouchg", liveAbs);
      if (!cleared.ok) {
        process.stderr.write(
          [
            `Error: could not clear the immutable flag before promotion.`,
            `  path: ${liveAbs}`,
            `  flag: uchg (chflags nouchg failed: ${cleared.reason})`,
            `  Live is untouched.`,
            `  Remedy: run \`chflags nouchg ${_formatPathArgument(liveAbs)}\` by hand to diagnose (permissions, ownership), then re-run approve.`
          ].join("\n") + "\n"
        );
        return 1;
      }
    }
    killAfter2("nouchg");
    let placed = false;
    rollback.push({ path: liveAbs, undo() {
      if (placed) restoreLive(liveAbs, stagedBytes, previousLive);
      else if (previousLive?.mode === 365) _tryChflags("uchg", liveAbs);
    } });
    action = `place the staged script at ${liveAbs}`;
    _atomicWrite(liveAbs, stagedBytes);
    placed = true;
    killAfter2("place");
    action = `protect the staged script at ${liveAbs}`;
    chmodSync(liveAbs, 365);
    uchgResult = _tryChflags("uchg", liveAbs);
    killAfter2("mode");
    action = `pin the staged script at ${liveAbs}`;
    const placedBytes = readFileSync5(liveAbs);
    if (!placedBytes.equals(stagedBytes)) throw new Error("the placed script differs from the staged bytes");
    placedSha = _sha256OfBytes(placedBytes);
    placedInterpreter = _readShebang(placedBytes.toString("utf8")).interpreter;
    if (!placedInterpreter) throw new Error("the placed script does not name a supported interpreter");
    action = `write the grant in ${settingsFile}`;
    const freshSettings = _readSettingsStrict(settingsFile);
    if (!freshSettings.ok) throw new Error(freshSettings.reason);
    const { value: settingsBefore } = freshSettings;
    const permissions = _isRecord(settingsBefore["permissions"]) ? settingsBefore["permissions"] : {};
    const allowBefore = _isArray(permissions["allow"]) ? permissions["allow"] : [];
    const previousGrant = previousRule !== null && allowBefore.includes(previousRule) ? previousRule : null;
    const removed = previousGrant !== null && !_hasOtherGrantOwner(scope, path2, previousGrant) ? previousGrant : null;
    const allowKept = removed === null ? allowBefore : allowBefore.filter((grant) => grant !== removed);
    const added = allowKept.includes(rule) ? null : rule;
    const allowAfter = added === null ? allowKept : [...allowKept, added];
    const settingsWritten = _toJsonFile({ ...settingsBefore, permissions: { ...permissions, allow: allowAfter } });
    if (added !== null || removed !== null) {
      const saved = snapshotSettings(settingsFile);
      rollback.push({
        path: settingsFile,
        undo() {
          restoreGrant(settingsFile, saved, settingsWritten, added, removed);
        }
      });
      _atomicWrite(settingsFile, settingsWritten);
    }
    grantNotes = [added === null ? `Rule already present in ${settingsFile} (no-op).` : `Added rule to ${settingsFile} permissions.allow.`];
    if (removed !== null) {
      grantNotes.push(`Removed the previous rule ${removed}.`);
    } else if (previousGrant !== null) {
      grantNotes.push(`Kept the previous rule ${previousGrant} because another approved tool uses it.`);
    }
    killAfter2("rule");
    action = `publish the approval in ${regPath}`;
    maybeCorruptRegistryForTest(regPath);
    const current = _readRegistry(regPath);
    if (current === null) {
      staleRegistryNote = `Warning: ${regPath} could not be re-read as a valid registry after the grant write. Falling back to the registry read at the start of approval.`;
    }
    const publication = current ?? registry;
    const selected = _findToolEntry(publication.tools, path2);
    if (selected.ambiguous || !isDeepStrictEqual(publication.tools[selected.index], entry)) {
      throw new Error("the registry entry changed during approval");
    }
    if (_nameReservationError(scope, publication, selected.index, toolName)) {
      throw new Error("another registry entry reserved the tool name during approval");
    }
    const { staged: _staged, ...withoutStaged } = entry;
    const approvedEntry = {
      ...withoutStaged,
      ...replacements ? { replaces: replacements.map(({ text }) => text) } : {},
      path: path2,
      status: "approved",
      approvedName: toolName,
      approvedSha256: placedSha,
      interpreter: placedInterpreter,
      permissionRule: rule
    };
    const finalTools = publication.tools.slice();
    finalTools[selected.index] = approvedEntry;
    _atomicWrite(regPath, _toJsonFile({ ...publication, tools: finalTools }));
  } catch (error) {
    process.stderr.write(`Error: could not ${action}: ${_errorMessage(error)}. The draft is still staged. Re-run approve after fixing the issue.
`);
    restoreApproval(rollback);
    return 1;
  }
  const migrationNotes = migrateProtection(registry, scope);
  let stagingRemoved = false;
  try {
    if (existsSync6(stagedAbs)) unlinkSync2(stagedAbs);
    stagingRemoved = true;
  } catch (err) {
    process.stderr.write(`Warning: could not remove staged draft ${stagedAbs}: ${_errorMessage(err)}
`);
  }
  process.stdout.write(
    [
      ...admissionNotes,
      ...migrationNotes,
      ...staleRegistryNote ? [staleRegistryNote] : [],
      ...lintNotes,
      `Promoted ${staged.path} -> ${scope.displayPath(path2, liveAbs)}`,
      `Pinned: status=approved, approvedSha256=${placedSha}, interpreter=${placedInterpreter}`,
      `permissionRule set to: ${rule}`,
      ...grantNotes,
      `Live file mode: 0555${uchgResult.ok ? " + uchg" : ` (uchg unavailable: ${uchgResult.reason})`}.`,
      ...stagingRemoved ? ["Staging draft removed."] : []
    ].join("\n") + "\n"
  );
  return 0;
}
function readRegistrylike(path2) {
  try {
    return JSON.parse(readFileSync5(path2, "utf8"));
  } catch {
    return null;
  }
}

// src/commands/approve-setup.ts
import { existsSync as existsSync7, mkdirSync as mkdirSync3, readFileSync as readFileSync6, writeFileSync as writeFileSync4 } from "node:fs";
import { dirname as dirname5 } from "node:path";
function defaultConfigYaml() {
  return `version: 1
settings:
  maxAgeDays: 365
  publicKeyPath: .attest-it/pubkey.pem
  attestationsPath: .attest-it/attestations.json
  sealsPath: .attest-it/seals.yaml
team: {}
gates: {}
suites: {}
`;
}
function yamlSectionHasEntry(yamlText, key, slug) {
  const keyMatch = new RegExp(`^${key}:.*$`, "m").exec(yamlText);
  if (!keyMatch) return false;
  const after = yamlText.slice(keyMatch.index + keyMatch[0].length);
  for (const line of after.split("\n")) {
    if (line.length > 0 && /^\S/.test(line)) break;
    if (new RegExp(`^ {2}${slug}:\\s*$`).test(line)) return true;
  }
  return false;
}
function upsertYamlBlock(yamlText, key, slug, block) {
  const lines = yamlText.split("\n");
  const keyLineIdx = lines.findIndex((l) => l === `${key}:` || l.startsWith(`${key}: {}`));
  const indented = block.split("\n").map((l) => l.length > 0 ? `    ${l}` : l).join("\n");
  const entry = `  ${slug}:
${indented}`;
  if (keyLineIdx === -1) {
    return yamlText.trimEnd() + `
${key}:
${entry}
`;
  }
  if (lines[keyLineIdx] === `${key}: {}`) {
    lines[keyLineIdx] = `${key}:`;
    lines.splice(keyLineIdx + 1, 0, entry);
    return lines.join("\n");
  }
  let end = keyLineIdx + 1;
  while (end < lines.length && (lines[end] === "" || /^\s/.test(lines[end] ?? ""))) end++;
  lines.splice(end, 0, entry);
  return lines.join("\n");
}
async function _runApproveSetup({ root }) {
  let attestIt;
  try {
    attestIt = await import("attest-it");
  } catch (err) {
    process.stderr.write(
      `Error: could not load the \`attest-it\` library (${_errorMessage(err)}). This installation of toolfab cannot resolve it from node_modules. Either run \`toolfab approve --setup\` from an npm-installed toolfab (which declares attest-it as a dependency), or hand-author .attest-it/config.yaml per docs/toolfab/attest-it-admission.md and plugins/toolfab/skills/toolfab/references/registry-schema.md. Nothing written.
`
    );
    return 1;
  }
  const { getActiveIdentity, loadLocalConfigSync } = attestIt;
  let local;
  try {
    local = loadLocalConfigSync();
  } catch (err) {
    process.stderr.write(
      `Error: could not read the local attest-it identity config: ${_errorMessage(err)}. Run \`attest-it identity create\` first. Nothing written.
`
    );
    return 1;
  }
  if (!local) {
    process.stderr.write(
      `Error: no attest-it identity found. Run \`attest-it identity create\` (as the human who will seal admissions), then re-run \`toolfab approve --setup\`. Nothing written.
`
    );
    return 1;
  }
  const identity = getActiveIdentity(local);
  if (!identity) {
    process.stderr.write(
      `Error: attest-it has no ACTIVE identity (local config's activeIdentity does not resolve). Run \`attest-it identity use <slug>\`. Nothing written.
`
    );
    return 1;
  }
  if (!_isPresenceBackedKeyType(identity.privateKey.type)) {
    process.stderr.write(
      `Error: the active attest-it identity "${identity.name}" is backed by a "${identity.privateKey.type}" key, which does not demand a per-signature human-presence action (hardware touch / biometric) on every use. Admission requires 1Password or YubiKey identities (attest-it's own docs: 1Password re-authenticates via a fresh PTY on every retrieval; YubiKey requires the physical device on every decrypt). Create a presence-backed identity and re-run \`toolfab approve --setup\`. Nothing written.
`
    );
    return 1;
  }
  const existingPin = _readSignerPin(root);
  if (existingPin && (existingPin.slug !== identity.name || existingPin.publicKey !== identity.publicKey)) {
    process.stderr.write(
      `Error: this project already has a signer pinned ("${existingPin.slug}"), which differs from the active attest-it identity ("${identity.name}"). Rotating the admission signer is a human decision: remove ${_signerPinPath(root)} explicitly first if this rotation is intended. Nothing written.
`
    );
    return 1;
  }
  const configPath = _attestItConfigPath(root);
  mkdirSync3(dirname5(configPath), { recursive: true });
  let yamlText = existsSync7(configPath) ? readFileSync6(configPath, "utf8") : defaultConfigYaml();
  const notes = [];
  if (!yamlSectionHasEntry(yamlText, "team", identity.name)) {
    yamlText = upsertYamlBlock(
      yamlText,
      "team",
      identity.name,
      [
        `name: ${identity.name}`,
        ...identity.email ? [`email: ${identity.email}`] : [],
        ...identity.github ? [`github: ${identity.github}`] : [],
        `publicKey: ${identity.publicKey}`,
        `publicKeyAlgorithm: ed25519`
      ].join("\n")
    );
    notes.push(`Added team member "${identity.name}" to ${configPath}.`);
  }
  if (!yamlSectionHasEntry(yamlText, "gates", _ADMISSION_GATE_ID)) {
    yamlText = upsertYamlBlock(
      yamlText,
      "gates",
      _ADMISSION_GATE_ID,
      [
        `name: Toolfab admission`,
        `description: Cryptographic admission gate for staged toolfab tools (docs/toolfab/attest-it-admission.md)`,
        `authorizedSigners:`,
        `  - ${identity.name}`,
        `fingerprint:`,
        `  paths:`,
        `    - .claude/toolfab`,
        `  exclude:`,
        `    - "**/history.jsonl"`,
        `    - "**/*.local.*"`,
        `maxAge: 365d`
      ].join("\n")
    );
    notes.push(`Added gate "${_ADMISSION_GATE_ID}" to ${configPath}.`);
  }
  if (!yamlSectionHasEntry(yamlText, "suites", _ADMISSION_SUITE_NAME)) {
    yamlText = upsertYamlBlock(
      yamlText,
      "suites",
      _ADMISSION_SUITE_NAME,
      [
        `gate: ${_ADMISSION_GATE_ID}`,
        `description: Re-lints every staged draft with the same proposal gate \`toolfab approve\` enforces`,
        `command: for f in .claude/toolfab/staging/*; do [ -f "$f" ] && toolfab lint "$f" || true; done`,
        `interactive: true`
      ].join("\n")
    );
    notes.push(`Added suite "${_ADMISSION_SUITE_NAME}" to ${configPath}.`);
  }
  writeFileSync4(configPath, yamlText.endsWith("\n") ? yamlText : yamlText + "\n", "utf8");
  if (!existingPin) {
    _writeSignerPin(root, {
      slug: identity.name,
      publicKey: identity.publicKey,
      pinnedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    notes.push(`Pinned signer "${identity.name}" at ${_signerPinPath(root)}.`);
  }
  if (notes.length === 0) {
    process.stdout.write(
      `Admission already configured for signer "${identity.name}" \u2014 nothing to do (idempotent).
`
    );
    return 0;
  }
  process.stdout.write(
    [
      ...notes,
      "",
      "Admission is now configured for this project. A project-scope promotion checks the seal",
      "when the gate, suite and signer-pin file are detected; otherwise promotion skips admission.",
      "While admission is selected, commit the staged draft and registry entry, then run",
      `\`attest-it run --suite ${_ADMISSION_SUITE_NAME}\` yourself (in your own terminal) before approving.`
    ].join("\n") + "\n"
  );
  return 0;
}

// src/commands/verify.ts
import { existsSync as existsSync8 } from "node:fs";

// src/lib/replacement-migration.ts
function _replacementMigrationProblem(tool, userScope) {
  if (tool?.status !== "approved" || tool.replaces !== void 0 || tool.covers == null || Array.isArray(tool.covers) && tool.covers.length === 0) {
    return null;
  }
  const scope = userScope ? " --user" : "";
  return `Legacy covers remains active; prepare a replaces declaration with \`${_suggestToolfabCommand(`draft <name>${scope} --replaces '<prefix>'`)}\`, then preview and approve the staged revision.`;
}

// src/commands/verify.ts
function _verifyTool(tool, scope) {
  const name = _metadataText((tool ? _registeredToolName(tool) : null) ?? "(unnamed)");
  const rawToolPath = tool?.path ?? "(no path)";
  if (tool?.status === "retired") {
    return { status: "retired", name, path: _metadataText(rawToolPath) };
  }
  if (tool?.status !== "approved") {
    return { status: "draft", name, path: _metadataText(rawToolPath) };
  }
  const path2 = scope.normalizeRegistered(rawToolPath);
  if (!path2) {
    return { status: "MISSING", name: _metadataText(tool.name ?? "(unnamed)"), path: _metadataText(rawToolPath) };
  }
  if (typeof tool.name === "string" && tool.name !== name) return { status: "RENAMED", name, path: path2 };
  const abs = scope.scriptAbs(path2);
  if (!existsSync8(abs)) {
    return { status: "MISSING", name, path: path2 };
  }
  let sha;
  try {
    sha = _sha256OfFile(abs);
  } catch {
    return { status: "MISSING", name, path: path2 };
  }
  return sha === tool.approvedSha256 ? { status: "OK", name, path: path2 } : { status: "DRIFTED", name, path: path2 };
}
var STATUS_PAD = {
  OK: "OK       ",
  DRIFTED: "DRIFTED  ",
  MISSING: "MISSING  ",
  RENAMED: "RENAMED  ",
  draft: "draft    ",
  retired: "retired  "
};
function _runVerify({ rawPath, nameOnly, userScope }) {
  const resolution = _resolveScope(userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const scope = resolution.scope;
  const regPath = scope.regPath;
  if (!existsSync8(regPath)) {
    process.stderr.write(`Error: no registry found at ${regPath}.
`);
    return 1;
  }
  const registry = _readRegistry(regPath);
  if (!registry) {
    process.stderr.write(`Error: ${regPath} is not a valid registry (malformed JSON or missing "tools" array).
`);
    return 1;
  }
  let tools = scope.homeProject ? registry.tools.filter((tool) => !_isLegacyUserRegistryPath(tool?.path)) : registry.tools;
  if (rawPath !== void 0 && rawPath !== "") {
    const requestedPath = scope.normalize(rawPath);
    if (!requestedPath) {
      process.stderr.write(`Error: invalid path "${rawPath}".
`);
      return 1;
    }
    const target = _resolveLifecycleTarget(scope, registry.tools, "verify", rawPath, requestedPath, nameOnly);
    if (!target.ok) {
      process.stderr.write(target.error);
      return 1;
    }
    if (target.index === -1) {
      process.stderr.write(`Error: no registry entry found with path "${target.path}".
`);
      return 1;
    }
    tools = [registry.tools[target.index] ?? null];
  }
  let anyBad = false;
  for (const tool of tools) {
    const line = _verifyTool(tool, scope);
    const migration = _replacementMigrationProblem(tool, userScope);
    if (line.status === "DRIFTED" || line.status === "MISSING" || line.status === "RENAMED") anyBad = true;
    process.stdout.write(`${STATUS_PAD[line.status]}${line.name}	${line.path}
`);
    if (line.status === "RENAMED") process.stderr.write(`Error: ${line.name} was renamed; revoke the approval and re-approve the new name.
`);
    if (migration) process.stderr.write(`Warning: ${line.name}: ${migration}
`);
  }
  return anyBad ? 1 : 0;
}

// src/commands/list.ts
import { existsSync as existsSync10, lstatSync as lstatSync4, opendirSync, statSync as statSync5 } from "node:fs";
import { join as join6, relative, resolve as resolve4 } from "node:path";

// src/commands/run.ts
import {
  appendFileSync,
  existsSync as existsSync9,
  lstatSync as lstatSync3,
  mkdirSync as mkdirSync4,
  mkdtempSync as mkdtempSync3,
  readdirSync,
  readFileSync as readFileSync7,
  renameSync as renameSync3,
  rmSync as rmSync3,
  statSync as statSync4,
  writeFileSync as writeFileSync5
} from "node:fs";
import { spawn } from "node:child_process";
import { join as join5, resolve as resolve3 } from "node:path";
import { constants } from "node:os";
var EXIT_REFUSED = 126;
var EXIT_NOT_FOUND = 127;
function named(tools, name) {
  return tools.filter((t) => t !== null && _registeredToolName(t) === name);
}
function select(name, projectDir, home, userStateDir) {
  const userRegPath = join5(userStateDir, "registry.json");
  if (projectDir) {
    const regPath = _registryPathFor(projectDir);
    const stateDir = join5(projectDir, ".claude", "toolfab");
    const isUserRegistry = _sameFile(regPath, userRegPath);
    if (!isUserRegistry && existsSync9(regPath)) {
      const registry = _readRegistry(regPath);
      if (!registry) {
        return {
          ok: false,
          notFound: false,
          error: `Error: the project registry ${regPath} is not valid JSON with a "tools" array, so no tool runs until it is fixed.
`
        };
      }
      const homeProject = _sameFile(projectDir, home);
      const matches = named(registry.tools, name).filter((tool) => !_isQuarantinedRegistryPath(tool.path, "project", homeProject));
      if (matches.length > 1) {
        return { ok: false, notFound: false, error: `Error: more than one project registry entry is named "${name}". Edit ${regPath} so exactly one is.
` };
      }
      const [entry] = matches;
      if (entry) {
        const path2 = _normalizePath(entry.path);
        if (!path2) return { ok: false, notFound: false, error: `Error: the project entry "${name}" has an invalid path, so it cannot run.
` };
        return { ok: true, tool: { entry, scope: "project", abs: join5(projectDir, path2), stateDir } };
      }
    }
  }
  if (existsSync9(userRegPath)) {
    const registry = _readRegistry(userRegPath);
    if (!registry) {
      return { ok: false, notFound: false, error: `Error: the user registry ${userRegPath} is not valid JSON with a "tools" array.
` };
    }
    const matches = named(registry.tools, name).filter((tool) => !_isQuarantinedRegistryPath(tool.path, "user"));
    if (matches.length > 1) {
      return { ok: false, notFound: false, error: `Error: more than one user registry entry is named "${name}". Edit ${userRegPath} so exactly one is.
` };
    }
    const [entry] = matches;
    if (entry) {
      const path2 = _normalizeUserRegistryPath(entry.path);
      if (!path2) return { ok: false, notFound: false, error: `Error: the user entry "${name}" has an invalid path, so it cannot run.
` };
      return { ok: true, tool: { entry, scope: "user", abs: join5(userStateDir, path2), stateDir: userStateDir } };
    }
  }
  const where = projectDir ? `the project registry (${_registryPathFor(projectDir)}) or the user registry` : `the user registry. No project is known here (TOOLFAB_PROJECT_DIR, CLAUDE_PROJECT_DIR and CURSOR_PROJECT_DIR are unset), so project tools were not looked up. In an agent session, the toolfab plugin's SessionStart hook sets it; restart the session if the plugin was installed after it began. When you run a tool yourself in a terminal, pass --project <dir> before the name`;
  return { ok: false, notFound: true, error: `Error: no tool named "${name}" in ${where}.
` };
}
var LOG_MAX_LINES = 2e3;
var LOG_KEEP_LINES = 1500;
function logRun(stateDir, line) {
  try {
    mkdirSync4(stateDir, { recursive: true });
    const gitignore = join5(stateDir, ".gitignore");
    const log = join5(stateDir, "runs.jsonl");
    if ([gitignore, log].some((path2) => existsSync9(path2) && lstatSync3(path2).isSymbolicLink())) return;
    const ignored = existsSync9(gitignore) ? readFileSync7(gitignore, "utf8") : "";
    if (!ignored.split("\n").includes("runs.jsonl")) {
      writeFileSync5(gitignore, `${ignored}${ignored && !ignored.endsWith("\n") ? "\n" : ""}runs.jsonl
`);
    }
    appendFileSync(log, `${JSON.stringify(line)}
`);
    const lines = readFileSync7(log, "utf8").split("\n").filter(Boolean);
    if (lines.length > LOG_MAX_LINES) writeFileSync5(log, `${lines.slice(-LOG_KEEP_LINES).join("\n")}
`);
  } catch {
  }
}
function check(tool, name) {
  const { entry } = tool;
  if (entry.status !== "approved") {
    return { ok: false, sha256: null, error: `Error: "${name}" is ${_metadataText(entry.status ?? "unknown")}, not approved, so it cannot run.
` };
  }
  let bytes;
  try {
    bytes = readFileSync7(tool.abs);
  } catch (err) {
    return { ok: false, sha256: null, error: `Error: could not read "${name}" at ${tool.abs}: ${_errorMessage(err)}.
` };
  }
  const sha256 = _sha256OfBytes(bytes);
  if (sha256 !== entry.approvedSha256) {
    return {
      ok: false,
      sha256,
      error: `Error: "${name}" (${tool.abs}) has changed since it was approved (sha256 mismatch), so it does not run. Re-review it and approve it again.
`
    };
  }
  if (!_isInterpreter(entry.interpreter)) {
    return {
      ok: false,
      sha256,
      error: `Error: "${name}" has no pinned interpreter in its registry entry. Approve it again so approve pins the interpreter from its shebang.
`
    };
  }
  const shebang = _readShebang(bytes.toString("utf8"));
  if (shebang.interpreter !== entry.interpreter || !shebang.program) {
    return {
      ok: false,
      sha256,
      error: `Error: "${name}" names the interpreter "${entry.interpreter}" in the registry, but its reviewed first line says otherwise ("${shebang.firstLine}"). Approve it again.
`
    };
  }
  const program = entry.interpreter === "node" ? process.execPath : shebang.program;
  return { ok: true, bytes, interpreter: entry.interpreter, program, sha256 };
}
function _runRefusal(entry, scope) {
  const path2 = scope.normalizeRegistered(entry.path);
  if (!path2) return "invalid registered path";
  const name = _registeredToolName(entry);
  if (typeof name !== "string" || !_TOOL_NAME.test(name)) return "invalid tool name";
  const result = check({ entry, scope: scope.kind, abs: scope.scriptAbs(path2), stateDir: scope.stateDir }, name);
  return result.ok ? null : result.error.trim();
}
var STALE_COPY_MS = 7 * 24 * 60 * 60 * 1e3;
function privateCopy(bytes, name, userStateDir) {
  let dir;
  try {
    const root = join5(userStateDir, "run");
    mkdirSync4(root, { recursive: true, mode: 448 });
    const pkg = join5(root, "package.json");
    if (!existsSync9(pkg) || lstatSync3(pkg).isSymbolicLink() || readFileSync7(pkg, "utf8") !== "{}\n") {
      const tmp = mkdtempSync3(join5(root, "p-"));
      writeFileSync5(join5(tmp, "package.json"), "{}\n");
      renameSync3(join5(tmp, "package.json"), pkg);
      rmSync3(tmp, { recursive: true, force: true });
    }
    sweepStaleCopies(root);
    dir = mkdtempSync3(join5(root, "r-"));
    const file = join5(dir, name.replace(/\..*$/, ""));
    writeFileSync5(file, bytes, { mode: 256, flag: "wx" });
    if (!readFileSync7(file).equals(bytes)) {
      rmSync3(dir, { recursive: true, force: true });
      return "the private copy of the tool did not match the verified bytes";
    }
    return { dir, file };
  } catch (err) {
    if (dir) rmSync3(dir, { recursive: true, force: true });
    return _errorMessage(err);
  }
}
function sweepStaleCopies(root) {
  const now = Date.now();
  for (const entry of readdirSync(root)) {
    if (!entry.startsWith("r-")) continue;
    const path2 = join5(root, entry);
    try {
      if (now - statSync4(path2).mtimeMs > STALE_COPY_MS) rmSync3(path2, { recursive: true, force: true });
    } catch {
    }
  }
}
var FORWARDED = ["SIGTERM", "SIGHUP", "SIGQUIT"];
function runInterpreter(program, file, args) {
  return new Promise((done2) => {
    const child = spawn(program, [file, ...args], { stdio: "inherit" });
    const ignoreInterrupt = () => void 0;
    const forward = (signal) => {
      child.kill(signal);
    };
    process.on("SIGINT", ignoreInterrupt);
    for (const signal of FORWARDED) process.on(signal, forward);
    const finish = (result) => {
      process.off("SIGINT", ignoreInterrupt);
      for (const signal of FORWARDED) process.off(signal, forward);
      done2(result);
    };
    child.once("error", finish);
    child.once("close", (status, signal) => {
      const signo = signal ? constants.signals[signal] : void 0;
      finish(status ?? (signo !== void 0 ? 128 + signo : 1));
    });
  });
}
async function _runTool({ name, args, projectDir }) {
  if (!_TOOL_NAME.test(name)) {
    process.stderr.write(`Error: "${name}" is not a tool name. Pass the name from the registry, not a path.
`);
    return EXIT_NOT_FOUND;
  }
  const sessionProject = _sessionProjectDir();
  if (projectDir && _hostNamesProject()) {
    process.stderr.write(
      `Error: this session's project is ${sessionProject ?? "named by the host"}, so --project is refused: an agent session runs only its own project's tools. --project is for running a tool yourself outside an agent session.
`
    );
    return EXIT_REFUSED;
  }
  const home = _resolveHome();
  if (!home) {
    process.stderr.write(`Error: could not resolve the home directory, where toolfab keeps the private copy a tool runs from.
`);
    return EXIT_REFUSED;
  }
  const userStateDir = _userStateDir(home, process.env, process.platform);
  const project = projectDir ? resolve3(projectDir) : sessionProject;
  const selection = select(name, project, home, userStateDir);
  const started = Date.now();
  if (!selection.ok) {
    process.stderr.write(selection.error);
    return selection.notFound ? EXIT_NOT_FOUND : EXIT_REFUSED;
  }
  const { tool } = selection;
  const record = (outcome, exitCode, sha256) => {
    logRun(tool.stateDir, {
      ts: (/* @__PURE__ */ new Date()).toISOString(),
      name,
      scope: tool.scope,
      sha256,
      argc: args.length,
      outcome,
      exitCode,
      durationMs: Date.now() - started
    });
  };
  const checked = check(tool, name);
  if (!checked.ok) {
    record("refused", null, checked.sha256);
    process.stderr.write(checked.error);
    return EXIT_REFUSED;
  }
  const copy = privateCopy(checked.bytes, name, userStateDir);
  if (typeof copy === "string") {
    record("refused", null, checked.sha256);
    process.stderr.write(`Error: could not prepare "${name}" to run: ${copy}.
`);
    return EXIT_REFUSED;
  }
  let result;
  try {
    result = await runInterpreter(checked.program, copy.file, args);
  } finally {
    rmSync3(copy.dir, { recursive: true, force: true });
  }
  if (result instanceof Error) {
    record("refused", null, checked.sha256);
    process.stderr.write(`Error: could not start ${checked.program} for "${name}": ${result.message}.
`);
    return EXIT_REFUSED;
  }
  record("ran", result, checked.sha256);
  return result;
}

// src/commands/list.ts
var MAX_INVENTORY_ENTRIES = 1e4;
function inspectDirectories(kind, root, stateDir, scope, registry, budget) {
  const claimed = /* @__PURE__ */ new Set();
  if (scope) for (const entry of registry?.tools ?? []) {
    if (!entry) continue;
    const live = scope.normalizeRegistered(entry.path);
    if (live) claimed.add(resolve4(scope.scriptAbs(live)));
    const stagedPath = scope.normalizeStaged(_readStagedDraft(entry.staged)?.path);
    if (stagedPath) claimed.add(resolve4(scope.stagedAbs(stagedPath)));
  }
  const directories = kind === "project" ? [join6(root, "scripts", _USER_LIVE_DIR), join6(root, "scripts", "agent-tools"), join6(stateDir, "staging")] : [join6(stateDir, _USER_LIVE_DIR), join6(stateDir, "staging")];
  const inventory = { files: [], uninspected: [] };
  const display = (path2) => kind === "project" ? relative(root, path2) : path2;
  const failure = (path2, error) => {
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory.uninspected.push({ path: display(path2), reason });
  };
  const queue = directories.map((path2) => ({ path: path2, top: true }));
  for (const { path: path2, top } of queue) {
    let info;
    try {
      info = statSync5(path2);
    } catch (error) {
      if (top && error instanceof Error && "code" in error && error.code === "ENOENT") {
        try {
          lstatSync4(path2);
        } catch (linkError) {
          if (linkError instanceof Error && "code" in linkError && linkError.code === "ENOENT") continue;
        }
      }
      failure(path2, error);
      continue;
    }
    if (!info.isDirectory()) {
      if (top) {
        inventory.uninspected.push({ path: display(path2), reason: "not a directory" });
      } else if (info.isFile() && !claimed.has(resolve4(path2))) {
        inventory.files.push(display(path2));
      } else if (!info.isFile()) {
        inventory.uninspected.push({ path: display(path2), reason: "unsupported file type" });
      }
      continue;
    }
    if (budget.examined >= MAX_INVENTORY_ENTRIES) {
      inventory.uninspected.push({ path: display(path2), reason: "not fully inspected: entry limit reached" });
      continue;
    }
    const id = `${String(info.dev)}:${String(info.ino)}`;
    const previous = budget.directories.get(id);
    if (previous !== void 0) {
      inventory.uninspected.push({ path: display(path2), reason: `already inspected at ${displayPath(previous)}` });
      continue;
    }
    let dir;
    try {
      dir = opendirSync(path2);
    } catch (error) {
      failure(path2, error);
      continue;
    }
    budget.directories.set(id, path2);
    try {
      while (budget.examined < MAX_INVENTORY_ENTRIES) {
        const entry = dir.readSync();
        if (!entry) break;
        budget.examined++;
        queue.push({
          path: join6(path2, entry.name),
          top: false
        });
      }
      if (budget.examined >= MAX_INVENTORY_ENTRIES) {
        inventory.uninspected.push({ path: display(path2), reason: "not fully inspected: entry limit reached" });
      }
    } catch (error) {
      failure(path2, error);
    } finally {
      dir.closeSync();
    }
  }
  inventory.files.sort();
  inventory.uninspected.sort((a, b) => a.path.localeCompare(b.path));
  return inventory;
}
function displayPath(path2) {
  return JSON.stringify(path2).slice(1, -1).replace(/[\u007f-\u009f\u2028\u2029`|]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
function optionalText(value) {
  return typeof value === "string" ? value : "";
}
function buildScopeReport(label, scope, budget, runProject) {
  const regPath = scope.regPath;
  try {
    lstatSync4(regPath);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { label, regPath, parseError: false, malformed: false, absent: true, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
    }
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }
  const registry = _readRegistry(regPath);
  if (!registry) {
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }
  const entries = registry.tools.filter((tool) => !_isQuarantinedRegistryPath(tool?.path, scope.kind, scope.homeProject));
  const tools = entries.filter((t) => Boolean(t)).map((entry) => {
    const line = _verifyTool(entry, scope);
    const identity = _registeredToolName(entry);
    const refusal = _runRefusal(entry, scope);
    return {
      entry,
      identity,
      verify: line.status,
      verifiedPath: line.path,
      name: _metadataText(identity ?? ""),
      path: scope.kind === "user" && typeof entry.path === "string" ? entry.path.trim() : _metadataText(entry.path ?? ""),
      status: _metadataText(entry.status ?? ""),
      integrity: line.status,
      purpose: optionalText(entry.purpose),
      usage: optionalText(entry.args),
      invocation: runLine(identity, runProject),
      refusal,
      run: typeof entry.name === "string" && typeof entry.path === "string" && typeof entry.status === "string" && entry.status === "approved" && scope.normalizeRegistered(entry.path) !== null ? runLine(identity, runProject) : null,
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
    if (!stagedAbs || !existsSync10(stagedAbs)) {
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
  return { label, regPath, parseError: false, malformed: tools.some((tool) => tool.malformed), absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, registry, budget), tools, drafts };
}
function mdEscape(value) {
  return _metadataText(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`).replace(/`/g, "'").replace(/\|/g, "\\|").replace(/\n/g, " ");
}
function runLine(identity, project) {
  if (typeof identity !== "string" || !/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(identity)) return null;
  const projectArg = project === null ? "" : ` --project ${_formatPathArgument(project)}`;
  return _suggestToolfabCommand(`run${projectArg} ${identity}`);
}
function renderScope(report) {
  const lines = [];
  lines.push(`## ${report.label} tools`);
  lines.push("");
  if (report.parseError) {
    lines.push(
      `**PARSE ERROR:** \`${displayPath(report.regPath)}\` exists but does not parse as a registry (malformed JSON or missing \`tools\` array). The hook fails open on a malformed registry, so the redirect and tamper block for this scope are silently disarmed until the JSON is fixed.`
    );
    lines.push("");
    return lines;
  }
  if (report.absent) {
    lines.push(`No registry at \`${displayPath(report.regPath)}\` \u2014 no ${report.label.toLowerCase()} tools registered.`);
    if (report.label === "Project") lines.push(`Create one with \`${_suggestToolfabCommand("draft my-tool --example 'npx toolfab run my-tool --help'")}\`.`);
    lines.push("");
    return lines;
  }
  if (report.malformed) {
    lines.push(`**Warning:** registry at \`${displayPath(report.regPath)}\` has malformed required tool fields.`, "");
  }
  if (report.tools.length === 0) {
    lines.push(`Registry present at \`${displayPath(report.regPath)}\` but it lists no tools.`);
    if (report.label === "Project") lines.push(`Create one with \`${_suggestToolfabCommand("draft my-tool --example 'npx toolfab run my-tool --help'")}\`.`);
    lines.push("");
    return lines;
  }
  lines.push(`| name | path | status | integrity | purpose | args | run |`);
  lines.push(`|---|---|---|---|---|---|---|`);
  const commandsBelow = [];
  for (const t of report.tools) {
    const shadowNote = (t.shadowed ? " (shadowed by project tool)" : "") + (t.duplicate ? " (duplicate name)" : "") + (t.malformed ? " (malformed)" : "") + (t.identityUncertain ? " (identity uncertain)" : "") + (t.malformedMatch ? " (malformed matching entry)" : "");
    const command = t.refusal ? "" : t.run ?? "";
    const needsFence = /[`|\r\n]/.test(command);
    if (needsFence) commandsBelow.push({ name: t.name, command });
    lines.push(
      `| ${mdEscape(t.name)}${shadowNote} | \`${displayPath(t.path)}\` | ${mdEscape(t.status)} | ${t.integrity} | ${mdEscape(t.purpose)} | \`${mdEscape(t.usage)}\` | ${needsFence ? "see below" : `\`${command}\``} |`
    );
  }
  lines.push("");
  for (const { name, command } of commandsBelow) {
    const longest = Math.max(2, ...Array.from(command.matchAll(/`+/g), (match) => match[0].length));
    const fence = "`".repeat(longest + 1);
    lines.push(`Run ${mdEscape(name)}:`, "", `${fence}sh`, command, fence, "");
  }
  if (report.drafts.length > 0) {
    lines.push(`### Pending drafts (${report.label.toLowerCase()} scope)`);
    lines.push("");
    lines.push(`| name | note | since | state |`);
    lines.push(`|---|---|---|---|`);
    for (const d of report.drafts) {
      lines.push(
        `| ${mdEscape(d.name)} | ${mdEscape(d.note)} | ${mdEscape(d.since)} | ${d.state} |`
      );
    }
    lines.push("");
    if (d3(report.drafts, "live-drifted-too")) {
      lines.push(
        `**Warning:** at least one entry is \`live-drifted-too\` \u2014 live itself no longer matches its pin, so promoting now would be reviewing a stale diff. Re-verify live first.`
      );
      lines.push("");
    }
    if (d3(report.drafts, "staged-missing")) {
      lines.push(
        `**Warning:** at least one entry is \`staged-missing\` \u2014 the registry claims a pending draft whose staged file does not exist on disk.`
      );
      lines.push("");
    }
  }
  return lines;
}
function d3(drafts, state) {
  return drafts.some((d) => d.state === state);
}
function countByStatus(report) {
  const counts = { OK: 0, DRIFTED: 0, MISSING: 0, RENAMED: 0, draft: 0, retired: 0 };
  for (const t of report.tools) counts[t.verify] += 1;
  return counts;
}
function summaryLine(label, report) {
  const c = countByStatus(report);
  return `- **${label}**: ${String(report.tools.length)} tool(s) \u2014 ${String(c.OK)} OK, ${String(c.DRIFTED)} drifted, ${String(c.MISSING)} missing, ` + (c.RENAMED ? `${String(c.RENAMED)} renamed, ` : "") + `${String(c.draft)} draft, ${String(c.retired)} retired; ${String(report.drafts.length)} pending draft(s).`;
}
function inventoryProject() {
  return _sessionProjectDir() ?? (_hostNamesProject() ? null : process.cwd());
}
function _collectList(root = inventoryProject()) {
  const home = _resolveHome();
  const userRegistry = home ? _userRegistryPath(home) : null;
  const conflated = root !== null && userRegistry !== null && _sameFile(_registryPathFor(root), userRegistry);
  const budget = { examined: 0, directories: /* @__PURE__ */ new Map() };
  const reports = [];
  const runProject = !_hostNamesProject() ? root : null;
  if (root !== null && !conflated) {
    const projectScope = _resolveScope(false, root);
    if (projectScope.ok) reports.push(buildScopeReport("Project", projectScope.scope, budget, runProject));
  }
  const userScope = _resolveScope(true);
  if (userScope.ok) reports.push(buildScopeReport("User", userScope.scope, budget, runProject));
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
  const extraInventory = conflated ? inspectDirectories("project", root, join6(root, ".claude", "toolfab"), null, null, budget) : null;
  return { reports, conflated, extraInventory };
}
function inventoryTool(report, t) {
  const canonical = typeof t.identity === "string" ? _suggestToolfabCommand(`run ${t.identity}`) : null;
  const stored = t.entry.example;
  const example = !t.refusal && t.run && t.invocation && canonical && typeof stored === "string" && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(stored) && (stored === canonical || stored.startsWith(`${canonical} `)) && !t.shadowed && !t.duplicate && !t.malformed && !t.identityUncertain && !t.malformedMatch ? t.invocation + stored.slice(canonical.length) : void 0;
  return {
    name: t.name,
    scope: report.label.toLowerCase(),
    path: t.path,
    status: t.status,
    integrity: t.integrity,
    purpose: t.purpose,
    usage: t.usage,
    ...example ? { example } : {},
    toolScope: optionalText(t.entry.scope),
    run: t.refusal ? null : t.run,
    shadowed: t.shadowed,
    duplicate: t.duplicate,
    malformed: t.malformed,
    identityUncertain: t.identityUncertain,
    malformedMatch: t.malformedMatch
  };
}
function _runShow(name, json) {
  const { reports } = _collectList();
  const matches = reports.flatMap((report) => report.tools.filter((t) => t.identity === name && !t.shadowed).map((t) => ({ report, t })));
  if (matches.length === 0) {
    if (reports.some((r) => r.parseError || r.tools.some((t) => t.identityUncertain))) {
      process.stderr.write("Error: registry identity is uncertain; inspect " + _suggestToolfabCommand("list") + ".\n");
      return 1;
    }
    process.stderr.write(`Error: no tool named "${name}". See ${_suggestToolfabCommand("list")}.
`);
    return 127;
  }
  const match = matches[0];
  if (!match || matches.length !== 1 || match.t.duplicate || match.t.malformed || match.t.identityUncertain || match.t.malformedMatch) {
    process.stderr.write("Error: tool identity is ambiguous or malformed; inspect " + _suggestToolfabCommand("list") + ".\n");
    return 1;
  }
  const tool = inventoryTool(match.report, match.t);
  if (json) process.stdout.write(JSON.stringify({ schemaVersion: 1, tool }) + "\n");
  else {
    const rows = [["name", tool.name], ["purpose", tool.purpose], ["usage", tool.usage], ["scope", tool.toolScope], ["registry scope", tool.scope], ["status", tool.status], ["integrity", tool.integrity]];
    process.stdout.write("| field | value |\n|---|---|\n" + rows.map(([key, value]) => `| ${key} | ${mdEscape(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")} |`).join("\n") + "\n\n");
    const renderCommand = (label, value) => {
      if (!value) {
        process.stdout.write(`${label}: (absent)

`);
        return;
      }
      if (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value.replaceAll("\n", ""))) {
        process.stdout.write(`${label}: (contains control characters)

`);
        return;
      }
      let fence = "~~~";
      while (value.includes(fence)) fence += "~";
      process.stdout.write(`${label}:

${fence}sh
${value}
${fence}

`);
    };
    if (match.t.refusal) process.stdout.write(`Not runnable: ${match.t.refusal}
`);
    else {
      renderCommand("example", tool.example);
      renderCommand("run", tool.run);
    }
  }
  return 0;
}
function _runList(json = false) {
  const root = inventoryProject();
  const { reports, conflated, extraInventory } = _collectList(root);
  const anyBad = reports.some((r) => r.parseError || r.tools.some((t) => t.verify === "DRIFTED" || t.verify === "MISSING" || t.verify === "RENAMED"));
  if (json) {
    const scopes = reports.map((report) => ({
      scope: report.label.toLowerCase(),
      malformed: report.malformed,
      registry: { path: report.regPath, status: report.parseError ? "error" : report.absent ? "absent" : "present" },
      tools: report.tools.map((t) => inventoryTool(report, t)),
      drafts: report.drafts.map((d) => ({ name: d.name, note: d.note, since: d.since, state: d.state })),
      files: report.inventory.files,
      uninspected: report.inventory.uninspected,
      registrationKnown: !report.parseError
    }));
    if (extraInventory) scopes.unshift({ scope: "project", malformed: false, registry: { path: _registryPathFor(root ?? _projectRoot()), status: "shared" }, tools: [], drafts: [], ...extraInventory, registrationKnown: false });
    process.stdout.write(JSON.stringify({ schemaVersion: 1, scopes }) + "\n");
    return anyBad ? 1 : 0;
  }
  const lines = ["# Toolfab registry", ""];
  if (conflated) {
    lines.push(
      `_The project and user registry paths resolve to the same file. It is reported once as user scope._`,
      ""
    );
  }
  const renderInventory = (inventory, label, unknown) => {
    if (inventory.files.length > 0) {
      lines.push(unknown ? `### Files (registration could not be determined; ${label} scope)` : `### Not registered (${label} scope)`, "");
      for (const path2 of inventory.files) lines.push(`- \`${displayPath(path2)}\``);
      lines.push("");
    }
    if (inventory.uninspected.length > 0) {
      lines.push(`### Paths not inspected (${label} scope)`, "");
      for (const item of inventory.uninspected) lines.push(`- \`${displayPath(item.path)}\` (${item.reason})`);
      lines.push("");
    }
  };
  if (conflated) {
    if (extraInventory) renderInventory(extraInventory, "project", true);
  }
  for (const report of reports) {
    lines.push(...renderScope(report));
    renderInventory(report.inventory, report.label.toLowerCase(), report.parseError);
  }
  const userReport = reports.find((r) => r.label === "User");
  const shadowed = (userReport?.tools ?? []).filter(
    (t) => t.shadowed
  );
  if (shadowed.length > 0) {
    lines.push(
      `_A project tool shadows a same-named user tool: ${shadowed.map((t) => `\`${mdEscape(t.identity)}\``).join(", ")} \u2014 the project entry governs while this project is active._`,
      ""
    );
  }
  lines.push("## Summary", "");
  for (const report of reports) lines.push(summaryLine(report.label, report));
  lines.push("");
  process.stdout.write(lines.join("\n"));
  return anyBad ? 1 : 0;
}

// src/commands/analyze.ts
import { existsSync as existsSync11, readFileSync as readFileSync8 } from "node:fs";
import { join as join8 } from "node:path";

// src/lib/watchlist.ts
import { realpathSync as realpathSync2 } from "node:fs";
import { dirname as dirname6, join as join7 } from "node:path";
function bundledDefaults() {
  try {
    return true ? JSON.parse(`{
  "_comment": "Default watchlist for the toolfab PreToolUse redirect hook. Each 'pattern' is a JavaScript RegExp (tested against the raw Bash command string). A watched command is only ever DENIED when an approved registry tool's 'covers' pattern also matches it; a watched command with no covering tool passes through to the normal permission flow. This set is overridden via .claude/toolfab/config.json ({\\"watchlist\\": {\\"add\\": [...], \\"remove\\": [...]}}), layered broad->specific: these shipped defaults, then the user-scope config (<user-state-dir>/config.json), then the project-scope config (<projectRoot>/.claude/toolfab/config.json) -- 'add' unions in and 'remove' subtracts at each layer, so a project can remove a pattern the user config added, and a user config can remove one of these shipped defaults globally. 'remove' entries must match verbatim a pattern string already present at that point in the merge (a default here, or a broader layer's 'add'), not only these shipped defaults.",
  "watchlist": [
    {
      "pattern": "(^|[|&;( ])gh(_\\\\w+)?\\\\s+api\\\\b",
      "rationale": "gh api makes arbitrary authenticated REST calls with the CLI's full credentials \u2014 the classic broad escape hatch. Narrow read operations belong in a purpose-built, allowlistable script. Also matches wrapper binaries such as gh_dotcom (a common wrapper pinning gh to github.com) so the redirect can't be bypassed by using the wrapper's name instead of gh."
    },
    {
      "pattern": "(^|[|&;( ])gh(_\\\\w+)?\\\\s+graphql\\\\b",
      "rationale": "gh graphql runs arbitrary authenticated GraphQL against GitHub \u2014 same broad-power concern as gh api, including wrapper binaries such as gh_dotcom."
    },
    {
      "pattern": "(^|[|&;( ])curl\\\\b(?!.*(localhost|127\\\\.0\\\\.0\\\\.1))",
      "rationale": "curl to a non-local host is an unbounded network fetch/post. Recurring API reads should become a scoped script rather than a hand-rolled request."
    },
    {
      "pattern": "(^|[|&;( ])wget\\\\b(?!.*(localhost|127\\\\.0\\\\.0\\\\.1))",
      "rationale": "wget to a non-local host is an unbounded network fetch \u2014 same concern as curl."
    },
    {
      "pattern": "(^|[|&;( ])aws\\\\s+",
      "rationale": "The raw aws CLI spans every AWS service and mutation. A specific recurring query should be a bounded script, not a broadly allowlisted aws command."
    },
    {
      "pattern": "(^|[|&;( ])gcloud\\\\s+",
      "rationale": "The raw gcloud CLI spans all of Google Cloud. Narrow recurring operations should be scripted and scoped."
    },
    {
      "pattern": "(^|[|&;( ])kubectl\\\\s+",
      "rationale": "kubectl can read and mutate any cluster resource. Recurring inspections should be captured as read-only scoped scripts."
    },
    {
      "pattern": "(^|[|&;( ])op\\\\s+(read|item|document|get)\\\\b",
      "rationale": "The 1Password CLI reads secrets. Any recurring secret access should be a single, reviewed, tightly-scoped script rather than an allowlisted op command."
    }
  ]
}
`) : null;
  } catch {
    return null;
  }
}
function _defaultWatchlistPath() {
  const pluginRoot = process.env["CLAUDE_PLUGIN_ROOT"];
  const rel = ["skills", "toolfab", "references", "watchlist-defaults.json"];
  if (pluginRoot) return join7(pluginRoot, ...rel);
  const argv1 = process.argv[1];
  if (!argv1) return null;
  try {
    return join7(dirname6(realpathSync2(argv1)), "..", ...rel);
  } catch {
    return join7(dirname6(argv1), "..", ...rel);
  }
}
function applyWatchlistLayer(patterns, config, source) {
  const layer = _isPlainObject(config) ? config : {};
  const remove = new Set(
    Array.isArray(layer.watchlist?.remove) ? layer.watchlist.remove.filter((p) => typeof p === "string") : []
  );
  const add = Array.isArray(layer.watchlist?.add) ? layer.watchlist.add.filter((p) => typeof p === "string") : [];
  const kept = patterns.filter((p) => !remove.has(p.pattern));
  for (const pattern of add) {
    if (!kept.some((p) => p.pattern === pattern)) kept.push({ pattern, source });
  }
  return kept;
}
function _effectiveWatchlist(userConfigPath, projectConfigPath) {
  const defaultsPath = _defaultWatchlistPath();
  const defaults = (defaultsPath ? _readJsonOrNull(defaultsPath) : null) ?? bundledDefaults();
  const watchlist = _isPlainObject(defaults) ? defaults["watchlist"] : null;
  const defaultPatterns = Array.isArray(watchlist) ? watchlist.map((e) => _isPlainObject(e) ? e["pattern"] : null).filter((p) => typeof p === "string") : [];
  let patterns = [...new Set(defaultPatterns)].map((pattern) => ({
    pattern,
    source: "shipped default"
  }));
  patterns = applyWatchlistLayer(patterns, userConfigPath ? _readJsonOrNull(userConfigPath) : null, "user config");
  patterns = applyWatchlistLayer(patterns, projectConfigPath ? _readJsonOrNull(projectConfigPath) : null, "project config");
  return patterns;
}
function _effectiveWatchlistPatterns(userConfigPath, projectConfigPath) {
  return _effectiveWatchlist(userConfigPath, projectConfigPath).map((p) => p.pattern);
}
function _toRegExp(pattern, flags) {
  try {
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}
function _safeTest(re, s) {
  if (!re) return false;
  try {
    return re.test(s);
  } catch {
    return false;
  }
}

// src/commands/analyze.ts
function _redactSecrets(text) {
  return text.replace(
    // Environment-style assignments whose variable name smells like a
    // credential (`AWS_SECRET_ACCESS_KEY=… aws s3 ls`): the unquoted value
    // survives normalization (it is neither a quoted string nor a --flag
    // value), so it must be masked by name here.
    /\b([A-Za-z_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY|PRIVATE_KEY|CREDENTIALS?|AUTH)[A-Za-z_]*=)[^\s|;&]+/gi,
    "$1<redacted>"
  ).replace(/\b(Bearer|token|Token)\s+[A-Za-z0-9._~+/=-]{8,}/g, "$1 <redacted>").replace(/\b(gh[pousr]_[A-Za-z0-9]{8,})/g, "<redacted>").replace(/\b(xox[a-z]-[A-Za-z0-9-]{8,})/g, "<redacted>").replace(/\b(sk-[A-Za-z0-9-]{16,})/g, "<redacted>").replace(/\b(AKIA[A-Z0-9]{12,})/g, "<redacted>").replace(/(--?(?:token|password|secret|api-key|apikey)[= ])\S+/gi, "$1<redacted>");
}
function _normalizeCommand(command) {
  let s = command.replace(/\s+/g, " ").trim();
  s = s.replace(/"(?:[^"\\]|\\.)*"/g, '"\u2026"').replace(/'[^']*'/g, "'\u2026'");
  s = s.replace(/(--[A-Za-z0-9-]+=)[^\s]+/g, "$1\u2026");
  s = s.replace(/<<-?\s*'?([A-Za-z_][A-Za-z0-9_]*)'?[\s\S]*$/g, "<<$1 \u2026");
  s = s.replace(/\b(https?:\/\/[^\s/]+)\/[^\s]*/g, "$1/\u2026");
  s = s.replace(/\b[0-9a-f]{7,64}\b/g, "HEX");
  s = s.replace(/\b\d{2,}\b/g, "N");
  return s;
}
function parseHistory(historyPath) {
  let raw;
  try {
    raw = readFileSync8(historyPath, "utf8");
  } catch {
    return [];
  }
  const entries = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (!_isPlainObject(parsed)) continue;
    const command = parsed["command"];
    if (typeof command !== "string" || !command.trim()) continue;
    const ts = typeof parsed["ts"] === "string" ? parsed["ts"] : null;
    const exitCode = typeof parsed["exitCode"] === "number" ? parsed["exitCode"] : null;
    entries.push({ ts, command, exitCode });
  }
  return entries;
}
function approvedTools() {
  const root = _projectRoot();
  const home = _resolveHome();
  const projectRegPath = _registryPathFor(root);
  const userRegPath = home ? _userRegistryPath(home) : null;
  const conflated = userRegPath !== null && _sameFile(projectRegPath, userRegPath);
  const homeProject = home !== null && _sameFile(root, home);
  const registries = [
    ...conflated ? [] : [_readRegistry(projectRegPath)?.tools.filter((tool) => !homeProject || !_isLegacyUserRegistryPath(tool?.path)) ?? []],
    ...userRegPath ? [_readRegistry(userRegPath)?.tools.filter((tool) => _normalizeUserRegistryPath(tool?.path)) ?? []] : []
  ];
  const tools = [];
  for (const registry of registries) {
    for (const tool of registry) {
      if (tool?.status !== "approved") continue;
      const covers = (Array.isArray(tool.covers) ? tool.covers : []).map((p) => typeof p === "string" ? _toRegExp(p) : null).filter((r) => r !== null);
      tools.push({ name: typeof tool.name === "string" ? tool.name : "(unnamed)", covers });
    }
  }
  return tools;
}
var TOP_CLUSTERS = 20;
function _runAnalyze() {
  const root = _projectRoot();
  const home = _resolveHome();
  const projectStateDir = join8(root, ".claude", "toolfab");
  const historyPath = join8(projectStateDir, "history.jsonl");
  if (!existsSync11(historyPath)) {
    process.stdout.write(
      `# Toolfab usage analysis

No history log at \`${historyPath}\` \u2014 not enough signal yet. The PostToolUse logger populates it as Bash commands run.
`
    );
    return 0;
  }
  const entries = parseHistory(historyPath);
  if (entries.length === 0) {
    process.stdout.write(
      `# Toolfab usage analysis

History log at \`${historyPath}\` is empty or unparseable \u2014 not enough signal yet.
`
    );
    return 0;
  }
  const userStateDir = home ? _userStateDir(home, process.env, process.platform) : null;
  const projectConfigPath = join8(projectStateDir, "config.json");
  const userConfigPath = userStateDir ? join8(userStateDir, "config.json") : null;
  const watchlist = _effectiveWatchlistPatterns(
    userConfigPath && !_sameFile(projectConfigPath, userConfigPath) ? userConfigPath : null,
    projectConfigPath
  ).map((p) => _toRegExp(p, "m")).filter((r) => r !== null);
  const tools = approvedTools();
  const clusters = /* @__PURE__ */ new Map();
  let watchedTotal = 0;
  for (const entry of entries) {
    const signature = _redactSecrets(_normalizeCommand(entry.command));
    const watched = watchlist.some((re) => _safeTest(re, entry.command));
    if (watched) watchedTotal++;
    const coveredBy = tools.filter((t) => t.covers.some((re) => _safeTest(re, entry.command))).map((t) => t.name);
    const stages = entry.command.split(/\|\||&&|[|;&\n]/).length;
    const existing = clusters.get(signature);
    if (existing) {
      existing.count++;
      if (entry.exitCode !== null && entry.exitCode !== 0) existing.failures++;
      if (entry.ts && (!existing.lastTs || entry.ts > existing.lastTs)) existing.lastTs = entry.ts;
      if (entry.ts && (!existing.firstTs || entry.ts < existing.firstTs)) existing.firstTs = entry.ts;
      existing.watched = existing.watched || watched;
      for (const name of coveredBy) if (!existing.coveredBy.includes(name)) existing.coveredBy.push(name);
    } else {
      clusters.set(signature, {
        signature,
        count: 1,
        failures: entry.exitCode !== null && entry.exitCode !== 0 ? 1 : 0,
        firstTs: entry.ts,
        lastTs: entry.ts,
        stages,
        watched,
        coveredBy
      });
    }
  }
  const ranked = [...clusters.values()].sort((a, b) => b.count - a.count || (a.signature < b.signature ? -1 : a.signature > b.signature ? 1 : 0));
  const interesting = ranked.filter((c) => c.count >= 3 || c.watched || c.stages >= 3).slice(0, TOP_CLUSTERS);
  const uncoveredWatched = ranked.filter((c) => c.watched && c.coveredBy.length === 0);
  const shownUncovered = uncoveredWatched.slice(0, TOP_CLUSTERS);
  const lines = [
    `# Toolfab usage analysis`,
    ``,
    `Deterministic facts mined from \`.claude/toolfab/history.jsonl\` \u2014 ${String(entries.length)} logged command(s), ${String(clusters.size)} distinct shape(s), ${String(watchedTotal)} watched invocation(s). Examples below are normalized and secret-redacted; the raw log is local, gitignored, and sensitive \u2014 do not copy it elsewhere.`,
    ``,
    `## Command clusters (top ${String(Math.min(TOP_CLUSTERS, interesting.length))}: repeated \u22653\xD7, watched, or \u22653 pipeline stages)`,
    ``
  ];
  if (interesting.length === 0) {
    lines.push(`Nothing repeated, watched, or pipeline-heavy yet \u2014 not enough signal to propose tools.`, ``);
  } else {
    lines.push(`| count | fails | watched | covered by | stages | normalized command |`);
    lines.push(`|---|---|---|---|---|---|`);
    for (const c of interesting) {
      const sig = c.signature.length > 120 ? c.signature.slice(0, 117) + "\u2026" : c.signature;
      lines.push(
        `| ${String(c.count)} | ${String(c.failures)} | ${c.watched ? "yes" : "no"} | ${c.coveredBy.length ? c.coveredBy.map((n) => `\`${n}\``).join(", ") : "\u2014"} | ${String(c.stages)} | \`${sig.replace(/\|/g, "\\|").replace(/`/g, "'")}\` |`
      );
    }
    lines.push(``);
  }
  lines.push(`## Watched but uncovered`, ``);
  if (uncoveredWatched.length === 0) {
    lines.push(`Every watched cluster above is already covered by an approved tool (or nothing watched recurred).`, ``);
  } else {
    lines.push(
      `${String(uncoveredWatched.length)} cluster(s) match the effective watchlist but no approved tool's \`covers\` pattern \u2014 the primary candidates for forging (showing ${String(shownUncovered.length)}):`,
      ``
    );
    for (const c of shownUncovered) {
      const sig = c.signature.length > 120 ? c.signature.slice(0, 117) + "\u2026" : c.signature;
      lines.push(`- ${String(c.count)}\xD7 \`${sig.replace(/`/g, "'")}\``);
    }
    lines.push(``);
  }
  lines.push(
    `---`,
    ``,
    `_Facts end here. Rubric judgment (Compound / Missing / Guarded / Permission-scopable, per \`skills/toolfab/references/authoring-checklist.md\`) and script sketches are the agent's layer on top._`,
    ``
  );
  process.stdout.write(lines.join("\n"));
  return 0;
}

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/generated/syntax-schema.js
var SYNTAX_SCHEMA = {
  ArithmCmd: {
    node: true,
    fields: {
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Unsigned: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  ArithmExp: {
    node: true,
    fields: {
      Bracket: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      RightEnd: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Unsigned: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  ArrayElem: {
    node: true,
    fields: {
      Comments: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Index: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Value: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  ArrayExpr: {
    node: true,
    fields: {
      Elems: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "ArrayElem"
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Assign: {
    node: true,
    fields: {
      Append: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Array: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArrayExpr"
      },
      Index: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Naked: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Name: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      Value: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  BinaryArithm: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "BinAritOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Y: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  BinaryCmd: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "BinCmdOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      },
      Y: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      }
    }
  },
  BinaryTest: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "BinTestOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      },
      Y: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      }
    }
  },
  Block: {
    node: true,
    fields: {
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Lbrace: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rbrace: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  BraceExp: {
    node: true,
    fields: {
      Elems: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Sequence: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  CStyleLoop: {
    node: true,
    fields: {
      Cond: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Init: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Post: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  CallExpr: {
    node: true,
    fields: {
      Args: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Assigns: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Assign"
      }
    }
  },
  CaseClause: {
    node: true,
    fields: {
      Braces: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Case: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Esac: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      In: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Items: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "CaseItem"
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Word: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  CaseItem: {
    node: true,
    fields: {
      Comments: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "CaseOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Patterns: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  CmdSubst: {
    node: true,
    fields: {
      Backquotes: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ReplyVar: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      TempFile: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Comment: {
    node: true,
    fields: {
      Hash: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Text: {
        kind: "string",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  CoprocClause: {
    node: true,
    fields: {
      Coproc: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Name: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      },
      Stmt: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      }
    }
  },
  DblQuoted: {
    node: true,
    fields: {
      Dollar: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Parts: {
        kind: "interface",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "WordPart"
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  DeclClause: {
    node: true,
    fields: {
      Args: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Assign"
      },
      Variant: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      }
    }
  },
  Expansion: {
    node: false,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "ParExpOperator"
      },
      Word: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  ExtGlob: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "GlobOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Pattern: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      }
    }
  },
  File: {
    node: true,
    fields: {
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Name: {
        kind: "string",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  FlagsArithm: {
    node: true,
    fields: {
      Flags: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  ForClause: {
    node: true,
    fields: {
      Braces: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Do: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      DoLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      DoPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      DonePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ForPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Loop: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Loop"
      },
      Select: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  FuncDecl: {
    node: true,
    fields: {
      Body: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      },
      Name: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      NameWords: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Names: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Lit"
      },
      Parens: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Position: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      RsrvWord: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  IfClause: {
    node: true,
    fields: {
      Cond: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      CondLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Else: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "IfClause"
      },
      FiPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Position: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Then: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      ThenLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      ThenPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  LetClause: {
    node: true,
    fields: {
      Exprs: {
        kind: "interface",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "ArithmExpr"
      },
      Let: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Lit: {
    node: true,
    fields: {
      Value: {
        kind: "string",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ValueEnd: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ValuePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  ParamExp: {
    node: true,
    fields: {
      Dollar: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Excl: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Exp: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Expansion"
      },
      Flags: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      GlobSubst: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "OptState"
      },
      Index: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      IsSet: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Length: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Modifiers: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Lit"
      },
      Names: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "ParNamesOperator"
      },
      NestedParam: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "WordPart"
      },
      Param: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      Rbrace: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      RcExpand: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "OptState"
      },
      Repl: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Replace"
      },
      Short: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Slice: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Slice"
      },
      Split: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "OptState"
      },
      Width: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  ParenArithm: {
    node: true,
    fields: {
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  ParenTest: {
    node: true,
    fields: {
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      }
    }
  },
  ProcSubst: {
    node: true,
    fields: {
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "ProcOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  Redirect: {
    node: true,
    fields: {
      CloseEnd: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      ClosePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Hdoc: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      },
      N: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      },
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "RedirOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Word: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  Replace: {
    node: false,
    fields: {
      All: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Orig: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      },
      With: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      }
    }
  },
  SglQuoted: {
    node: true,
    fields: {
      Dollar: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Value: {
        kind: "string",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Slice: {
    node: false,
    fields: {
      Length: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      },
      Offset: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  Stmt: {
    node: true,
    fields: {
      Background: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Cmd: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Command"
      },
      Comments: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Coprocess: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Disown: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Negated: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Position: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Redirs: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Redirect"
      },
      Semicolon: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Subshell: {
    node: true,
    fields: {
      Last: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Lparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Rparen: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmts: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      }
    }
  },
  TestClause: {
    node: true,
    fields: {
      Left: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Right: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      }
    }
  },
  TestDecl: {
    node: true,
    fields: {
      Body: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      },
      Description: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Word"
      },
      Position: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  TimeClause: {
    node: true,
    fields: {
      PosixFormat: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Stmt: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Stmt"
      },
      Time: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  UnaryArithm: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "UnAritOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Post: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "ArithmExpr"
      }
    }
  },
  UnaryTest: {
    node: true,
    fields: {
      Op: {
        kind: "operator",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: "UnTestOperator"
      },
      OpPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      X: {
        kind: "interface",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "TestExpr"
      }
    }
  },
  WhileClause: {
    node: true,
    fields: {
      Cond: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      CondLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      Do: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Stmt"
      },
      DoLast: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: false,
        type: "Comment"
      },
      DoPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      DonePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Until: {
        kind: "boolean",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      WhilePos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      }
    }
  },
  Word: {
    node: true,
    fields: {
      Parts: {
        kind: "interface",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "WordPart"
      }
    }
  },
  WordIter: {
    node: true,
    fields: {
      InPos: {
        kind: "position",
        nullable: false,
        slice: false,
        elementNullable: false,
        type: null
      },
      Items: {
        kind: "struct",
        nullable: true,
        slice: true,
        elementNullable: true,
        type: "Word"
      },
      Name: {
        kind: "struct",
        nullable: true,
        slice: false,
        elementNullable: false,
        type: "Lit"
      }
    }
  }
};
var SYNTAX_INTERFACES = {
  ArithmExpr: ["BinaryArithm", "FlagsArithm", "ParenArithm", "UnaryArithm", "Word"],
  Command: [
    "ArithmCmd",
    "BinaryCmd",
    "Block",
    "CallExpr",
    "CaseClause",
    "CoprocClause",
    "DeclClause",
    "ForClause",
    "FuncDecl",
    "IfClause",
    "LetClause",
    "Subshell",
    "TestClause",
    "TestDecl",
    "TimeClause",
    "WhileClause"
  ],
  Loop: ["CStyleLoop", "WordIter"],
  Node: [
    "ArithmCmd",
    "ArithmExp",
    "ArrayElem",
    "ArrayExpr",
    "Assign",
    "BinaryArithm",
    "BinaryCmd",
    "BinaryTest",
    "Block",
    "BraceExp",
    "CStyleLoop",
    "CallExpr",
    "CaseClause",
    "CaseItem",
    "CmdSubst",
    "Comment",
    "CoprocClause",
    "DblQuoted",
    "DeclClause",
    "ExtGlob",
    "File",
    "FlagsArithm",
    "ForClause",
    "FuncDecl",
    "IfClause",
    "LetClause",
    "Lit",
    "ParamExp",
    "ParenArithm",
    "ParenTest",
    "ProcSubst",
    "Redirect",
    "SglQuoted",
    "Stmt",
    "Subshell",
    "TestClause",
    "TestDecl",
    "TimeClause",
    "UnaryArithm",
    "UnaryTest",
    "WhileClause",
    "Word",
    "WordIter"
  ],
  TestExpr: ["BinaryTest", "ParenTest", "UnaryTest", "Word"],
  WordPart: [
    "ArithmExp",
    "BraceExp",
    "CmdSubst",
    "DblQuoted",
    "ExtGlob",
    "Lit",
    "ParamExp",
    "ProcSubst",
    "SglQuoted"
  ]
};

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/deep-freeze.js
function deepFreeze(value) {
  if (value !== null && (typeof value === "object" || typeof value === "function")) {
    for (const key of Object.getOwnPropertyNames(value)) {
      const prop = value[key];
      if (prop !== null && typeof prop === "object") {
        deepFreeze(prop);
      }
    }
    Object.freeze(value);
  }
  return value;
}

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/errors.js
var ShAstError = class extends Error {
};
var ShInternalError = class extends ShAstError {
  code = "SH_AST_INTERNAL";
  constructor(message) {
    super(message);
    this.name = "ShInternalError";
  }
};
var ShParseMaxDepthError = class extends ShAstError {
  code = "SH_AST_PARSE_MAX_DEPTH";
  /** Fixed maximum native node-nesting units; not caller-configurable. */
  maxDepth;
  /**
   * Native node work at the rejected entry, greater than {@link ShParseMaxDepthError.maxDepth}.
   * Units describe native parser work, not a lexical estimate or a count of
   * runtime stack frames.
   */
  estimatedDepth;
  constructor(maxDepth, estimatedDepth) {
    super(`parseSync: native parser node work (${String(estimatedDepth)} units) exceeds the maximum this bridge accepts (${String(maxDepth)}) \u2014 refusing this input without a partial result.`);
    this.name = "ShParseMaxDepthError";
    this.maxDepth = maxDepth;
    this.estimatedDepth = estimatedDepth;
  }
};

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/syntax-errors.js
var ParseError = class extends ShAstError {
  Message;
  Filename;
  Pos;
  Text;
  Incomplete;
  File;
  /** Identifies a source grammar failure independently of its display text. */
  code = "SH_AST_SYNTAX_PARSE";
  /**
   * Keeps the original Go fields. Message is the formatted upstream error;
   * Text is its unformatted diagnostic, and File is the result returned with it.
   */
  constructor(Message, Filename, Pos, Text, Incomplete, File) {
    super(displayMessage(Message));
    this.Message = Message;
    this.Filename = Filename;
    this.Pos = Pos;
    this.Text = Text;
    this.Incomplete = Incomplete;
    this.File = File;
    this.name = "ParseError";
  }
};
var LangError = class extends ShAstError {
  Message;
  Filename;
  Pos;
  Feature;
  Langs;
  LangUsed;
  File;
  /** Identifies a dialect-specific syntax failure. */
  code = "SH_AST_SYNTAX_LANG";
  /** Preserves the feature, permitted variants, actual variant and partial tree. */
  constructor(Message, Filename, Pos, Feature, Langs, LangUsed, File) {
    super(displayMessage(Message));
    this.Message = Message;
    this.Filename = Filename;
    this.Pos = Pos;
    this.Feature = Feature;
    this.Langs = Langs;
    this.LangUsed = LangUsed;
    this.File = File;
    this.name = "LangError";
  }
};
var InputError = class extends ShAstError {
  Message;
  /** Identifies caller input that cannot be passed faithfully to the operation. */
  code = "SH_AST_SYNTAX_INPUT";
  /** Retains exact upstream message bytes even when Error.message needs text. */
  constructor(Message) {
    super(displayMessage(Message));
    this.Message = Message;
    this.name = "InputError";
  }
};
function displayMessage(value) {
  return typeof value === "string" ? value : new TextDecoder().decode(value);
}

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/syntax-operator.js
function operatorMaximum(family) {
  return family === "OptState" ? 255 : 4294967295;
}

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/syntax-wire.js
var HEREDOC_FLAGS = "$HeredocFlags";
function isHeredocFlags(value) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 3;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function assertUnicodeString(value) {
  for (const character of value) {
    const point = character.codePointAt(0);
    if (point !== void 0 && point >= 55296 && point <= 57343) {
      throw new InputError("A string contains an unpaired UTF-16 surrogate; supply exact bytes instead");
    }
  }
}
function encodeWire(value, copyBytes = (bytes) => Buffer.from(bytes)) {
  const ancestors = /* @__PURE__ */ new Set();
  const stack = [];
  const begin = (item) => {
    if (typeof item === "string") {
      assertUnicodeString(item);
      return JSON.stringify(item);
    }
    if (typeof item === "bigint")
      return `{"Int":${JSON.stringify(item.toString())}}`;
    if (item instanceof Uint8Array)
      return `{"Bytes":${JSON.stringify(copyBytes(item).toString("base64"))}}`;
    if (item === null)
      return "null";
    if (typeof item === "boolean")
      return item ? "true" : "false";
    if (typeof item === "number") {
      if (!Number.isSafeInteger(item))
        throw new InputError("Numeric values must be safe integers; use bigint for 64-bit arguments");
      return JSON.stringify(item);
    }
    if (typeof item !== "object")
      throw new InputError("Syntax wire values must be data records, arrays, bytes, or scalar values");
    if (ancestors.has(item))
      throw new InputError("Syntax records cannot contain cycles");
    ancestors.add(item);
    if (Array.isArray(item)) {
      stack.push({
        source: item,
        entries: null,
        length: item.length,
        index: 0,
        text: "["
      });
      return void 0;
    }
    if (!isRecord(item))
      throw new InputError("Expected a syntax data record");
    const entries = Object.entries(item);
    stack.push({
      source: item,
      entries,
      length: entries.length,
      index: 0,
      text: "{"
    });
    return void 0;
  };
  const root = begin(value);
  if (root !== void 0)
    return root;
  let result = "";
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.index === frame.length) {
      stack.pop();
      ancestors.delete(frame.source);
      const text = frame.text + (frame.entries === null ? "]" : "}");
      if (stack.length === 0) {
        result = text;
        break;
      }
      stack[stack.length - 1].text += text;
      continue;
    }
    const slot = frame.index++;
    const separator = slot === 0 ? "" : ",";
    if (frame.entries === null) {
      const items = frame.source;
      frame.text += separator + (slot in items ? begin(items[slot]) ?? "" : "null");
    } else {
      const [key, child] = frame.entries[slot];
      frame.text += separator + JSON.stringify(key) + ":" + (begin(child) ?? "");
    }
  }
  return result;
}
function decodeWire(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    throw new ShInternalError(`Invalid syntax bridge JSON: ${String(cause)}`);
  }
  if (!mayContainBytesTag(text))
    return parsed;
  const stack = [];
  const begin = (item) => {
    if (Array.isArray(item)) {
      stack.push({ container: item, keys: null, index: 0 });
      return item;
    }
    if (!isRecord(item))
      return item;
    const keys = Object.keys(item);
    if (keys.length === 1 && typeof item.Bytes === "string") {
      const bytes = Buffer.from(item.Bytes, "base64");
      if (bytes.toString("base64") !== item.Bytes)
        throw new ShInternalError("Invalid base64 in syntax bridge response");
      return new Uint8Array(bytes);
    }
    stack.push({ container: item, keys, index: 0 });
    return item;
  };
  const root = begin(parsed);
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    if (frame.keys === null) {
      const items = frame.container;
      if (frame.index >= items.length) {
        stack.pop();
        continue;
      }
      const index = frame.index++;
      const child = items[index];
      const restored = begin(child);
      if (restored !== child)
        items[index] = restored;
    } else {
      if (frame.index >= frame.keys.length) {
        stack.pop();
        continue;
      }
      const record = frame.container;
      const key = frame.keys[frame.index++];
      const child = record[key];
      const restored = begin(child);
      if (restored !== child) {
        Object.defineProperty(record, key, {
          value: restored,
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
    }
  }
  return root;
}
function mayContainBytesTag(text) {
  return text.includes('"Bytes"');
}
function positionFromTuple(tuple) {
  if (tuple.length !== 4)
    return void 0;
  const [Offset, Line, Col, flags] = tuple;
  if (typeof Offset !== "number" || typeof Line !== "number" || typeof Col !== "number" || typeof flags !== "number" || !Number.isInteger(flags) || flags < 0 || flags > 7)
    return void 0;
  return {
    Offset,
    Line,
    Col,
    IsValid: (flags & 1) !== 0,
    IsRecovered: (flags & 2) !== 0,
    OffsetOverflow: (flags & 4) !== 0
  };
}
function isGoString(value) {
  return typeof value === "string" || value instanceof Uint8Array;
}
function isSyntaxPos(value) {
  if (!isRecord(value))
    return false;
  const uint = (item, maximum) => typeof item === "number" && Number.isInteger(item) && item >= 0 && item <= maximum;
  const shape = Object.keys(value).length === 6 && uint(value.Offset, 4294967295 - 11) && uint(value.Line, 262143) && uint(value.Col, 16383) && typeof value.IsValid === "boolean" && typeof value.IsRecovered === "boolean" && typeof value.OffsetOverflow === "boolean";
  if (!shape)
    return false;
  if (value.IsRecovered) {
    return value.OffsetOverflow === true && value.IsValid === false && value.Offset === 0 && value.Line === 0 && value.Col === 0;
  }
  if (value.OffsetOverflow)
    return value.IsValid === false && value.Offset === 0;
  return value.IsValid === (value.Line !== 0 || value.Col !== 0);
}
function isTypedNil(value, implementers) {
  return isRecord(value) && value.Type === "TypedNil" && typeof value.Kind === "string" && Object.keys(value).length === 2 && implementers.includes(value.Kind);
}
var FIELD_ENTRIES = /* @__PURE__ */ new Map();
function fieldEntries(type) {
  let entries = FIELD_ENTRIES.get(type);
  if (entries === void 0) {
    entries = Object.entries(SYNTAX_SCHEMA[type].fields);
    FIELD_ENTRIES.set(type, entries);
  }
  return entries;
}
function openRecord(value, check2, stack) {
  if (!isRecord(value) || typeof value.Type !== "string" || check2.active?.has(value))
    return false;
  if (!Object.hasOwn(SYNTAX_SCHEMA, value.Type))
    return false;
  const fields = fieldEntries(value.Type);
  const hasHeredocFlags = value.Type === "Redirect" && Object.hasOwn(value, HEREDOC_FLAGS);
  if (hasHeredocFlags && !isHeredocFlags(value[HEREDOC_FLAGS]))
    return false;
  if (Object.keys(value).length !== fields.length + 1 + Number(hasHeredocFlags))
    return false;
  check2.active?.add(value);
  stack.push({ value, fields, field: 0, items: null, item: 0 });
  return true;
}
function checkScalar(value, field) {
  switch (field.kind) {
    case "boolean":
      return typeof value === "boolean";
    case "string":
      return isGoString(value);
    case "position":
      return isSyntaxPos(value);
    case "operator":
      return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= operatorMaximum(field.type);
    case "struct":
      return isRecord(value) && value.Type === field.type ? value : false;
    case "interface":
      if (!(isRecord(value) && typeof value.Type === "string" && field.type !== null && Object.hasOwn(SYNTAX_INTERFACES, field.type)))
        return false;
      if (isTypedNil(value, SYNTAX_INTERFACES[field.type]))
        return true;
      return SYNTAX_INTERFACES[field.type].includes(value.Type) ? value : false;
  }
}
function matchesRecord(root, check2) {
  const stack = [];
  if (!openRecord(root, check2, stack))
    return false;
  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    let descend;
    if (frame.items !== null) {
      const [, field] = frame.fields[frame.field];
      if (frame.item >= frame.items.length) {
        frame.items = null;
        frame.field++;
        continue;
      }
      const item = frame.items[frame.item++];
      if (item === null) {
        if (!field.elementNullable)
          return false;
        continue;
      }
      const outcome = checkScalar(item, field);
      if (outcome === false)
        return false;
      if (outcome !== true)
        descend = outcome;
    } else if (frame.field === frame.fields.length) {
      stack.pop();
      check2.active?.delete(frame.value);
      continue;
    } else {
      const [name, field] = frame.fields[frame.field];
      if (!Object.hasOwn(frame.value, name))
        return false;
      let child = frame.value[name];
      if (check2.restore && field.kind === "position" && Array.isArray(child)) {
        const position = positionFromTuple(child);
        if (position === void 0)
          return false;
        frame.value[name] = child = position;
      }
      if (child === null) {
        if (!field.nullable)
          return false;
        frame.field++;
        continue;
      }
      if (field.slice) {
        if (!Array.isArray(child))
          return false;
        frame.items = child;
        frame.item = 0;
        continue;
      }
      const outcome = checkScalar(child, field);
      if (outcome === false)
        return false;
      frame.field++;
      if (outcome !== true)
        descend = outcome;
    }
    if (descend !== void 0 && !openRecord(descend, check2, stack))
      return false;
  }
  return true;
}
function restoreSyntaxFile(value) {
  return isRecord(value) && value.Type === "File" && matchesRecord(value, RESTORING);
}
var RESTORING = { active: null, restore: true };

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/wasm-instance.js
import fs2 from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/shim/wasm_exec.js
(() => {
  const enosys = () => {
    const err = new Error("not implemented");
    err.code = "ENOSYS";
    return err;
  };
  if (!globalThis.fs) {
    let outputBuf = "";
    globalThis.fs = {
      constants: {
        O_WRONLY: -1,
        O_RDWR: -1,
        O_CREAT: -1,
        O_TRUNC: -1,
        O_APPEND: -1,
        O_EXCL: -1,
        O_DIRECTORY: -1
      },
      // unused
      writeSync(fd, buf) {
        outputBuf += decoder2.decode(buf);
        const nl = outputBuf.lastIndexOf("\n");
        if (nl != -1) {
          console.log(outputBuf.substring(0, nl));
          outputBuf = outputBuf.substring(nl + 1);
        }
        return buf.length;
      },
      write(fd, buf, offset, length, position, callback) {
        if (offset !== 0 || length !== buf.length || position !== null) {
          callback(enosys());
          return;
        }
        const n = this.writeSync(fd, buf);
        callback(null, n);
      },
      chmod(path2, mode, callback) {
        callback(enosys());
      },
      chown(path2, uid, gid, callback) {
        callback(enosys());
      },
      close(fd, callback) {
        callback(enosys());
      },
      fchmod(fd, mode, callback) {
        callback(enosys());
      },
      fchown(fd, uid, gid, callback) {
        callback(enosys());
      },
      fstat(fd, callback) {
        callback(enosys());
      },
      fsync(fd, callback) {
        callback(null);
      },
      ftruncate(fd, length, callback) {
        callback(enosys());
      },
      lchown(path2, uid, gid, callback) {
        callback(enosys());
      },
      link(path2, link, callback) {
        callback(enosys());
      },
      lstat(path2, callback) {
        callback(enosys());
      },
      mkdir(path2, perm, callback) {
        callback(enosys());
      },
      open(path2, flags, mode, callback) {
        callback(enosys());
      },
      read(fd, buffer, offset, length, position, callback) {
        callback(enosys());
      },
      readdir(path2, callback) {
        callback(enosys());
      },
      readlink(path2, callback) {
        callback(enosys());
      },
      rename(from, to, callback) {
        callback(enosys());
      },
      rmdir(path2, callback) {
        callback(enosys());
      },
      stat(path2, callback) {
        callback(enosys());
      },
      symlink(path2, link, callback) {
        callback(enosys());
      },
      truncate(path2, length, callback) {
        callback(enosys());
      },
      unlink(path2, callback) {
        callback(enosys());
      },
      utimes(path2, atime, mtime, callback) {
        callback(enosys());
      }
    };
  }
  if (!globalThis.process) {
    globalThis.process = {
      getuid() {
        return -1;
      },
      getgid() {
        return -1;
      },
      geteuid() {
        return -1;
      },
      getegid() {
        return -1;
      },
      getgroups() {
        throw enosys();
      },
      pid: -1,
      ppid: -1,
      umask() {
        throw enosys();
      },
      cwd() {
        throw enosys();
      },
      chdir() {
        throw enosys();
      }
    };
  }
  if (!globalThis.path) {
    globalThis.path = {
      resolve(...pathSegments) {
        return pathSegments.join("/");
      }
    };
  }
  if (!globalThis.crypto) {
    throw new Error(
      "globalThis.crypto is not available, polyfill required (crypto.getRandomValues only)"
    );
  }
  if (!globalThis.performance) {
    throw new Error(
      "globalThis.performance is not available, polyfill required (performance.now only)"
    );
  }
  if (!globalThis.TextEncoder) {
    throw new Error("globalThis.TextEncoder is not available, polyfill required");
  }
  if (!globalThis.TextDecoder) {
    throw new Error("globalThis.TextDecoder is not available, polyfill required");
  }
  const encoder3 = new TextEncoder("utf-8");
  const decoder2 = new TextDecoder("utf-8");
  globalThis.Go = class {
    constructor() {
      this.argv = ["js"];
      this.env = {};
      this.exit = (code) => {
        if (code !== 0) {
          console.warn("exit code:", code);
        }
      };
      this._exitPromise = new Promise((resolve6) => {
        this._resolveExitPromise = resolve6;
      });
      this._pendingEvent = null;
      this._scheduledTimeouts = /* @__PURE__ */ new Map();
      this._nextCallbackTimeoutID = 1;
      const setInt64 = (addr, v) => {
        this.mem.setUint32(addr + 0, v, true);
        this.mem.setUint32(addr + 4, Math.floor(v / 4294967296), true);
      };
      const setInt32 = (addr, v) => {
        this.mem.setUint32(addr + 0, v, true);
      };
      const getInt64 = (addr) => {
        const low = this.mem.getUint32(addr + 0, true);
        const high = this.mem.getInt32(addr + 4, true);
        return low + high * 4294967296;
      };
      const loadValue = (addr) => {
        const f = this.mem.getFloat64(addr, true);
        if (f === 0) {
          return void 0;
        }
        if (!isNaN(f)) {
          return f;
        }
        const id = this.mem.getUint32(addr, true);
        return this._values[id];
      };
      const storeValue = (addr, v) => {
        const nanHead = 2146959360;
        if (typeof v === "number" && v !== 0) {
          if (isNaN(v)) {
            this.mem.setUint32(addr + 4, nanHead, true);
            this.mem.setUint32(addr, 0, true);
            return;
          }
          this.mem.setFloat64(addr, v, true);
          return;
        }
        if (v === void 0) {
          this.mem.setFloat64(addr, 0, true);
          return;
        }
        let id = this._ids.get(v);
        if (id === void 0) {
          id = this._idPool.pop();
          if (id === void 0) {
            id = this._values.length;
          }
          this._values[id] = v;
          this._goRefCounts[id] = 0;
          this._ids.set(v, id);
        }
        this._goRefCounts[id]++;
        let typeFlag = 0;
        switch (typeof v) {
          case "object":
            if (v !== null) {
              typeFlag = 1;
            }
            break;
          case "string":
            typeFlag = 2;
            break;
          case "symbol":
            typeFlag = 3;
            break;
          case "function":
            typeFlag = 4;
            break;
        }
        this.mem.setUint32(addr + 4, nanHead | typeFlag, true);
        this.mem.setUint32(addr, id, true);
      };
      const loadSlice = (addr) => {
        const array = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        return new Uint8Array(this._inst.exports.mem.buffer, array, len);
      };
      const loadSliceOfValues = (addr) => {
        const array = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        const a = new Array(len);
        for (let i = 0; i < len; i++) {
          a[i] = loadValue(array + i * 8);
        }
        return a;
      };
      const loadString = (addr) => {
        const saddr = getInt64(addr + 0);
        const len = getInt64(addr + 8);
        return decoder2.decode(new DataView(this._inst.exports.mem.buffer, saddr, len));
      };
      const testCallExport = (a, b) => {
        this._inst.exports.testExport0();
        return this._inst.exports.testExport(a, b);
      };
      const timeOrigin = Date.now() - performance.now();
      this.importObject = {
        _gotest: {
          add: (a, b) => a + b,
          callExport: testCallExport
        },
        gojs: {
          // Go's SP does not change as long as no Go code is running. Some operations (e.g. calls, getters and setters)
          // may synchronously trigger a Go event handler. This makes Go code get executed in the middle of the imported
          // function. A goroutine can switch to a new stack if the current stack is too small (see morestack function).
          // This changes the SP, thus we have to update the SP used by the imported function.
          // func wasmExit(code int32)
          "runtime.wasmExit": (sp) => {
            sp >>>= 0;
            const code = this.mem.getInt32(sp + 8, true);
            this.exited = true;
            delete this._inst;
            delete this._values;
            delete this._goRefCounts;
            delete this._ids;
            delete this._idPool;
            this.exit(code);
          },
          // func wasmWrite(fd uintptr, p unsafe.Pointer, n int32)
          "runtime.wasmWrite": (sp) => {
            sp >>>= 0;
            const fd = getInt64(sp + 8);
            const p = getInt64(sp + 16);
            const n = this.mem.getInt32(sp + 24, true);
            fs.writeSync(fd, new Uint8Array(this._inst.exports.mem.buffer, p, n));
          },
          // func resetMemoryDataView()
          "runtime.resetMemoryDataView": (sp) => {
            sp >>>= 0;
            this.mem = new DataView(this._inst.exports.mem.buffer);
          },
          // func nanotime1() int64
          "runtime.nanotime1": (sp) => {
            sp >>>= 0;
            setInt64(sp + 8, (timeOrigin + performance.now()) * 1e6);
          },
          // func walltime() (sec int64, nsec int32)
          "runtime.walltime": (sp) => {
            sp >>>= 0;
            const msec = (/* @__PURE__ */ new Date()).getTime();
            setInt64(sp + 8, msec / 1e3);
            this.mem.setInt32(sp + 16, msec % 1e3 * 1e6, true);
          },
          // func scheduleTimeoutEvent(delay int64) int32
          "runtime.scheduleTimeoutEvent": (sp) => {
            sp >>>= 0;
            const id = this._nextCallbackTimeoutID;
            this._nextCallbackTimeoutID++;
            this._scheduledTimeouts.set(
              id,
              setTimeout(
                () => {
                  this._resume();
                  while (this._scheduledTimeouts.has(id)) {
                    console.warn("scheduleTimeoutEvent: missed timeout event");
                    this._resume();
                  }
                },
                getInt64(sp + 8)
              )
            );
            this.mem.setInt32(sp + 16, id, true);
          },
          // func clearTimeoutEvent(id int32)
          "runtime.clearTimeoutEvent": (sp) => {
            sp >>>= 0;
            const id = this.mem.getInt32(sp + 8, true);
            clearTimeout(this._scheduledTimeouts.get(id));
            this._scheduledTimeouts.delete(id);
          },
          // func getRandomData(r []byte)
          "runtime.getRandomData": (sp) => {
            sp >>>= 0;
            crypto.getRandomValues(loadSlice(sp + 8));
          },
          // func finalizeRef(v ref)
          "syscall/js.finalizeRef": (sp) => {
            sp >>>= 0;
            const id = this.mem.getUint32(sp + 8, true);
            this._goRefCounts[id]--;
            if (this._goRefCounts[id] === 0) {
              const v = this._values[id];
              this._values[id] = null;
              this._ids.delete(v);
              this._idPool.push(id);
            }
          },
          // func stringVal(value string) ref
          "syscall/js.stringVal": (sp) => {
            sp >>>= 0;
            storeValue(sp + 24, loadString(sp + 8));
          },
          // func valueGet(v ref, p string) ref
          "syscall/js.valueGet": (sp) => {
            sp >>>= 0;
            const result = Reflect.get(loadValue(sp + 8), loadString(sp + 16));
            sp = this._inst.exports.getsp() >>> 0;
            storeValue(sp + 32, result);
          },
          // func valueSet(v ref, p string, x ref)
          "syscall/js.valueSet": (sp) => {
            sp >>>= 0;
            Reflect.set(loadValue(sp + 8), loadString(sp + 16), loadValue(sp + 32));
          },
          // func valueDelete(v ref, p string)
          "syscall/js.valueDelete": (sp) => {
            sp >>>= 0;
            Reflect.deleteProperty(loadValue(sp + 8), loadString(sp + 16));
          },
          // func valueIndex(v ref, i int) ref
          "syscall/js.valueIndex": (sp) => {
            sp >>>= 0;
            storeValue(sp + 24, Reflect.get(loadValue(sp + 8), getInt64(sp + 16)));
          },
          // valueSetIndex(v ref, i int, x ref)
          "syscall/js.valueSetIndex": (sp) => {
            sp >>>= 0;
            Reflect.set(loadValue(sp + 8), getInt64(sp + 16), loadValue(sp + 24));
          },
          // func valueCall(v ref, m string, args []ref) (ref, bool)
          "syscall/js.valueCall": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const m = Reflect.get(v, loadString(sp + 16));
              const args = loadSliceOfValues(sp + 32);
              const result = Reflect.apply(m, v, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 56, result);
              this.mem.setUint8(sp + 64, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 56, err);
              this.mem.setUint8(sp + 64, 0);
            }
          },
          // func valueInvoke(v ref, args []ref) (ref, bool)
          "syscall/js.valueInvoke": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const args = loadSliceOfValues(sp + 16);
              const result = Reflect.apply(v, void 0, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, result);
              this.mem.setUint8(sp + 48, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, err);
              this.mem.setUint8(sp + 48, 0);
            }
          },
          // func valueNew(v ref, args []ref) (ref, bool)
          "syscall/js.valueNew": (sp) => {
            sp >>>= 0;
            try {
              const v = loadValue(sp + 8);
              const args = loadSliceOfValues(sp + 16);
              const result = Reflect.construct(v, args);
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, result);
              this.mem.setUint8(sp + 48, 1);
            } catch (err) {
              sp = this._inst.exports.getsp() >>> 0;
              storeValue(sp + 40, err);
              this.mem.setUint8(sp + 48, 0);
            }
          },
          // func valueLength(v ref) int
          "syscall/js.valueLength": (sp) => {
            sp >>>= 0;
            setInt64(sp + 16, parseInt(loadValue(sp + 8).length));
          },
          // valuePrepareString(v ref) (ref, int)
          "syscall/js.valuePrepareString": (sp) => {
            sp >>>= 0;
            const str = encoder3.encode(String(loadValue(sp + 8)));
            storeValue(sp + 16, str);
            setInt64(sp + 24, str.length);
          },
          // valueLoadString(v ref, b []byte)
          "syscall/js.valueLoadString": (sp) => {
            sp >>>= 0;
            const str = loadValue(sp + 8);
            loadSlice(sp + 16).set(str);
          },
          // func valueInstanceOf(v ref, t ref) bool
          "syscall/js.valueInstanceOf": (sp) => {
            sp >>>= 0;
            this.mem.setUint8(sp + 24, loadValue(sp + 8) instanceof loadValue(sp + 16) ? 1 : 0);
          },
          // func copyBytesToGo(dst []byte, src ref) (int, bool)
          "syscall/js.copyBytesToGo": (sp) => {
            sp >>>= 0;
            const dst = loadSlice(sp + 8);
            const src = loadValue(sp + 32);
            if (!(src instanceof Uint8Array || src instanceof Uint8ClampedArray)) {
              this.mem.setUint8(sp + 48, 0);
              return;
            }
            const toCopy = src.subarray(0, dst.length);
            dst.set(toCopy);
            setInt64(sp + 40, toCopy.length);
            this.mem.setUint8(sp + 48, 1);
          },
          // func copyBytesToJS(dst ref, src []byte) (int, bool)
          "syscall/js.copyBytesToJS": (sp) => {
            sp >>>= 0;
            const dst = loadValue(sp + 8);
            const src = loadSlice(sp + 16);
            if (!(dst instanceof Uint8Array || dst instanceof Uint8ClampedArray)) {
              this.mem.setUint8(sp + 48, 0);
              return;
            }
            const toCopy = src.subarray(0, dst.length);
            dst.set(toCopy);
            setInt64(sp + 40, toCopy.length);
            this.mem.setUint8(sp + 48, 1);
          },
          debug: (value) => {
            console.log(value);
          }
        }
      };
    }
    async run(instance) {
      if (!(instance instanceof WebAssembly.Instance)) {
        throw new Error("Go.run: WebAssembly.Instance expected");
      }
      this._inst = instance;
      this.mem = new DataView(this._inst.exports.mem.buffer);
      this._values = [
        // JS values that Go currently has references to, indexed by reference id
        NaN,
        0,
        null,
        true,
        false,
        globalThis,
        this
      ];
      this._goRefCounts = new Array(this._values.length).fill(Infinity);
      this._ids = /* @__PURE__ */ new Map([
        // mapping from JS values to reference ids
        [0, 1],
        [null, 2],
        [true, 3],
        [false, 4],
        [globalThis, 5],
        [this, 6]
      ]);
      this._idPool = [];
      this.exited = false;
      let offset = 4096;
      const strPtr = (str) => {
        const ptr = offset;
        const bytes = encoder3.encode(str + "\0");
        new Uint8Array(this.mem.buffer, offset, bytes.length).set(bytes);
        offset += bytes.length;
        if (offset % 8 !== 0) {
          offset += 8 - offset % 8;
        }
        return ptr;
      };
      const argc = this.argv.length;
      const argvPtrs = [];
      this.argv.forEach((arg) => {
        argvPtrs.push(strPtr(arg));
      });
      argvPtrs.push(0);
      const keys = Object.keys(this.env).sort();
      keys.forEach((key) => {
        argvPtrs.push(strPtr(`${key}=${this.env[key]}`));
      });
      argvPtrs.push(0);
      const argv = offset;
      argvPtrs.forEach((ptr) => {
        this.mem.setUint32(offset, ptr, true);
        this.mem.setUint32(offset + 4, 0, true);
        offset += 8;
      });
      const wasmMinDataAddr = 4096 + 8192;
      if (offset >= wasmMinDataAddr) {
        throw new Error("total length of command line and environment variables exceeds limit");
      }
      this._inst.exports.run(argc, argv);
      if (this.exited) {
        this._resolveExitPromise();
      }
      await this._exitPromise;
    }
    _resume() {
      if (this.exited) {
        throw new Error("Go program has already exited");
      }
      this._inst.exports.resume();
      if (this.exited) {
        this._resolveExitPromise();
      }
    }
    _makeFuncWrapper(id) {
      const go = this;
      return function() {
        const event = { id, this: this, args: arguments };
        go._pendingEvent = event;
        go._resume();
        return event.result;
      };
    }
  };
})();

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/wasm-instance.js
var here = path.dirname(fileURLToPath(import.meta.url));
var wasmPath = path.join(here, "sh-ast.wasm");
function isShimExports(value) {
  const candidate = value;
  return candidate.mem instanceof WebAssembly.Memory && typeof candidate.alloc === "function" && typeof candidate.free === "function";
}
var wasmModule;
var shimExports;
function ensureInstance() {
  if (shimExports)
    return shimExports;
  wasmModule ??= new WebAssembly.Module(fs2.readFileSync(wasmPath));
  const go = new Go();
  const instance = new WebAssembly.Instance(wasmModule, go.importObject);
  void go.run(instance);
  if (!isShimExports(instance.exports)) {
    throw new ShInternalError("bridge: WASM shim did not export the expected alloc/free/mem linear-memory ABI");
  }
  shimExports = instance.exports;
  return shimExports;
}
function toAddress(raw) {
  return raw >>> 0;
}
function viewMemory(memory, ptr, len) {
  try {
    return len === void 0 ? new Uint8Array(memory.buffer) : new Uint8Array(memory.buffer, ptr, len);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new ShInternalError(`The syntax bridge could not address WASM linear memory (address ${String(ptr)}, ${String(len ?? "whole buffer")} bytes); memory may be exhausted: ${error.message}`);
    }
    throw error;
  }
}
var encoder = new TextEncoder();
var decoder = new TextDecoder();
function callSyntax(operation, payload, options = "{}") {
  const exports = ensureInstance();
  const process2 = exports.syntaxProcess;
  if (typeof process2 !== "function") {
    throw new ShInternalError("The installed WASM asset does not export the lossless syntax protocol");
  }
  const allocations = [];
  const write = (bytes) => {
    const ptr = toAddress(exports.alloc(bytes.length));
    allocations.push(ptr);
    if (ptr === 0)
      throw new ShInternalError("The syntax bridge returned a null input allocation");
    viewMemory(exports.mem, ptr, bytes.length).set(bytes);
    return { ptr, len: bytes.length };
  };
  try {
    const op = write(encoder.encode(operation));
    const input = write(payload);
    const opts = write(encoder.encode(options));
    const result = toAddress(process2(op.ptr, op.len, input.ptr, input.len, opts.ptr, opts.len));
    if (result === 0)
      throw new ShInternalError("The syntax bridge returned a null result");
    allocations.push(result);
    const memory = viewMemory(exports.mem, result);
    if (result >= memory.length)
      throw new ShInternalError("The syntax bridge returned an out-of-bounds result");
    const end = memory.indexOf(0, result);
    if (end === -1)
      throw new ShInternalError("The syntax bridge result has no terminator");
    return decoder.decode(memory.subarray(result, end));
  } finally {
    for (const ptr of allocations)
      exports.free(ptr);
  }
}

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/syntax.js
function parseSync(source, options = {}) {
  return invokeParse("parse", source, options).file;
}
function invokeParse(operation, source, options) {
  if (typeof source !== "string" && !(source instanceof Uint8Array))
    throw new InputError("Source must be a string or Uint8Array");
  if (typeof source === "string")
    assertUnicodeString(source);
  const bytes = typeof source === "string" ? new TextEncoder().encode(source) : source;
  validateOptions(options);
  const result = decodeResponse(operation, bytes, encodeWire(options));
  const file = result.File === null ? null : restoreSyntaxFile(result.File) ? result.File : void 0;
  throwResponseError(result, file);
  if (!file)
    throw new ShInternalError("The syntax parser returned an incomplete or invalid File record");
  return { file, response: result };
}
function validateOptions(options) {
  if (!isRecord(options))
    throw new InputError("Parser options must be a data record");
  const allowed = /* @__PURE__ */ new Set(["Filename", "KeepComments", "Variant", "StopAt", "RecoverErrors"]);
  for (const [name, value] of Object.entries(options)) {
    if (!allowed.has(name))
      throw new InputError(`Unknown parser option: ${name}`);
    if ((name === "Filename" || name === "StopAt") && !isGoString(value))
      throw new InputError(`${name} must be a string or byte array`);
    if (name === "KeepComments" && typeof value !== "boolean")
      throw new InputError("KeepComments must be boolean");
    if ((name === "Variant" || name === "RecoverErrors") && typeof value !== "bigint" && (typeof value !== "number" || !Number.isSafeInteger(value))) {
      throw new InputError(`${name} must be a safe integer or bigint`);
    }
  }
}
function decodeResponse(operation, payload, options) {
  const result = decodeWire(callSyntax(operation, payload, options));
  if (!isRecord(result))
    throw new ShInternalError("The syntax bridge returned a non-record response");
  return result;
}
function throwResponseError(result, file) {
  if (result.Error !== void 0) {
    const error = result.Error;
    if (!isRecord(error) || !isGoString(error.Message))
      throw new ShInternalError("The syntax bridge returned a malformed error");
    if (error.Kind === "InputError")
      throw new InputError(error.Message);
    if (error.Kind === "ParseDepthError") {
      if (typeof error.MaxDepth !== "number" || !Number.isSafeInteger(error.MaxDepth) || error.MaxDepth <= 0 || typeof error.Depth !== "number" || !Number.isSafeInteger(error.Depth) || error.Depth <= error.MaxDepth || Object.hasOwn(result, "File") || Object.hasOwn(result, "Positions") || Object.hasOwn(result, "PositionErrors")) {
        throw new ShInternalError("The syntax bridge returned a malformed parser resource refusal");
      }
      throw new ShParseMaxDepthError(error.MaxDepth, error.Depth);
    }
    if (error.Kind === "InternalError")
      throw new ShInternalError(typeof error.Message === "string" ? error.Message : new TextDecoder().decode(error.Message));
    if (file === void 0 || !isGoString(error.Filename) || !isSyntaxPos(error.Pos))
      throw new ShInternalError("The syntax bridge dropped a partial result or error position");
    if (error.Kind === "ParseError" && isGoString(error.Text) && typeof error.Incomplete === "boolean") {
      throw new ParseError(error.Message, error.Filename, error.Pos, error.Text, error.Incomplete, file);
    }
    if (error.Kind === "LangError" && isGoString(error.Feature) && Array.isArray(error.Langs) && error.Langs.every((lang) => typeof lang === "number" && Number.isSafeInteger(lang)) && typeof error.LangUsed === "number") {
      throw new LangError(error.Message, error.Filename, error.Pos, error.Feature, error.Langs, error.LangUsed, file);
    }
    throw new ShInternalError("The syntax bridge returned an unknown or incomplete upstream error");
  }
}

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/syntax-print-wire.js
var records = new Map(Object.keys(SYNTAX_SCHEMA).sort().map((type, index) => [
  type,
  { tag: index + 1, fields: Object.entries(SYNTAX_SCHEMA[type].fields) }
]));
var encoder2 = new TextEncoder();
var typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
function typedArrayGetter(name) {
  const property = Object.getOwnPropertyDescriptor(typedArrayPrototype, name);
  return property.get;
}
var byteLength = typedArrayGetter("byteLength");
var arrayLength = typedArrayGetter("length");
var defaultValueOf = Object.getOwnPropertyDescriptor(Object.prototype, "valueOf")?.value;
var maximumRetainedBytes = 8 * 1024 ** 2;

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/syntax-walk.js
var typedArrayPrototype2 = Object.getPrototypeOf(Uint8Array.prototype);
var done = Symbol("walk-done");
var stepping = Symbol("walk-stepping");

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/generated/syntax-constants.js
var LangPOSIX = 2;

// ../../node_modules/.pnpm/sh-ast@0.17.0/node_modules/sh-ast/dist/index.js
var SYNTAX_SCHEMA2 = deepFreeze(SYNTAX_SCHEMA);
var SYNTAX_INTERFACES2 = deepFreeze(SYNTAX_INTERFACES);

// src/commands/draft.ts
import { existsSync as existsSync12, lstatSync as lstatSync5, mkdirSync as mkdirSync5, readFileSync as readFileSync9, realpathSync as realpathSync3, writeFileSync as writeFileSync6 } from "node:fs";
import { basename as basename2, dirname as dirname7, join as join9, relative as relative2 } from "node:path";
var NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
function skeleton(name, purpose, args) {
  return `#!/usr/bin/env bash
# ${name}: ${purpose ?? "describe the one operation this tool performs"}
# Draft written by \`toolfab draft\`. Replace the body below: one operation,
# fixed scope, validated arguments, --help, and fail closed on anything else.
set -euo pipefail

usage() { echo '${`usage: ${name}${args ? ` ${args}` : ""}`.replaceAll("'", "'\\''")}' >&2; }
if [[ "\${1:-}" == "--help" ]]; then usage; exit 0; fi

echo "${name}: not implemented yet" >&2
exit 1
`;
}
function lstatExists(path2) {
  try {
    lstatSync5(path2);
    return true;
  } catch {
    return false;
  }
}
function draftTarget(registry, scope, name, defaultPath) {
  const { tools } = registry;
  let index = tools.findIndex((tool) => tool !== null && _registeredToolName(tool) === name && !_isQuarantinedRegistryPath(tool.path, scope.kind, scope.homeProject));
  if (index === -1) {
    const defaultEntry = _findToolEntry(tools, defaultPath);
    if (defaultEntry.ambiguous) return { ok: false, error: _ambiguousEntryMessage(defaultPath) };
    if (tools[defaultEntry.index]?.status === "approved") index = defaultEntry.index;
  }
  if (index === -1) {
    const retired = tools.flatMap((tool, i) => tool !== null && _wasRetiredAs(tool, name) && !_isQuarantinedRegistryPath(tool.path, scope.kind, scope.homeProject) ? [i] : []);
    if (retired.length > 1) {
      return { ok: false, error: `Error: more than one retired tool was approved as "${name}". Draft using its current name. Nothing written.
` };
    }
    index = retired[0] ?? -1;
  }
  const existing = tools[index] ?? null;
  if (existing === null) return { ok: true, index, existing, livePath: defaultPath };
  const livePath = scope.normalizeRegistered(existing.path);
  if (livePath === null) {
    return { ok: false, error: `Error: the registry path for "${name}" is invalid. Nothing written.
` };
  }
  const found = _findToolEntry(tools, livePath);
  if (found.ambiguous) return { ok: false, error: _ambiguousEntryMessage(livePath) };
  if (found.index !== index) {
    return { ok: false, error: `Error: approve cannot resolve the recorded path "${_metadataText(existing.path)}". Nothing written.
` };
  }
  return { ok: true, index, existing, livePath };
}
function validExampleSyntax(example) {
  try {
    const file = parseSync(example, { Variant: LangPOSIX, KeepComments: true });
    const statement = file.Stmts?.[0];
    return file.Stmts?.length === 1 && statement != null && statement.Cmd?.Type === "CallExpr" && !statement.Background && !statement.Negated && !statement.Coprocess && !statement.Disown && !statement.Semicolon.IsValid && !statement.Comments?.length && !file.Last?.length && !statement.Redirs?.length && !statement.Cmd.Assigns?.length;
  } catch {
    return false;
  }
}
function _runDraft(opts) {
  const { name } = opts;
  if (!NAME_RE.test(name)) {
    process.stderr.write(
      `Error: invalid tool name "${name}". Use lowercase letters, digits, ".", "_" or "-", starting with a letter or digit (at most 64 characters). Nothing written.
`
    );
    return 1;
  }
  if (opts.replaces !== void 0 && !_readReplaces(opts.replaces)) {
    process.stderr.write("Error: each --replaces value must be a non-empty command prefix on one line. Nothing written.\n");
    return 1;
  }
  for (const [flag, patterns] of [["--covers", opts.covers], ["--watch", opts.watch]]) {
    for (const pattern of patterns ?? []) {
      if (!_toRegExp(pattern)) {
        process.stderr.write(`Error: ${flag} "${pattern}" is not a valid JavaScript regular expression. Nothing written.
`);
        return 1;
      }
    }
  }
  const resolution = _resolveScope(opts.userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const scope = resolution.scope;
  const userFlag = scope.kind === "user" ? " --user" : "";
  const defaultPath = scope.kind === "user" ? `${_USER_LIVE_DIR}/${name}` : `scripts/use-only-toolfab-to-run/${name}`;
  const stagedPath = scope.kind === "user" ? `staging/${name}` : `.claude/toolfab/staging/${name}`;
  const stagedAbs = scope.stagedAbs(stagedPath);
  let registry;
  if (existsSync12(scope.regPath)) {
    const parsed = _readRegistry(scope.regPath);
    if (!parsed) {
      process.stderr.write(
        `Error: ${scope.regPath} exists but does not parse as a toolfab registry (expected {"version": 1, "tools": [...]}). Fix it first; nothing written.
`
      );
      return 1;
    }
    registry = parsed;
  } else {
    registry = { version: 1, tools: [] };
  }
  const configPath = join9(scope.stateDir, "config.json");
  let config = null;
  if (opts.watch && opts.watch.length > 0) {
    const raw = existsSync12(configPath) ? _readJsonOrNull(configPath) : {};
    if (!_isPlainObject(raw)) {
      process.stderr.write(`Error: ${configPath} exists but does not parse as a JSON object. Fix it first; nothing written.
`);
      return 1;
    }
    if (existsSync12(configPath) && lstatSync5(configPath).isSymbolicLink()) {
      process.stderr.write(`Error: ${configPath} is a symlink; edit the file it points to by hand. Nothing written.
`);
      return 1;
    }
    if (raw["watchlist"] !== void 0 && !_isPlainObject(raw["watchlist"])) {
      process.stderr.write(`Error: "watchlist" in ${configPath} is not an object. Fix it first; nothing written.
`);
      return 1;
    }
    const watchlist = _isPlainObject(raw["watchlist"]) ? raw["watchlist"] : {};
    if (watchlist["add"] !== void 0 && !Array.isArray(watchlist["add"])) {
      process.stderr.write(`Error: "watchlist.add" in ${configPath} is not an array. Fix it first; nothing written.
`);
      return 1;
    }
    const add = Array.isArray(watchlist["add"]) ? watchlist["add"] : [];
    config = { ...raw, watchlist: { ...watchlist, add: [...add, ...opts.watch.filter((p) => !add.includes(p))] } };
  }
  const target = draftTarget(registry, scope, name, defaultPath);
  if (!target.ok) {
    process.stderr.write(target.error);
    return 1;
  }
  const { index, existing, livePath } = target;
  const examplePrefix = _suggestToolfabCommand(`run ${name}`);
  if (!existing && !opts.example || opts.example !== void 0 && (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(opts.example) || !validExampleSyntax(opts.example) || !(opts.example === examplePrefix || opts.example.startsWith(`${examplePrefix} `)))) {
    process.stderr.write(`Error: --example must use the form npx toolfab run <name> [args], starting with "${examplePrefix}", as a complete POSIX shell word list on one line without control characters. Nothing written.
`);
    return 1;
  }
  if (existing?.status === "approved") {
    const identity = _registeredToolName(existing);
    const proposedName = existing.name;
    if (proposedName !== identity || name !== identity) {
      process.stderr.write(
        `Error: "${_metadataText(proposedName)}" was approved as "${_metadataText(identity ?? "(unnamed)")}". Run \`${_revokeCommandFor(scope, registry, index, livePath)}\` and re-draft. Nothing written.
`
      );
      return 1;
    }
  }
  const reservation = _nameReservationError(scope, registry, index, name);
  if (reservation) {
    process.stderr.write(reservation);
    return 1;
  }
  const liveAbs = scope.scriptAbs(livePath);
  const metadataFlags = [
    ["--purpose", opts.purpose],
    ["--args", opts.args],
    ["--example", opts.example],
    ["--scope", opts.scope],
    ["--covers", opts.covers]
  ].filter(([, value]) => value !== void 0);
  if (existing?.status === "approved" && metadataFlags.length > 0) {
    process.stderr.write(
      `Error: "${name}" is approved, and its ${metadataFlags.map(([flag]) => flag.slice(2)).join(", ")} take effect as soon as they change, without approval. toolfab draft only stages a new script for an approved tool: run it without ${metadataFlags.map(([flag]) => flag).join(", ")}. Propose metadata changes to your operator, who edits ${scope.regPath} and reviews the change. Nothing written.
`
    );
    return 1;
  }
  const since = (/* @__PURE__ */ new Date()).toISOString();
  const previousStaged = existing && _isPlainObject(existing.staged) ? existing.staged : {};
  const isRevision = existing?.status === "approved";
  const isDraft = !existing || existing.status === "draft";
  const { replaces: registeredReplaces, ...existingFields } = existing ?? {};
  const previousReplaces = previousStaged["replaces"];
  const pendingReplaces = opts.replaces ?? (previousReplaces === void 0 && isDraft ? registeredReplaces : previousReplaces);
  const entry = {
    ...existingFields,
    name,
    path: existing?.path ?? livePath,
    ...opts.purpose !== void 0 ? { purpose: opts.purpose } : existing?.purpose !== void 0 ? {} : { purpose: "" },
    ...opts.args !== void 0 ? { args: opts.args } : existing?.args !== void 0 ? {} : { args: "" },
    ...opts.example !== void 0 ? { example: opts.example } : {},
    ...opts.scope !== void 0 ? { scope: opts.scope } : {},
    ...opts.covers !== void 0 ? { covers: opts.covers } : existing?.covers !== void 0 ? {} : { covers: [] },
    ...!isDraft && registeredReplaces !== void 0 ? { replaces: registeredReplaces } : {},
    status: existing?.status ?? "draft",
    // The staged hash is advisory bookkeeping that approve never trusts; a stale one is dropped.
    staged: {
      ...Object.fromEntries(Object.entries(previousStaged).filter(([key]) => key !== "sha256")),
      ...pendingReplaces !== void 0 ? { replaces: pendingReplaces } : {},
      path: stagedPath,
      note: opts.note ?? (typeof previousStaged["note"] === "string" ? previousStaged["note"] : isRevision ? "proposed revision" : "new tool"),
      since
    }
  };
  const tools = [...registry.tools];
  if (index >= 0) tools[index] = entry;
  else tools.push(entry);
  let shadowNote = "";
  if (scope.kind === "project" && !existing) {
    const home = _resolveHome();
    const personal = home ? _readRegistry(_userRegistryPath(home)) : null;
    if (personal?.tools.some((tool) => tool !== null && _registeredToolName(tool) === name)) {
      shadowNote = `Note: you have a personal tool named "${name}"; in this project the new tool hides it.
`;
    }
  }
  let scriptNote;
  if (existsSync12(stagedAbs) || lstatExists(stagedAbs)) {
    scriptNote = `kept the existing staged script at ${stagedPath}`;
  } else {
    mkdirSync5(dirname7(stagedAbs), { recursive: true });
    const expectedState = scope.kind === "user" ? join9(realpathSync3(dirname7(scope.stateDir)), basename2(scope.stateDir)) : join9(realpathSync3(scope.root), relative2(scope.root, scope.stateDir));
    const expectedStaging = join9(expectedState, "staging");
    if (realpathSync3(dirname7(stagedAbs)) !== expectedStaging) {
      process.stderr.write(
        `Error: ${dirname7(stagedAbs)} is not a plain staging directory under ${scope.stateDir} (is it a symlink?). Nothing written.
`
      );
      return 1;
    }
    const startFrom = isRevision && existsSync12(liveAbs) ? readFileSync9(liveAbs) : skeleton(name, opts.purpose, opts.args);
    writeFileSync6(stagedAbs, startFrom, { flag: "wx", mode: 420 });
    scriptNote = isRevision ? `copied the live script to ${stagedPath} so you can edit it` : `wrote a skeleton script to ${stagedPath}`;
  }
  _atomicWrite(scope.regPath, _toJsonFile({ ...registry, tools }));
  if (config) _atomicWrite(configPath, _toJsonFile(config));
  const approveTarget = scope.kind === "user" && livePath === defaultPath ? name : _formatLifecyclePathArgument(livePath);
  const lintTarget = scope.kind === "user" ? scope.stagedAbs(stagedPath) : stagedPath;
  const entryCovers = Array.isArray(entry.covers) ? entry.covers : [];
  process.stdout.write(
    `${existing ? "Updated" : "Added"} the ${isRevision ? "revision" : "draft"} entry for "${name}" in ${scope.regPath}; ${scriptNote}.
` + shadowNote + (config ? `Added ${String(opts.watch?.length ?? 0)} pattern(s) to watchlist.add in ${configPath}.
` : "") + (isRevision ? `The approved version remains live; staged changes take effect on approval.

` : `Nothing is live or granted until the draft is approved.

`) + `Next:
  1. Write the script in ${lintTarget}.
  2. ${_suggestToolfabCommand(`lint ${_formatPathArgument(lintTarget)}`)}
` + (entryCovers.length > 0 ? `     Use the check command (\`${_suggestToolfabCommand('check "<a command this tool replaces>"')}\`); it must say "Watched: yes".
     If not, re-run \`${_suggestToolfabCommand(`draft ${name}${userFlag} --watch '<regex>'`)}\` to add a watchlist pattern.
` : `     If the tool replaces a broad command, re-run \`${_suggestToolfabCommand(`draft ${name}${userFlag} --covers '<regex>'`)}\`
     and use the check command (\`${_suggestToolfabCommand('check "<that command>"')}\`); add --watch '<regex>' if it says "Watched: no".
`) + `  3. ${_suggestToolfabCommand(`approve ${approveTarget}${userFlag} --dry-run`)}
`
  );
  return 0;
}

// src/commands/check.ts
import { existsSync as existsSync13 } from "node:fs";
import { join as join10 } from "node:path";
function coverPattern(entry) {
  if (typeof entry === "string") return entry;
  if (_isPlainObject(entry) && typeof entry["pattern"] === "string") return entry["pattern"];
  return null;
}
function hookRegistryEntries(regPath) {
  const parsed = _readJsonOrNull(regPath);
  if (!_isPlainObject(parsed)) return null;
  const tools = parsed["tools"];
  return Array.isArray(tools) ? tools : null;
}
function hookProjectDisplayPath(path2) {
  if (!path2.startsWith("./")) return path2;
  const rest = path2.slice(2);
  return rest.includes("/") && !rest.startsWith("/") ? rest : path2;
}
function _runCheck(command) {
  const root = _projectRoot();
  const home = _resolveHome();
  const userStateDir = home ? _userStateDir(home, process.env, process.platform) : null;
  const legacyStateDir = home ? _legacyUserStateDir(home) : null;
  if (legacyStateDir && userStateDir && (existsSync13(join10(legacyStateDir, "registry.json")) || existsSync13(join10(legacyStateDir, "config.json")))) {
    process.stderr.write(
      `Toolfab now reads user state from ${userStateDir}. Files left in ~/.claude/toolfab act as the home directory's project files. Move personal files out of that directory, then re-draft and approve personal tools with --user.
`
    );
  }
  const projectRegistryPath = _registryPathFor(root);
  const userRegistryPath = userStateDir ? join10(userStateDir, "registry.json") : null;
  const projectStateDir = join10(root, ".claude", "toolfab");
  const homeProject = home !== null && _sameFile(root, home);
  const projectConfigPath = join10(projectStateDir, "config.json");
  const userConfigPath = userStateDir ? join10(userStateDir, "config.json") : null;
  const projectIsUser = userRegistryPath !== null && _sameFile(projectRegistryPath, userRegistryPath);
  const projectConfigIsUser = userConfigPath !== null && _sameFile(projectConfigPath, userConfigPath);
  const watchlist = _effectiveWatchlist(projectConfigIsUser ? null : userConfigPath, projectConfigPath);
  const watchedBy = watchlist.find((p) => _safeTest(_toRegExp(p.pattern, "m"), command));
  const scopes = [];
  if (!projectIsUser) scopes.push({ label: "project", regPath: projectRegistryPath, userScope: false });
  if (userRegistryPath) scopes.push({ label: "user", regPath: userRegistryPath, userScope: true });
  const hits = [];
  const invalid = [];
  const migrations = [];
  const pending = [];
  const projectNames = /* @__PURE__ */ new Set();
  for (const s of scopes) {
    if (!existsSync13(s.regPath)) continue;
    const entries = hookRegistryEntries(s.regPath);
    if (!entries) {
      invalid.push(`${s.regPath} does not parse or has no "tools" list, so the hook ignores every tool in it.`);
      continue;
    }
    for (const [index, entry] of entries.entries()) {
      if (!_isPlainObject(entry)) {
        if (entry !== null) invalid.push(`${s.regPath}: tools[${String(index)}] is not a tool record, so the hook skips it.`);
        continue;
      }
      const tool = entry;
      const identity = _registeredToolName(tool);
      if (typeof tool.path !== "string") {
        invalid.push(`${_metadataText(identity)}: path is not a string, so the hook ignores this tool.`);
        continue;
      }
      if (s.label === "user") {
        if (!_normalizeUserRegistryPath(tool.path)) {
          invalid.push(
            `${_metadataText(identity)}: personal tool path "${_metadataText(tool.path)}" is not ${_USER_LIVE_DIR}/<name>, so the hook ignores this tool.`
          );
          continue;
        }
      } else {
        if (homeProject && _isLegacyUserRegistryPath(tool.path)) continue;
        projectNames.add(identity);
      }
      const migration = _replacementMigrationProblem(tool, s.userScope);
      if (migration) migrations.push(`${_metadataText(identity)} (${s.label}): ${migration}`);
      const staged = _readStagedDraft(tool.staged);
      if (staged) {
        const declaration = _pendingReplaces(tool, staged);
        const prefixes = _readReplaces(declaration);
        if (prefixes) pending.push(`${_metadataText(identity)} (${s.label}): ${prefixes.map(({ text }) => `\`${text}\``).join(", ")}`);
        else if (declaration !== void 0) invalid.push(`${_metadataText(identity)}: replaces must be a non-empty list of one-line prefixes.`);
      }
      if (s.label === "user" && projectNames.has(identity)) continue;
      const covers = Array.isArray(tool.covers) ? tool.covers : [];
      for (const entry2 of covers) {
        const pattern = coverPattern(entry2);
        if (pattern === null) continue;
        const re = _toRegExp(pattern);
        if (!re) {
          invalid.push(`${_metadataText(identity)}: covers "${pattern}" is not a valid regular expression, so it never matches.`);
          continue;
        }
        if (!_safeTest(re, command)) continue;
        hits.push({
          name: _metadataText(identity),
          purpose: _metadataText(tool.purpose || "see the registry"),
          scopeLabel: s.label,
          status: typeof tool.status === "string" ? tool.status : "unknown",
          call: callFor(tool, s.userScope ? userStateDir : null),
          pattern
        });
        break;
      }
    }
  }
  const lines = [
    `Command: ${command}`,
    "(This checks the hook's redirect step only. A command that runs a registered tool's own path is decided by that tool's status and pin; see toolfab verify.)",
    ""
  ];
  lines.push(
    watchedBy ? `Watched: yes, by \`${watchedBy.pattern}\` (${watchedBy.source}).` : `Watched: no. No effective watchlist pattern matches, so the hook never redirects it.`
  );
  if (hits.length === 0) {
    lines.push("Covered: No tool's covers match this command.");
  } else {
    lines.push("Covered by:");
    for (const h of hits) {
      const guidance = h.call === null ? `${h.purpose}. ${_unsupportedInvocationPathNote(h.scopeLabel === "user")}` : `runs as \`${h.call}\``;
      lines.push(`  - ${h.name} (${h.scopeLabel}, ${h.status}) via \`${h.pattern}\`; ${guidance}`);
    }
  }
  for (const note of invalid) lines.push(`Warning: ${note}`);
  if (pending.length) {
    lines.push("Pending replaces (recorded for approval; the hook currently uses covers):");
    for (const declaration of pending) lines.push(`  - ${declaration}`);
  }
  lines.push("");
  const approved = hits.find((h) => h.status === "approved");
  const firstHit = hits[0];
  if (watchedBy && approved) {
    lines.push(approved.call === null ? `Result: the hook would deny this command because the approved ${approved.name} tool covers it.` : `Result: the hook would redirect this command to \`${approved.call}\` (the approved ${approved.name} tool).`);
  } else if (watchedBy && firstHit) {
    const afterApproval = firstHit.call === null ? "The hook will deny this command once the covering tool is approved." : `It will redirect to \`${firstHit.call}\` once approved (the ${firstHit.name} tool is ${firstHit.status}).`;
    lines.push(`Result: passes through to the normal permission flow today. ${afterApproval}`);
  } else if (watchedBy) {
    lines.push("Result: passes through to the normal permission flow (watched, but no tool covers it).");
  } else if (hits.length > 0) {
    lines.push(
      `Result: passes through to the normal permission flow. Covers only take effect for watched commands. To make the hook redirect it, add a watchlist pattern, for example:
  ${_suggestToolfabCommand(`draft ${_formatPathArgument(hits[0]?.name ?? "<name>")}${hits[0]?.scopeLabel === "user" ? " --user" : ""} --watch ${_formatPathArgument(hits[0]?.pattern ?? "<regex>")}`)}`
    );
  } else {
    lines.push("Result: passes through to the normal permission flow.");
  }
  for (const note of migrations) process.stderr.write(`Warning: ${note}
`);
  process.stdout.write(lines.join("\n") + "\n");
  return 0;
}
function callFor(tool, userToolsDir) {
  const raw = typeof tool.path === "string" ? tool.path : "";
  const path2 = userToolsDir ? join10(userToolsDir, raw.trim()) : hookProjectDisplayPath(raw);
  const hostUsesRunRule = !!(process.env["CLAUDE_PROJECT_DIR"] || process.env["TOOLFAB_PROJECT_DIR"]) && !process.env["CURSOR_PROJECT_DIR"] && !process.env["CURSOR_PLUGIN_ROOT"];
  const needsQuoting = _needsInvocationPathQuoting(path2);
  const identity = _registeredToolName(tool);
  const name = typeof identity === "string" && _TOOL_NAME.test(identity) ? identity : null;
  const byName = hostUsesRunRule && name !== null && (tool.permissionRule === _runRuleFor(name) || userToolsDir !== null && needsQuoting);
  if (!byName && needsQuoting) return null;
  const shown = byName ? `toolfab run ${name}` : path2;
  const args = typeof tool.args === "string" && tool.args ? ` ${tool.args}` : "";
  return `${shown}${args}`;
}

// src/main.ts
import { resolve as resolve5 } from "node:path";

// src/lib/settings-recovery.ts
import { existsSync as existsSync14, lstatSync as lstatSync6, readFileSync as readFileSync10, readdirSync as readdirSync2, readlinkSync as readlinkSync2, renameSync as renameSync4, rmdirSync, rmSync as rmSync4 } from "node:fs";
import { dirname as dirname8, isAbsolute as isAbsolute2, join as join11 } from "node:path";
import { isDeepStrictEqual as isDeepStrictEqual2 } from "node:util";
function containsSettings(current, original) {
  if (Array.isArray(original)) {
    if (!Array.isArray(current)) return false;
    let position = 0;
    for (const item of current) if (position < original.length && containsSettings(item, original[position])) position++;
    return position === original.length;
  }
  if (_isPlainObject(original)) {
    return _isPlainObject(current) && Object.entries(original).every(([key, value]) => key in current && containsSettings(current[key], value));
  }
  return isDeepStrictEqual2(current, original);
}
function _hasSettingsBackups(path2) {
  const parent = dirname8(path2);
  if (!existsSync14(parent)) return false;
  return readdirSync2(parent, { withFileTypes: true }).some((entry) => entry.isDirectory() && /^\.toolfab-settings-(?:p[1-9][0-9]*-)?[a-zA-Z0-9]{6}$/.test(entry.name));
}
function _recoverSettingsBackups(path2) {
  const parent = dirname8(path2);
  if (!existsSync14(parent)) return null;
  try {
    for (const entry of readdirSync2(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const match = /^\.toolfab-settings-(?:p([1-9][0-9]*)-)?[a-zA-Z0-9]{6}$/.exec(entry.name);
      if (!match) continue;
      if (match[1] !== void 0) {
        const pid = Number(match[1]);
        if (!Number.isSafeInteger(pid)) return `Cannot identify the approval that saved settings in ${join11(parent, entry.name)}.`;
        try {
          process.kill(pid, 0);
          return `An approval is still active with saved settings in ${join11(parent, entry.name)}.`;
        } catch (error) {
          if (!(error instanceof Error) || !("code" in error) || error.code !== "ESRCH") {
            return `Cannot determine whether the approval with saved settings in ${join11(parent, entry.name)} is active.`;
          }
        }
      }
      const dir = join11(parent, entry.name);
      const backup = join11(dir, "original");
      const contents = readdirSync2(dir);
      if (contents.some((name) => name !== "original")) return `Unexpected files in ${dir}; inspect them before continuing.`;
      if (contents.length === 0) {
        rmdirSync(dir);
        continue;
      }
      if (lstatSync6(path2, { throwIfNoEntry: false }) === void 0) {
        renameSync4(backup, path2);
      } else {
        const backupEntry = lstatSync6(backup);
        const target = backupEntry.isSymbolicLink() ? readlinkSync2(backup) : null;
        const backupSource = target === null ? backup : isAbsolute2(target) ? target : `${parent}/${target}`;
        const original = JSON.parse(readFileSync10(backupSource, "utf8"));
        const current = JSON.parse(readFileSync10(path2, "utf8"));
        if (!containsSettings(current, original)) return `Settings at ${path2} differ from the saved entry at ${backup}; inspect both before continuing.`;
        rmSync4(backup);
      }
      rmdirSync(dir);
    }
    return null;
  } catch (error) {
    return `Could not recover settings in ${parent}: ${_errorMessage(error)}`;
  }
}

// src/lib/settings-lock.ts
import { createHash as createHash2, randomUUID } from "node:crypto";
import { closeSync, lstatSync as lstatSync7, mkdirSync as mkdirSync6, openSync, readFileSync as readFileSync11, readdirSync as readdirSync3, realpathSync as realpathSync4, unlinkSync as unlinkSync3, writeFileSync as writeFileSync7 } from "node:fs";
import { userInfo } from "node:os";
import { basename as basename3, dirname as dirname9, join as join12 } from "node:path";
var WAIT_MS = 3e3;
var POLL_MS = 50;
function canonicalSettingsEntry(settings) {
  let parent = dirname9(settings);
  const missing = [];
  for (; ; ) {
    try {
      return join12(realpathSync4.native(parent), ...missing, basename3(settings));
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
      const next = dirname9(parent);
      if (next === parent) throw error;
      missing.unshift(basename3(parent));
      parent = next;
    }
  }
}
function _settingsLockPath(settings) {
  const user = process.getuid?.() ?? createHash2("sha256").update(userInfo().username).digest("hex");
  const key = createHash2("sha256").update(canonicalSettingsEntry(settings)).digest("hex");
  const temporaryRoot = process.platform === "win32" ? join12(userInfo().homedir, "AppData", "Local", "Temp") : "/tmp";
  return join12(temporaryRoot, `toolfab-locks-${String(user)}`, `${key}.lock`);
}
function stalePid(pid) {
  if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "ESRCH";
  }
}
function removeStaleLock(lock) {
  const dir = dirname9(lock);
  const prefix = `${basename3(lock)}.claim-`;
  const claimName = `${prefix}${String(process.pid)}-${randomUUID()}`;
  const claim = join12(dir, claimName);
  const fd = openSync(claim, "wx", 384);
  closeSync(fd);
  try {
    for (const name of readdirSync3(dir)) {
      if (name === claimName) continue;
      if (!name.startsWith(prefix)) continue;
      const match = /^([1-9][0-9]*)-([0-9a-f-]{36})$/.exec(name.slice(prefix.length));
      if (!match) continue;
      if (!stalePid(Number(match[1]))) return false;
      try {
        unlinkSync3(join12(dir, name));
      } catch {
      }
    }
    const before = lstatSync7(lock);
    if (!before.isFile()) return false;
    const record = JSON.parse(readFileSync11(lock, "utf8"));
    const after = lstatSync7(lock);
    if (before.dev !== after.dev || before.ino !== after.ino || !_isRecord(record) || !stalePid(record["pid"])) return false;
    unlinkSync3(lock);
    return true;
  } finally {
    unlinkSync3(claim);
  }
}
function _withSettingsLock(settings, action) {
  let lock;
  try {
    lock = _settingsLockPath(settings);
    const dir = dirname9(lock);
    mkdirSync6(dir, { recursive: true, mode: 448 });
    const entry = lstatSync7(dir);
    const uid = process.getuid?.();
    if (!entry.isDirectory() || uid !== void 0 && (entry.uid !== uid || (entry.mode & 63) !== 0)) {
      throw new Error(`lock directory ${dir} is not private to this user`);
    }
  } catch (error) {
    process.stderr.write(`Error: could not prepare settings lock for ${settings}: ${_errorMessage(error)}
`);
    return 1;
  }
  const deadline = Date.now() + WAIT_MS;
  for (; ; ) {
    let fd;
    try {
      fd = openSync(lock, "wx", 384);
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST") {
        process.stderr.write(`Error: could not acquire lock ${lock}: ${_errorMessage(error)}
`);
        return 1;
      }
      try {
        const before = lstatSync7(lock);
        if (before.isFile()) {
          const record = JSON.parse(readFileSync11(lock, "utf8"));
          const after = lstatSync7(lock);
          if (before.dev === after.dev && before.ino === after.ino && _isRecord(record) && stalePid(record["pid"])) {
            if (removeStaleLock(lock)) continue;
          }
        }
      } catch {
      }
      if (Date.now() >= deadline) {
        process.stderr.write(`Error: timed out waiting for lock ${lock}.
`);
        return 1;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, POLL_MS);
      continue;
    }
    try {
      writeFileSync7(fd, JSON.stringify({ pid: process.pid }));
      closeSync(fd);
    } catch (error) {
      try {
        closeSync(fd);
      } catch {
      }
      try {
        unlinkSync3(lock);
      } catch {
      }
      process.stderr.write(`Error: could not record lock ${lock}: ${_errorMessage(error)}
`);
      return 1;
    }
    try {
      return action();
    } finally {
      unlinkSync3(lock);
    }
  }
}

// src/lib/node-version.ts
var _MIN_NODE_VERSION = [22, 18];
function _nodeVersionWarning(version) {
  const bare = version.replace(/^v/, "");
  const [major, minor] = bare.split(".").map((part) => Number.parseInt(part, 10));
  if (major === void 0 || !Number.isFinite(major)) return null;
  const [minMajor, minMinor] = _MIN_NODE_VERSION;
  if (major > minMajor || major === minMajor && (minor ?? 0) >= minMinor) return null;
  const floor = `${String(minMajor)}.${String(minMinor)}`;
  return `Warning: toolfab requires Node.js ${floor} or later; this is Node.js ${bare}. It may work, but it is not tested or supported. Upgrade Node.js (for example \`nvm install 22\`).
`;
}

// src/main.ts
var VERSION = true ? "0.3.0" : "0.0.0";
var HELP = `toolfab ${VERSION} \u2014 purpose-built-tool lifecycle for the toolfab plugin

Usage:
  toolfab run <name> [args...]                  Run an approved tool: the only way tools run
  toolfab approve <path> [--user] [--dry-run]   Promote a staged draft to live (see below)
  toolfab revoke <path> [--user] [--dry-run]    Retire a live tool \u2014 the symmetric inverse of approve
  toolfab verify [<path>] [--user]              Integrity check of live pins
  toolfab draft <name> [--user] [options]       Scaffold a staged draft + its registry entry
  toolfab check "<command>"                     Would the hook redirect this command? Which tool?
  toolfab lint <file>                           Proposal gate: lint a staged draft
  toolfab show <name> [--json]                  Details for one tool
  toolfab list [--json]                         Registry and file inventory, both scopes
  toolfab analyze                               Mine .claude/toolfab/history.jsonl (markdown)
  toolfab --help | --version

approve is the one trust boundary and its commit run is a HUMAN act: run it
in your own terminal after reading the --dry-run review surface. revoke's
commit run is the same human act, in reverse. Agents may run run, draft,
check, lint, verify, list, analyze and the --dry-run forms; none of those
grant anything.

User state (<user-state-dir>) uses $XDG_CONFIG_HOME/toolfab when
XDG_CONFIG_HOME is absolute. On Windows, %APPDATA%\\toolfab is the second
choice, and overrides must use an absolute drive path or a UNC share.
The fallback is ~/.config/toolfab.
Grants are tracked per registry location, so revoke a tool before changing its location.

Run \`toolfab <verb> --help\` for verb details.
`;
var APPROVE_HELP = `toolfab approve \u2014 the staged/live promotion handshake (write side)

You are the human in this handshake. An agent authored a draft under the
staging namespace; nothing about it is executable or granted until YOU
promote it here, in your own terminal. Agents are denied the commit run by
the toolfab PreToolUse hook \u2014 only --dry-run passes for them.

Usage:
  toolfab approve <path>                Promote: place the staged draft as live, pin + grant
  toolfab approve <path> --dry-run      Preview the promotion \u2014 read the review surface; no writes
  toolfab approve <name-or-path> --user [--dry-run]
                                          Same, for a user-scope (global) tool
  toolfab approve --name <approved-name> [--user] [--dry-run]
                                          Select an approved entry by its fixed name
  toolfab approve --setup               One-time: scaffold the attest-it admission gate
                                          (project scope only \u2014 see below)

Admission gate (project scope, docs/toolfab/attest-it-admission.md):
Promotion checks the gate, suite and signer pin. Admission is selected only
when the config has the recognized gate and suite and the signer-pin file exists.
If any is not detected, promotion skips admission, even after --setup. When
selected, promotion requires a valid attest-it seal and a usable signer pin;
run \`attest-it run --suite toolfab-admission\` in your terminal to seal it.
User scope does not have this gate.

What to do:
  1. Run with --dry-run and READ the review surface \u2014 for a revision it is a
     diff against current live; for a new tool it is the full script text.
     Apply rereads the staged file; its bytes are not bound to the preview.
     Pending settings recovery is reported but not performed in a dry run;
     the preview may not reflect the saved settings.
  2. If you approve of the script AND of granting the printed Bash(...) rule,
     re-run without --dry-run.

What the commit run does (deterministic, idempotent):
  - places the staged bytes at the live path (atomic write + rename)
  - sets the live file to mode 0555 (+ BSD immutable flag where available)
  - recomputes sha256 from the placed bytes and ensures the execution grant
  - publishes the pin, name and optional replacement prefixes in the registry
  - clears the entry's "staged" field and removes the staging file

<path> is a project-relative path naming a registry entry in
.claude/toolfab/registry.json. With --user, pass a bare tool name or
"use-only-toolfab-to-run/<name>", relative to the user state directory.
If a bare argument selects different entries by name and path, use --name
or prefix the path with ./ to select one.

Fail-closed: any validation failure before placement writes nothing. If
interrupted mid-apply, live is refused-closed (its pin won't match) until you
re-run; re-running converges. Every future edit to a promoted tool goes back
through staging \u2014 live never accepts a direct edit.
`;
var REVOKE_HELP = `toolfab revoke \u2014 retire a live tool (the symmetric inverse of approve)

You are the human in this handshake, same as approve. Agents are denied the
commit run by the toolfab PreToolUse hook \u2014 only --dry-run passes for them.

Usage:
  toolfab revoke <path>                 Retire: remove an unshared rule, mark retired, remove the live file
  toolfab revoke <path> --dry-run       Preview the revoke \u2014 no writes
  toolfab revoke <name-or-path> --user [--dry-run]
                                          Same, for a user-scope (global) tool
  toolfab revoke --name <name> [--user] [--dry-run]
                                          Select an entry by its registered name

What the commit run does (deterministic, idempotent, in this order \u2014 the
capability is always removed before the artifact):
  1. removes the tool's Bash(...) rule unless another approved entry uses it
  2. marks the registry entry status: "retired" (this is also the
     de-registration \u2014 steering only honors "approved" entries)
  3. clears the BSD immutable flag where available and removes the live file

The registry entry itself is KEPT, not deleted, so its history (name, pinned
hash, the rule it held) stays auditable.

<path> is a project-relative path naming a registry entry in
.claude/toolfab/registry.json. With --user, pass a bare tool name or
"use-only-toolfab-to-run/<name>", relative to the user state directory.
If a bare argument selects different entries by name and path, use --name
or prefix the path with ./ to select one.

Fail-closed and idempotent: revoking an already-retired or unknown tool is a
clean no-op, not an error; a kill mid-revoke never leaves a stale grant, and
re-running converges.
`;
var VERIFY_HELP = `toolfab verify \u2014 integrity check of LIVE pins

Usage:
  toolfab verify [--user] [<path>]
  toolfab verify --name <approved-name> [--user]

Prints one line per registry tool, prefixed with its status:
  OK       file present and sha256 matches the pinned approvedSha256
  DRIFTED  hash differs from the pinned value (the hook blocks invocation)
  MISSING  the file no longer exists (or its registry path is invalid)
  RENAMED  an approved entry's name changed; revoke and re-approve it
  draft    not yet approved
  retired  revoked via \`toolfab revoke\` \u2014 no live file
           grant remains while another approved entry uses it

Exit 0 when everything is OK/draft/retired; exit 1 for DRIFTED, MISSING or RENAMED.
Before checking, toolfab may recover settings saved by an interrupted approval.
An approved entry with covers but no replaces is reported as a warning.
`;
var LINT_HELP = `toolfab lint \u2014 the proposal gate for staged drafts

Usage:
  toolfab lint <file>

Assessment stopgap; future assessment belongs to toolprep.
Runs the same gate \`toolfab approve\` enforces: Node module-grammar syntax
or Bash syntax (bash -n) and shellcheck errors (when installed), plus draft
sanity (non-empty, text). Node syntax checking does not establish runtime
module format; CommonJS-only top-level return is rejected. Unsupported
interpreter shebangs are errors. Warnings (missing shebang, shellcheck warnings,
interactivity, secret-bearing flags) don't block; errors do. The forge rule
pack (docs/toolfab/lint-rule-concepts.md) awaits toolprep assessment and is
reported as such \u2014 never silently implied to have run.

Exit 0 on pass (warnings allowed), 1 on errors.
`;
var DRAFT_HELP = `toolfab draft \u2014 scaffold a staged draft and its registry entry

Usage:
  toolfab draft <name> [--user] [--purpose "<text>"] [--args "<text>"]
                [--example "<invocation>"] [--scope "<text>"] [--covers "<regex>"]... [--watch "<regex>"]...
                [--replaces "<prefix>"]...
                [--note "<text>"]

A new draft requires --example in the form \`npx toolfab run <name> [args]\`.
Examples must be single-line text without control characters.
Creates the registry if it is missing and adds or updates the draft entry.
Project drafts are staged in .claude/toolfab/staging/<name> and are promoted
to scripts/use-only-toolfab-to-run/<name>. With --user, staging/<name> and
use-only-toolfab-to-run/<name> are under the user state directory.
If no staged script exists it writes a
skeleton there; for an approved tool it copies the live script so you can
revise it. An existing staged script is never overwritten.

Re-running updates only the fields you pass. For an approved tool, draft
stages a script revision and replacement prefixes: its purpose, args, scope and covers are live
at once, so draft refuses to change them. --covers may be repeated and
replaces the whole covers list; each value must be a valid JavaScript
regular expression. Covers only redirect commands the watchlist watches:
test one with \`toolfab check "<command>"\`. If it says "Watched: no", pass
--watch "<regex>" to add a pattern to watchlist.add in the scope's
config.json (.claude/toolfab/config.json, or <user-state-dir>/config.json
with --user). See toolfab --help for the user state location.
--replaces records one or more command prefixes with the staged draft. They
are published on approval; the current hook continues to use covers.

draft writes nothing live and grants nothing: the tool stays inert until a
human runs \`toolfab approve\`.
`;
var CHECK_HELP = `toolfab check \u2014 explain the hook's redirect decision for one command

Usage:
  toolfab check "<command>"

Prints which effective watchlist pattern watches the command (shipped
defaults, then <user-state-dir>/config.json, then the project's
.claude/toolfab/config.json), which registered tools' covers match it (both
scopes, any status), and the result: redirected to an approved tool, will be
redirected once a draft is approved, or passed through to the normal
permission flow. Toolfab may recover settings saved by an interrupted approval
before checking. Quote the command so your shell passes it as one argument.
`;
var LIST_HELP = `toolfab list \u2014 deterministic registry inventory (relay-markdown)

Usage:
  toolfab list [--json]

Reads both registries (.claude/toolfab/registry.json and
<user-state-dir>/registry.json), verifies every live pin, and renders
per-scope tables plus pending staged drafts with drift state
(pending / live-drifted-too / staged-missing / new). It also reports
unregistered files when registration is known and paths not inspected.
A retired tool (revoked
via \`toolfab revoke\`) is reported distinctly from draft \u2014 it was live once
and no longer is. A registry that exists but won't parse is reported as a
PARSE ERROR for that scope \u2014 the hook fails open on malformed JSON, so the
redirect/tamper block is disarmed until fixed.

With --json, emit schema version 1 as a single JSON document. See the package
README for its fields. Exit 0 when clean; exit 1 if anything is
DRIFTED/MISSING/RENAMED or a registry fails to parse.
`;
var ANALYZE_HELP = `toolfab analyze \u2014 deterministic mining of the Bash history log

Usage:
  toolfab analyze

Reads .claude/toolfab/history.jsonl, clusters commands by normalized shape,
counts frequency/failures, and classifies each cluster against the effective
watchlist and approved tools' covers patterns. Output is relay-markdown of
FACTS only \u2014 the agent applies the authoring-checklist rubric on top.

The history log can contain inline secrets; every emitted example is
normalized and secret-redacted, and the raw log should never leave the
machine.
`;
var RUN_HELP = `toolfab run \u2014 run an approved tool by name

Usage:
  toolfab run [--project <dir>] <name> [args...]

Everything after <name> goes to the tool unchanged, flags included.

run finds <name> in the session's project registry, then in
<user-state-dir>/registry.json; a project entry shadows a user entry of the
same name. The project is the one the session started in (TOOLFAB_PROJECT_DIR,
which the toolfab SessionStart hook exports, or the host's CLAUDE_PROJECT_DIR
or CURSOR_PROJECT_DIR), never the
current directory, so changing directory never selects another project's
tools. When you run a tool yourself outside an agent session, pass
--project <dir> before the name; inside a session it is refused.

The tool must be approved. run reads its file once, checks the sha256 of
those bytes against the pin, and runs the interpreter the registry names
(bash as its shebang names it, or node) on a read-only private copy of the
same bytes, removed when the tool exits. The file itself is never executed,
and a relative load from the tool finds nothing rather than code in the
current folder. Each run is recorded in runs.jsonl next to the registry,
without its arguments.

Exit status: the tool's own; 126 when run refuses the tool; 127 when there is
no tool of that name.
`;
function parseDraftArgs(rest) {
  const valued = /* @__PURE__ */ new Set(["--purpose", "--args", "--example", "--scope", "--covers", "--watch", "--replaces", "--note"]);
  const values = {};
  const covers = [];
  const watch = [];
  const replaces = [];
  const names = [];
  let userScope = false;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] ?? "";
    if (arg === "--user") {
      userScope = true;
    } else if (valued.has(arg)) {
      const value = rest[i + 1];
      if (value === void 0) return `${arg} needs a value.`;
      if (arg === "--replaces" && value.startsWith("-")) return "--replaces needs a command prefix.";
      i++;
      if (arg === "--covers") covers.push(value);
      else if (arg === "--watch") watch.push(value);
      else if (arg === "--replaces") replaces.push(value);
      else values[arg] = value;
    } else if (arg.startsWith("--")) {
      return `unknown option "${arg}".`;
    } else {
      names.push(arg);
    }
  }
  if (names.length !== 1 || !names[0]) return "expected exactly one <name> argument.";
  return {
    name: names[0],
    userScope,
    purpose: values["--purpose"],
    args: values["--args"],
    example: values["--example"],
    scope: values["--scope"],
    note: values["--note"],
    covers: covers.length > 0 ? covers : void 0,
    watch: watch.length > 0 ? watch : void 0,
    replaces: replaces.length > 0 ? replaces : void 0
  };
}
function recoverSettings(path2) {
  const problem = _recoverSettingsBackups(path2);
  if (problem === null) return 0;
  process.stderr.write(`Error: ${problem}
`);
  return 1;
}
function mutateScope(userScope, action) {
  const resolution = _resolveScope(userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const settings = resolution.scope.settingsFile;
  return _withSettingsLock(settings, () => recoverSettings(settings) === 0 ? action() : 1);
}
async function main() {
  const argv = process.argv.slice(2);
  const versionWarning = _nodeVersionWarning(process.versions.node);
  if (versionWarning && argv[0] !== "run") process.stderr.write(versionWarning);
  if (argv[0] !== "run" && (argv.includes("--version") || argv[0] === "version")) {
    process.stdout.write(`${VERSION}
`);
    return 0;
  }
  const verb = argv[0];
  const rest = argv.slice(1);
  if (verb && !argv.includes("--help") && !argv.includes("-h")) {
    const project = verb === "run" && rest[0] === "--project" && rest[1] ? resolve5(rest[1]) : _projectRoot();
    const home = _resolveHome();
    const paths = /* @__PURE__ */ new Set([_settingsPathFor(project), ...home ? [_userSettingsPath(home)] : []]);
    const dryRun = (verb === "approve" || verb === "revoke") && rest.includes("--dry-run");
    const mutation = verb === "draft" || (verb === "approve" || verb === "revoke") && !dryRun && !rest.includes("--setup");
    if (!mutation) {
      for (const path2 of paths) {
        try {
          if (!_hasSettingsBackups(path2)) continue;
          if (dryRun) process.stderr.write(`Warning: settings recovery is pending for ${path2}; this preview may not reflect those settings.
`);
          else if (_withSettingsLock(path2, () => recoverSettings(path2)) !== 0) process.exit(1);
        } catch (error) {
          process.stderr.write(`Error: could not inspect settings recovery for ${path2}: ${_errorMessage(error)}
`);
          process.exit(1);
        }
      }
    }
  }
  if (verb === "run") {
    let projectDir;
    let i = 0;
    for (; i < rest.length; i++) {
      const arg = rest[i] ?? "";
      if (arg === "--help" || arg === "-h") {
        process.stdout.write(RUN_HELP);
        return 0;
      } else if (arg === "--project") {
        projectDir = rest[i + 1];
        if (projectDir === void 0) {
          process.stderr.write("Error: --project needs a directory.\n\n" + RUN_HELP);
          return 126;
        }
        i++;
      } else {
        break;
      }
    }
    const name = rest[i];
    if (name === void 0) {
      process.stderr.write("Error: expected a tool <name>.\n\n" + RUN_HELP);
      return 127;
    }
    try {
      return await _runTool({ name, args: rest.slice(i + 1), projectDir });
    } catch (err) {
      process.stderr.write(`Error: ${_errorMessage(err)}
`);
      return 126;
    }
  }
  const wantsHelp = argv.includes("--help") || argv.includes("-h");
  if (!verb || wantsHelp && !/^(approve|revoke|verify|lint|list|show|analyze|draft|check)$/.exec(verb)) {
    process.stdout.write(HELP);
    return verb ? 0 : 1;
  }
  switch (verb) {
    case "approve": {
      if (wantsHelp) {
        process.stdout.write(APPROVE_HELP);
        return 0;
      }
      if (rest.includes("--setup")) {
        if (rest.includes("--user")) {
          process.stderr.write(
            "Error: --setup is project-scope only (D-018); there is no --user form.\n\n" + APPROVE_HELP
          );
          return 1;
        }
        try {
          return await _runApproveSetup({ root: _projectRoot() });
        } catch (err) {
          process.stderr.write(`Error: ${_errorMessage(err)}
`);
          return 1;
        }
      }
      const userScope = rest.includes("--user");
      const dryRun = rest.includes("--dry-run");
      const nameOnly = rest.includes("--name");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--dry-run" && a !== "--name");
      if (pathArgs.length !== 1 || !pathArgs[0]) {
        process.stderr.write("Error: expected exactly one <path> argument.\n\n" + APPROVE_HELP);
        return 1;
      }
      const rawPath = pathArgs[0];
      return dryRun ? _runApprove({ rawPath, nameOnly, commit: false, userScope }) : mutateScope(userScope, () => _runApprove({ rawPath, nameOnly, commit: true, userScope }));
    }
    case "revoke": {
      if (wantsHelp) {
        process.stdout.write(REVOKE_HELP);
        return 0;
      }
      const userScope = rest.includes("--user");
      const dryRun = rest.includes("--dry-run");
      const nameOnly = rest.includes("--name");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--dry-run" && a !== "--name");
      if (pathArgs.length !== 1 || !pathArgs[0]) {
        process.stderr.write("Error: expected exactly one <path> argument.\n\n" + REVOKE_HELP);
        return 1;
      }
      const rawPath = pathArgs[0];
      return dryRun ? _runRevoke({ rawPath, nameOnly, commit: false, userScope }) : mutateScope(userScope, () => _runRevoke({ rawPath, nameOnly, commit: true, userScope }));
    }
    case "verify": {
      if (wantsHelp) {
        process.stdout.write(VERIFY_HELP);
        return 0;
      }
      const userScope = rest.includes("--user");
      const nameOnly = rest.includes("--name");
      const pathArgs = rest.filter((a) => a !== "--user" && a !== "--name");
      if (pathArgs.length > 1 || nameOnly && !pathArgs[0]) {
        process.stderr.write("Error: verify takes at most one <path> argument.\n\n" + VERIFY_HELP);
        return 1;
      }
      return _runVerify({ rawPath: pathArgs[0], nameOnly, userScope });
    }
    case "lint": {
      if (wantsHelp) {
        process.stdout.write(LINT_HELP);
        return 0;
      }
      if (rest.length !== 1 || !rest[0]) {
        process.stderr.write("Error: expected exactly one <file> argument.\n\n" + LINT_HELP);
        return 1;
      }
      return _runLint({ file: rest[0] });
    }
    case "draft": {
      if (wantsHelp) {
        process.stdout.write(DRAFT_HELP);
        return 0;
      }
      const parsed = parseDraftArgs(rest);
      if (typeof parsed === "string") {
        process.stderr.write(`Error: ${parsed}

` + DRAFT_HELP);
        return 1;
      }
      return mutateScope(parsed.userScope, () => _runDraft(parsed));
    }
    case "check": {
      if (wantsHelp) {
        process.stdout.write(CHECK_HELP);
        return 0;
      }
      if (rest.length !== 1 || !rest[0]) {
        process.stderr.write('Error: expected exactly one quoted "<command>" argument.\n\n' + CHECK_HELP);
        return 1;
      }
      return _runCheck(rest[0]);
    }
    case "show": {
      if (wantsHelp) {
        process.stdout.write("Usage: toolfab show <name> [--json]\n");
        return 0;
      }
      const names = rest.filter((arg) => arg !== "--json");
      if (names.length !== 1 || !names[0] || names[0].startsWith("-") || rest.length > 2) {
        process.stderr.write("Error: show requires one name and accepts --json.\n");
        return 1;
      }
      return _runShow(names[0], rest.includes("--json"));
    }
    case "list": {
      if (wantsHelp) {
        process.stdout.write(LIST_HELP);
        return 0;
      }
      if (rest.length > 1 || rest.length === 1 && rest[0] !== "--json") {
        process.stderr.write("Error: list accepts only --json.\n\n" + LIST_HELP);
        return 1;
      }
      return _runList(rest[0] === "--json");
    }
    case "analyze": {
      if (wantsHelp) {
        process.stdout.write(ANALYZE_HELP);
        return 0;
      }
      if (rest.length > 0) {
        process.stderr.write("Error: analyze takes no arguments.\n\n" + ANALYZE_HELP);
        return 1;
      }
      return _runAnalyze();
    }
    default: {
      process.stderr.write(`Error: unknown verb "${verb}".

` + HELP);
      return 1;
    }
  }
}
void main().then((code) => {
  process.exitCode = code;
});
