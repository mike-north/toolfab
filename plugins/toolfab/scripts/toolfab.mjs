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
function _legacyUserStateDir(home) {
  return join(home, ".claude", "toolfab");
}
function _isLegacyUserRegistryPath(path) {
  return typeof path === "string" && path.trim().replace(/^\.\//, "").startsWith("tools/");
}
function _isQuarantinedRegistryPath(path, kind, homeProject = false) {
  return (kind === "user" || homeProject) && _isLegacyUserRegistryPath(path);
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

// src/lib/registry.ts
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
function _findToolEntry(tools, path) {
  const byNormalForm = path.includes("/");
  const matches = [];
  tools.forEach((t, i) => {
    if (!t) return;
    if (t.path === path || byNormalForm && _normalizePath(t.path) === path) matches.push(i);
  });
  const [only] = matches;
  if (matches.length === 1 && only !== void 0) return { index: only, ambiguous: false };
  return { index: -1, ambiguous: matches.length > 1 };
}
function _ambiguousEntryMessage(path) {
  return `Error: more than one registry entry has a path that names "${path}". Edit the registry so exactly one entry names it. Nothing written.
`;
}

// src/lib/fsutil.ts
function _sha256OfBytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
function _sha256OfFile(absPath) {
  return _sha256OfBytes(readFileSync2(absPath));
}
function _atomicWrite(path, content) {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true });
  const tmpDir = mkdtempSync(join2(dir, ".toolfab-approve-"));
  const tmpFile = join2(tmpDir, "tmp");
  try {
    if (Buffer.isBuffer(content)) writeFileSync(tmpFile, content);
    else writeFileSync(tmpFile, content, "utf8");
    renameSync(tmpFile, path);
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
function _readSettingsStrict(path) {
  if (!existsSync(path)) return { ok: true, value: {} };
  let raw;
  try {
    raw = readFileSync2(path, "utf8");
  } catch (err) {
    return { ok: false, reason: `could not read ${path}: ${_errorMessage(err)}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      reason: `${path} exists but is not valid JSON; refusing to overwrite it \u2014 fix the JSON and re-run.`
    };
  }
  if (!_isPlainObject(parsed)) {
    return {
      ok: false,
      reason: `${path} exists but its top level is not a JSON object; refusing to overwrite it \u2014 fix the JSON and re-run.`
    };
  }
  if ("permissions" in parsed && !_isPlainObject(parsed["permissions"])) {
    return {
      ok: false,
      reason: `${path} has a "permissions" field that is not a JSON object; refusing to overwrite it \u2014 fix the JSON and re-run.`
    };
  }
  const permissions = parsed["permissions"];
  if (_isPlainObject(permissions) && "allow" in permissions && !Array.isArray(permissions["allow"])) {
    return {
      ok: false,
      reason: `${path} has a "permissions.allow" field that is not a JSON array; refusing to overwrite it \u2014 fix the JSON and re-run.`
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
function _needsInvocationPathQuoting(path) {
  return path.length === 0 || /[^A-Za-z0-9._/+-]/.test(path);
}
function _formatPathArgument(path) {
  return _needsInvocationPathQuoting(path) ? "'" + path.replaceAll("'", "'\\''") + "'" : path;
}
function _formatLifecyclePathArgument(path) {
  return _formatPathArgument(path.includes("/") ? path : `./${path}`);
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
    const path2 = _normalizePath(tool.path);
    return path2 === null ? null : `Bash(${path2}:*)`;
  }
  const path = _normalizeUserRegistryPath(tool.path);
  return path === null ? null : `Bash(${resolve2(dirname2(writer.registry), path)}:*)`;
}
function _hasOtherGrantOwner(scope, path, rule) {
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
    const selected = _sameFile(writer.registry, scope.regPath) ? _findToolEntry(current.tools, path).index : -1;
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
function _wasRetiredAs(tool, name) {
  return tool.status === "retired" && recordedApprovalName(tool) === name;
}

// src/lib/suggested-command.ts
function _suggestToolfabCommand(argumentsText) {
  return `npx toolfab ${argumentsText}`;
}
function _inBoundSession() {
  return Boolean(process.env["TOOLFAB_PROJECT_DIR"]);
}
function _runToolCommand(argumentsText) {
  return _inBoundSession() ? `toolfab run ${argumentsText}` : _suggestToolfabCommand(`run ${argumentsText}`);
}

// src/lib/lifecycle-target.ts
function conflictingTargets(scope, verb, name, path, orphan) {
  const user = scope.kind === "user" ? " --user" : "";
  const preview = verb === "verify" ? "" : " --dry-run";
  return {
    ok: false,
    error: `Error: "${name}" selects both a name and a different ${orphan ? "unregistered path" : "entry"} in ${scope.kind} scope. Nothing written.
By name: \`${_suggestToolfabCommand(`${verb} --name ${name}${user}${preview}`)}\`
By path: \`${_suggestToolfabCommand(`${verb} ${_formatPathArgument(`./${path}`)}${user}${preview}`)}\`
`
  };
}
function hasOrphanTarget(scope, path) {
  const live = scope.scriptAbs(path);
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
  const rule = scope.legacyRuleFor(path, live);
  return _isArray(allow) && allow.includes(rule) && !_hasOtherGrantOwner(scope, path, rule);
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
      const path = scope.normalizeRegistered(tool.path);
      return path !== null && existsSync2(scope.scriptAbs(path));
    });
  }
  const named = matches[0];
  const orphan = verb === "revoke" && !nameOnly && requested.index === -1 && matches.some((tool) => scope.normalizeRegistered(tool.path) !== requestedPath) && hasOrphanTarget(scope, requestedPath);
  const collides = requested.index !== -1 && matches.some((tool) => tools[requested.index] !== tool);
  const selectName = nameOnly || verb === "revoke";
  if (matches.length > 1 && (selectName || collides)) {
    return { ok: false, error: `Error: more than one ${scope.kind} registry entry is named "${name}". Use the recorded live path. Nothing written.
` };
  }
  if (collides || orphan) return conflictingTargets(scope, verb, name, requestedPath, orphan);
  if (selectName && named !== void 0) {
    const path = scope.normalizeRegistered(named.path);
    if (path === null) {
      return { ok: false, error: `Error: the ${scope.kind} registry entry "${name}" has an invalid live path. Nothing written.
` };
    }
    const found = _findToolEntry(tools, path);
    if (found.ambiguous) return { ok: false, error: _ambiguousEntryMessage(path) };
    if (tools[found.index] !== named) {
      return { ok: false, error: `Error: the ${scope.kind} registry entry "${name}" does not have a unique recorded path. Nothing written.
` };
    }
    return { ok: true, path, index: found.index };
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
function _revokeCommandFor(scope, registry, index, path) {
  const entry = _required(registry.tools[index]);
  const name = _registeredToolName(entry);
  let argument = _formatLifecyclePathArgument(path);
  if (typeof name === "string" && _TOOL_NAME.test(name)) {
    const requestedPath = scope.normalize(name);
    if (requestedPath !== null) {
      const selected = _resolveLifecycleTarget(scope, registry.tools, "revoke", name, requestedPath);
      if (selected.ok && selected.index === index && selected.path === path) argument = name;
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
  const { path, index: idx } = target;
  const entry = idx !== -1 ? _required(_required(registry).tools[idx]) : null;
  const identity = entry && _registeredToolName(entry);
  const noRegistryEntryNote = registry ? `No registry entry found for "${path}"` : `No registry found at ${regPath}`;
  const liveAbs = scope.scriptAbs(path);
  const liveExistsNow = existsSync4(liveAbs);
  const rule = typeof entry?.permissionRule === "string" && entry.permissionRule ? entry.permissionRule : scope.legacyRuleFor(path, liveAbs);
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
    const retained = ruleGranted2 === true && _hasOtherGrantOwner(scope, path, rule);
    const granted = retained ? "yes (would be kept for another approval)" : ruleGranted2 ? "yes (would be removed)" : "no (already absent)";
    const ruleLine = !settingsPreview.ok ? `Permission rule: cannot determine (settings.json is malformed; revoke would fail closed and write nothing)` : `Permission rule: ${rule}
Rule currently granted: ${granted}`;
    process.stdout.write(
      [
        entry ? `Tool: ${_metadataText(identity ?? "(unnamed)")}` : `${noRegistryEntryNote} \u2014 checking for an orphaned grant/live file.`,
        `Live path: ${scope.displayPath(path, liveAbs)}`,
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
  const ruleRetained = ruleGranted && _hasOtherGrantOwner(scope, path, rule);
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
      entry ? `Already retired: ${_metadataText(identity ?? path)} \u2014 nothing to do.
` : `${noRegistryEntryNote} \u2014 no stale grant or live file either. Nothing to do.
`
    );
    return 0;
  }
  process.stdout.write(
    [
      entry ? `Revoked ${_metadataText(identity ?? "(unnamed)")} (${scope.displayPath(path, liveAbs)}):` : `Tore down orphaned capability at ${scope.displayPath(path, liveAbs)} (no registry entry for this path):`,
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
  const path = _signerPinPath(root);
  if (!existsSync5(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync4(path, "utf8"));
    if (_isRecord(parsed) && typeof parsed["slug"] === "string" && typeof parsed["publicKey"] === "string" && typeof parsed["pinnedAt"] === "string") {
      return { slug: parsed["slug"], publicKey: parsed["publicKey"], pinnedAt: parsed["pinnedAt"] };
    }
    return null;
  } catch {
    return null;
  }
}
function _writeSignerPin(root, pin) {
  const path = _signerPinPath(root);
  mkdirSync2(dirname3(path), { recursive: true });
  writeFileSync2(path, JSON.stringify(pin, null, 2) + "\n", "utf8");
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
  for (const { path, undo } of rollback.reverse()) {
    try {
      undo();
    } catch (error) {
      process.stderr.write(`Error: could not restore ${path}: ${_errorMessage(error)}.
`);
    }
  }
}
function restoreLive(path, placed, previous) {
  if (!readFileSync5(path).equals(placed)) return;
  if (_chflagsAvailable()) {
    const cleared = _tryChflags("nouchg", path);
    if (!cleared.ok) throw new Error(cleared.reason);
  }
  if (previous === null) {
    unlinkSync2(path);
    return;
  }
  _atomicWrite(path, previous.bytes);
  chmodSync(path, previous.mode);
  if (previous.mode === 365) _tryChflags("uchg", path);
}
function snapshotSettings(path) {
  const entry = lstatSync2(path, { throwIfNoEntry: false });
  if (entry === void 0) return null;
  if (entry.isSymbolicLink()) return { kind: "link", target: readlinkSync(path) };
  if (!entry.isFile()) throw new Error("settings entry is not a regular file or symlink");
  return { kind: "file", bytes: readFileSync5(path), mode: entry.mode & 4095 };
}
function restoreSettings(path, snapshot) {
  if (snapshot === null) {
    unlinkSync2(path);
    return;
  }
  if (snapshot.kind === "file") {
    _atomicWrite(path, snapshot.bytes);
    chmodSync(path, snapshot.mode);
    return;
  }
  const dir = mkdtempSync2(join4(dirname4(path), ".toolfab-restore-"));
  try {
    const link = join4(dir, "settings");
    symlinkSync(snapshot.target, link);
    renameSync2(link, path);
  } finally {
    rmSync2(dir, { recursive: true, force: true });
  }
}
function restoreGrant(path, snapshot, written, added, removed) {
  const currentEntry = lstatSync2(path, { throwIfNoEntry: false });
  if (currentEntry === void 0) return;
  if (currentEntry.isFile() && readFileSync5(path, "utf8") === written) {
    restoreSettings(path, snapshot);
    return;
  }
  if (added === null && removed === null) return;
  const current = _readSettingsStrict(path);
  if (!current.ok) throw new Error(current.reason);
  const permissions = _isRecord(current.value["permissions"]) ? current.value["permissions"] : {};
  const allow = _isArray(permissions["allow"]) ? permissions["allow"] : [];
  const restored = added === null ? [...allow] : allow.filter((grant) => grant !== added);
  if (removed !== null && !restored.includes(removed)) restored.push(removed);
  if (!isDeepStrictEqual(restored, allow)) {
    _atomicWrite(path, _toJsonFile({ ...current.value, permissions: { ...permissions, allow: restored } }));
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
  const { path, index: idx } = target;
  if (idx === -1) {
    process.stderr.write(
      `Error: no registry entry found with path "${path}". This tool only pins the hash and grants the permission \u2014 it does not invent name/purpose/args/scope/replaces. Author a draft entry first (see skills/toolfab/references/registry-schema.md). Nothing written.
`
    );
    return 1;
  }
  const entry = _required(registry.tools[idx]);
  const toolName = _registeredToolName(entry);
  const proposedName = entry.name;
  if (entry.status === "approved" && typeof toolName === "string" && proposedName !== toolName) {
    const revoke = _revokeCommandFor(scope, registry, idx, path);
    process.stderr.write(
      `Error: "${_metadataText(proposedName)}" was approved as "${toolName}". Run \`${revoke}\` and re-draft. Nothing written.
`
    );
    return 1;
  }
  const staged = _readStagedDraft(entry.staged);
  if (!staged) {
    process.stderr.write(
      `Error: registry entry "${path}" has no "staged" draft to promote. Author the draft under the staging namespace and add a "staged" field to the entry first \u2014 see skills/toolfab/references/registry-schema.md. Nothing written.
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
  const liveAbs = scope.scriptAbs(path);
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
      `Error: registry entry "${path}" needs a "name" of letters, digits, ".", "_" or "-" (not starting with "." or "-"): it is the name \`toolfab run\` runs the tool by. Nothing written.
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
        `Live path: ${scope.displayPath(path, liveAbs)}`,
        `Staged draft: ${staged.path}${staged.note ? ` \u2014 ${_metadataText(staged.note)}` : ""}`,
        `Computed sha256 (staged): ${stagedSha}`,
        `Interpreter: ${interpreter}`,
        `Permission rule: ${rule}`,
        ...replacements ? ["Replacement prefixes:", ...replacements.map(({ text }) => `  ${text}`)] : [],
        ...previousRule !== null && allowList?.includes(previousRule) && !_hasOtherGrantOwner(scope, path, previousRule) ? [`Previous rule to remove: ${_metadataText(previousRule)}`] : [],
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
    const removed = previousGrant !== null && !_hasOtherGrantOwner(scope, path, previousGrant) ? previousGrant : null;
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
    const selected = _findToolEntry(publication.tools, path);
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
      path,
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
      `Promoted ${staged.path} -> ${scope.displayPath(path, liveAbs)}`,
      `Pinned: status=approved, approvedSha256=${placedSha}, interpreter=${placedInterpreter}`,
      `permissionRule set to: ${rule}`,
      ...grantNotes,
      `Live file mode: 0555${uchgResult.ok ? " + uchg" : ` (uchg unavailable: ${uchgResult.reason})`}.`,
      ...stagingRemoved ? ["Staging draft removed."] : []
    ].join("\n") + "\n"
  );
  return 0;
}
function readRegistrylike(path) {
  try {
    return JSON.parse(readFileSync5(path, "utf8"));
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
  const path = scope.normalizeRegistered(rawToolPath);
  if (!path) {
    return { status: "MISSING", name: _metadataText(tool.name ?? "(unnamed)"), path: _metadataText(rawToolPath) };
  }
  if (typeof tool.name === "string" && tool.name !== name) return { status: "RENAMED", name, path };
  const abs = scope.scriptAbs(path);
  if (!existsSync8(abs)) {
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
import { join as join6, relative, resolve as resolve4, sep } from "node:path";

// src/lib/read-regular.ts
import { closeSync, constants, fstatSync, openSync, readFileSync as readFileSync7 } from "node:fs";
function _readRegularFile(path) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!fstatSync(fd).isFile()) throw Object.assign(new Error("unsupported file type"), { code: "EFTYPE" });
    return readFileSync7(fd);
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

// src/commands/run.ts
import {
  appendFileSync,
  existsSync as existsSync9,
  lstatSync as lstatSync3,
  mkdirSync as mkdirSync4,
  mkdtempSync as mkdtempSync3,
  readdirSync,
  readFileSync as readFileSync8,
  renameSync as renameSync3,
  rmSync as rmSync3,
  statSync as statSync4,
  writeFileSync as writeFileSync5
} from "node:fs";
import { spawn } from "node:child_process";
import { isAbsolute, join as join5, resolve as resolve3 } from "node:path";
import { constants as constants2 } from "node:os";
var EXIT_REFUSED = 126;
var EXIT_NOT_FOUND = 127;
var PROJECT_VARIABLES = ["TOOLFAB_PROJECT_DIR", "CLAUDE_PROJECT_DIR", "CURSOR_PROJECT_DIR"];
function _sessionProjectDir() {
  for (const key of PROJECT_VARIABLES) {
    const dir = process.env[key];
    if (dir && isAbsolute(dir)) return resolve3(dir);
  }
  return null;
}
function _hostNamesProject() {
  return PROJECT_VARIABLES.some((key) => Boolean(process.env[key]));
}
function readRegistrySnapshot(path) {
  if (!existsSync9(path)) return { status: "absent" };
  const registry = _readRegistry(path);
  return registry ? { status: "present", registry } : { status: "invalid" };
}
function indexRegistry(path, kind, homeProject, readSnapshot) {
  const snapshot = readSnapshot(path);
  if (snapshot.status !== "present") return { status: snapshot.status };
  const registry = snapshot.registry;
  const entries = /* @__PURE__ */ new Map();
  for (const tool of registry.tools) {
    if (tool === null || _isQuarantinedRegistryPath(tool.path, kind, homeProject)) continue;
    const name = _registeredToolName(tool);
    if (typeof name !== "string") continue;
    const matches = entries.get(name) ?? [];
    matches.push(tool);
    entries.set(name, matches);
  }
  return { status: "present", entries };
}
function _createRunLookup(projectDir, home, userStateDir, readSnapshot = readRegistrySnapshot) {
  const userRegPath = join5(userStateDir, "registry.json");
  const regPath = projectDir ? _registryPathFor(projectDir) : null;
  let projectIndex;
  let userIndex;
  const project = () => {
    if (projectIndex) return projectIndex;
    if (!projectDir || !regPath || _sameFile(regPath, userRegPath)) return projectIndex = { status: "absent" };
    return projectIndex = indexRegistry(regPath, "project", _sameFile(projectDir, home), readSnapshot);
  };
  const user = () => userIndex ??= indexRegistry(userRegPath, "user", false, readSnapshot);
  const select = (name) => {
    const projectRegistry = project();
    if (projectRegistry.status === "invalid") {
      return { ok: false, notFound: false, error: `Error: the project registry ${regPath ?? ""} is not valid JSON with a "tools" array, so no tool runs until it is fixed.
` };
    }
    if (projectRegistry.status === "present" && projectDir && regPath) {
      const matches = projectRegistry.entries.get(name) ?? [];
      if (matches.length > 1) return { ok: false, notFound: false, error: `Error: more than one project registry entry is named "${name}". Edit ${regPath} so exactly one is.
` };
      const [entry] = matches;
      if (entry) {
        const path = _normalizePath(entry.path);
        if (!path) return { ok: false, notFound: false, error: `Error: the project entry "${name}" has an invalid path, so it cannot run.
` };
        return { ok: true, tool: { entry, scope: "project", abs: join5(projectDir, path), stateDir: join5(projectDir, ".claude", "toolfab") } };
      }
    }
    const userRegistry = user();
    if (userRegistry.status === "invalid") return { ok: false, notFound: false, error: `Error: the user registry ${userRegPath} is not valid JSON with a "tools" array.
` };
    if (userRegistry.status === "present") {
      const matches = userRegistry.entries.get(name) ?? [];
      if (matches.length > 1) return { ok: false, notFound: false, error: `Error: more than one user registry entry is named "${name}". Edit ${userRegPath} so exactly one is.
` };
      const [entry] = matches;
      if (entry) {
        const path = _normalizeUserRegistryPath(entry.path);
        if (!path) return { ok: false, notFound: false, error: `Error: the user entry "${name}" has an invalid path, so it cannot run.
` };
        return { ok: true, tool: { entry, scope: "user", abs: join5(userStateDir, path), stateDir: userStateDir } };
      }
    }
    const where = projectDir ? `the project registry (${_registryPathFor(projectDir)}) or the user registry` : `the user registry. No project is known here (TOOLFAB_PROJECT_DIR, CLAUDE_PROJECT_DIR and CURSOR_PROJECT_DIR are unset), so project tools were not looked up. In an agent session, the toolfab plugin's SessionStart hook sets it; restart the session if the plugin was installed after it began. When you run a tool yourself in a terminal, pass --project <dir> before the name`;
    return { ok: false, notFound: true, error: `Error: no tool named "${name}" in ${where}.
` };
  };
  return { projectStatus: () => project().status, select };
}
function _selectRunTool(name, projectDir, home, userStateDir, lookup) {
  return (lookup ?? _createRunLookup(projectDir, home, userStateDir)).select(name);
}
var LOG_MAX_LINES = 2e3;
var LOG_KEEP_LINES = 1500;
function logRun(stateDir, line) {
  try {
    mkdirSync4(stateDir, { recursive: true });
    const gitignore = join5(stateDir, ".gitignore");
    const log = join5(stateDir, "runs.jsonl");
    if ([gitignore, log].some((path) => existsSync9(path) && lstatSync3(path).isSymbolicLink())) return;
    const ignored = existsSync9(gitignore) ? readFileSync8(gitignore, "utf8") : "";
    if (!ignored.split("\n").includes("runs.jsonl")) {
      writeFileSync5(gitignore, `${ignored}${ignored && !ignored.endsWith("\n") ? "\n" : ""}runs.jsonl
`);
    }
    appendFileSync(log, `${JSON.stringify(line)}
`);
    const lines = readFileSync8(log, "utf8").split("\n").filter(Boolean);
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
    bytes = readFileSync8(tool.abs);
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
function _runRefusal(tool, name) {
  const result = check(tool, name);
  return result.ok ? null : result.error.trim();
}
var STALE_COPY_MS = 7 * 24 * 60 * 60 * 1e3;
function privateCopy(bytes, name, userStateDir) {
  let dir;
  try {
    const root = join5(userStateDir, "run");
    mkdirSync4(root, { recursive: true, mode: 448 });
    const pkg = join5(root, "package.json");
    if (!existsSync9(pkg) || lstatSync3(pkg).isSymbolicLink() || readFileSync8(pkg, "utf8") !== "{}\n") {
      const tmp = mkdtempSync3(join5(root, "p-"));
      writeFileSync5(join5(tmp, "package.json"), "{}\n");
      renameSync3(join5(tmp, "package.json"), pkg);
      rmSync3(tmp, { recursive: true, force: true });
    }
    sweepStaleCopies(root);
    dir = mkdtempSync3(join5(root, "r-"));
    const file = join5(dir, name.replace(/\..*$/, ""));
    writeFileSync5(file, bytes, { mode: 256, flag: "wx" });
    if (!readFileSync8(file).equals(bytes)) {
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
    const path = join5(root, entry);
    try {
      if (now - statSync4(path).mtimeMs > STALE_COPY_MS) rmSync3(path, { recursive: true, force: true });
    } catch {
    }
  }
}
var FORWARDED = ["SIGTERM", "SIGHUP", "SIGQUIT"];
function runInterpreter(program, file, args) {
  return new Promise((done) => {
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
      done(result);
    };
    child.once("error", finish);
    child.once("close", (status, signal) => {
      const signo = signal ? constants2.signals[signal] : void 0;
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
  const selection = _selectRunTool(name, project, home, userStateDir);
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

// src/lib/command-markdown.ts
function _fencedCommand(command) {
  const longest = Math.max(2, ...Array.from(command.matchAll(/`+/g), (match) => match[0].length));
  const fence = "`".repeat(longest + 1);
  return `${fence}sh
${command}
${fence}`;
}

// src/lib/example.ts
function _validExample(name, value) {
  if (typeof value !== "string" || value.includes("!") || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value)) return false;
  const prefix = _suggestToolfabCommand(`run ${name}`);
  if (!value.startsWith(prefix)) return false;
  return /^(?: +(?:[\p{L}\p{N}_./,:=@%+\-]+|'[^']*'|"[^"$`\\]*"))*$/u.test(value.slice(prefix.length));
}

// src/commands/list.ts
var MAX_INVENTORY_ENTRIES = 1e4;
function _inventoryPathKey(path, platform = process.platform) {
  if (platform !== "win32") return path.toString("hex");
  const normalized = Buffer.from(path);
  for (let i = 0; i < normalized.length; i++) if (normalized[i] === 47) normalized[i] = 92;
  return normalized.toString("hex");
}
function _inventoryDisplayChild(parent, name, joinPath = join6) {
  return joinPath(parent, name);
}
function inspectDirectories(kind, root, stateDir, scope, registry, budget) {
  const claimed = /* @__PURE__ */ new Set();
  if (scope) for (const entry of registry?.tools ?? []) {
    if (!entry) continue;
    const live = scope.normalizeRegistered(entry.path);
    if (live) claimed.add(_inventoryPathKey(Buffer.from(resolve4(scope.scriptAbs(live)))));
    const stagedPath = scope.normalizeStaged(_readStagedDraft(entry.staged)?.path);
    if (stagedPath) claimed.add(_inventoryPathKey(Buffer.from(resolve4(scope.stagedAbs(stagedPath)))));
  }
  const directories = kind === "project" ? [join6(root, "scripts", _USER_LIVE_DIR), join6(root, "scripts", "agent-tools"), join6(stateDir, "staging")] : [join6(stateDir, _USER_LIVE_DIR), join6(stateDir, "staging")];
  const inventory = { files: [], uninspected: [] };
  const display = (path) => kind === "project" ? relative(root, path) : path;
  const encodedFiles = /* @__PURE__ */ new Map();
  const rootPath = resolve4(root);
  const rootPrefix = Buffer.from(rootPath.endsWith(sep) ? rootPath : rootPath + sep);
  const bytesForDisplay = (path) => kind === "project" && path.subarray(0, rootPrefix.length).equals(rootPrefix) ? path.subarray(rootPrefix.length) : path;
  const identity = (path, invalid) => invalid ? { pathBytesBase64: bytesForDisplay(path).toString("base64") } : {};
  const failure = (shown, error, path, invalid) => {
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory.uninspected.push({ path: display(shown), reason, ...identity(path, invalid) });
  };
  const queue = directories.map((path) => ({ path: Buffer.from(resolve4(path)), shown: resolve4(path), top: true, invalid: false }));
  for (const { path, shown, top, invalid } of queue) {
    let info;
    try {
      info = statSync5(path);
    } catch (error) {
      if (top && error instanceof Error && "code" in error && error.code === "ENOENT") {
        try {
          lstatSync4(path);
        } catch (linkError) {
          if (linkError instanceof Error && "code" in linkError && linkError.code === "ENOENT") continue;
        }
      }
      failure(shown, error, path, invalid);
      continue;
    }
    if (!info.isDirectory()) {
      if (top) {
        inventory.uninspected.push({ path: display(shown), reason: "not a directory" });
      } else if (info.isFile() && !claimed.has(_inventoryPathKey(path))) {
        if (invalid) encodedFiles.set(inventory.files.length, bytesForDisplay(path).toString("base64"));
        inventory.files.push(display(shown));
      } else if (!info.isFile()) {
        inventory.uninspected.push({ path: display(shown), reason: "unsupported file type", ...identity(path, invalid) });
      }
      continue;
    }
    if (budget.examined >= MAX_INVENTORY_ENTRIES) {
      inventory.uninspected.push({ path: display(shown), reason: "not fully inspected: entry limit reached", ...identity(path, invalid) });
      continue;
    }
    const id = `${String(info.dev)}:${String(info.ino)}`;
    const previous = budget.directories.get(id);
    if (previous !== void 0) {
      inventory.uninspected.push({ path: display(shown), reason: `already inspected at ${displayPath(previous)}`, ...identity(path, invalid) });
      continue;
    }
    let dir;
    try {
      dir = opendirSync(path, { encoding: "buffer" });
    } catch (error) {
      failure(shown, error, path, invalid);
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
        const text = name.toString("utf8");
        queue.push({
          path: Buffer.concat([path, Buffer.from(sep), name]),
          shown: _inventoryDisplayChild(shown, text),
          top: false,
          invalid: invalid || !Buffer.from(text).equals(name)
        });
      }
      if (budget.examined >= MAX_INVENTORY_ENTRIES) {
        inventory.uninspected.push({ path: display(shown), reason: "not fully inspected: entry limit reached", ...identity(path, invalid) });
      }
    } catch (error) {
      failure(shown, error, path, invalid);
    } finally {
      dir.closeSync();
    }
  }
  const sorted = inventory.files.map((path, index) => ({ path, bytes: encodedFiles.get(index) })).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  inventory.files = sorted.map((item) => item.path);
  const fileEncodings = sorted.flatMap((item, index) => item.bytes === void 0 ? [] : [{ index, pathBytesBase64: item.bytes }]);
  if (fileEncodings.length) inventory.fileEncodings = fileEncodings;
  inventory.uninspected.sort((a, b) => a.path.localeCompare(b.path));
  return inventory;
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
function sameRegistryEntry(left, right) {
  return _registeredToolName(left) === _registeredToolName(right) && left.path === right.path;
}
function buildScopeReport(label, scope, budget, followRegistryLink, snapshots) {
  const regPath = scope.regPath;
  const snapshotKey = resolve4(regPath);
  snapshots.set(snapshotKey, { status: "absent" });
  try {
    lstatSync4(regPath);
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
    if (!statSync5(regPath).isFile()) {
      snapshots.set(snapshotKey, { status: "invalid" });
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
    snapshots.set(snapshotKey, { status: "invalid" });
    const inventory2 = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
    inventory2.uninspected.push({ path: regPath, reason: _inspectionReason(error) });
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inventory2, tools: [], drafts: [] };
  }
  if (!registry) {
    snapshots.set(snapshotKey, { status: "invalid" });
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }
  snapshots.set(snapshotKey, { status: "present", registry });
  const entries = followRegistryLink ? registry.tools.filter((tool) => !_isQuarantinedRegistryPath(tool?.path, scope.kind, scope.homeProject)) : scope.homeProject ? registry.tools.filter((tool) => !_isLegacyUserRegistryPath(tool?.path)) : registry.tools;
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
    if (!stagedAbs || !existsSync10(stagedAbs)) {
      state = "staged-missing";
    } else if (entry.status !== "approved") {
      state = "new";
    } else {
      const line = verifyForList(entry, scope);
      state = line.status === "OK" ? "pending" : "live-drifted-too";
    }
    const identity = _registeredToolName(entry);
    return { entry, identity, staged, name: _metadataText(identity ?? ""), note: optionalText(staged.note), since: optionalText(staged.since), state };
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
      if (!statSync5(absolute).isFile() && !inventory.uninspected.some((item) => item.path === path)) {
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
function mdEscape(value) {
  return _metadataText(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`).replace(/`/g, "'").replace(/\|/g, "\\|").replace(/\n/g, " ");
}
function pathUnprintable(path) {
  return /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(path.replaceAll("\n", ""));
}
function runCommand(name, explicitProject) {
  return explicitProject === null ? _runToolCommand(name) : _suggestToolfabCommand(`run --project ${_formatPathArgument(explicitProject)} ${name}`);
}
function runLine(identity, explicitProject) {
  if (typeof identity !== "string" || !/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(identity)) return null;
  if (explicitProject !== null && pathUnprintable(explicitProject)) return null;
  return runCommand(identity, explicitProject);
}
function renderScope(report) {
  const lines = [];
  const addHint = () => {
    lines.push("Create one:", "", _fencedCommand(_suggestToolfabCommand("draft my-tool --example 'npx toolfab run my-tool --help'")));
  };
  lines.push(`## ${report.label} tools`);
  lines.push("");
  if (report.parseError) {
    const unreadable = report.inventory.uninspected.find((item) => item.path === report.regPath);
    if (unreadable) {
      lines.push(`**UNINSPECTED:** registry at \`${displayPath(report.regPath)}\` could not be read (${unreadable.reason}).`, "");
      return lines;
    }
    lines.push(
      `**PARSE ERROR:** \`${displayPath(report.regPath)}\` exists but does not parse as a registry (malformed JSON or missing \`tools\` array). The hook fails open on a malformed registry, so the redirect and tamper block for this scope are silently disarmed until the JSON is fixed.`
    );
    lines.push("");
    return lines;
  }
  if (report.absent) {
    lines.push(`No registry at \`${displayPath(report.regPath)}\` \u2014 no ${report.label.toLowerCase()} tools registered.`);
    if (report.label === "Project") addHint();
    lines.push("");
    return lines;
  }
  if (report.malformed) {
    lines.push(`**Warning:** registry at \`${displayPath(report.regPath)}\` has malformed required tool fields.`, "");
  }
  if (report.tools.length === 0) {
    lines.push(`Registry present at \`${displayPath(report.regPath)}\` but it lists no tools.`);
    if (report.label === "Project") addHint();
    lines.push("");
    return lines;
  }
  lines.push(`| name | path | status | integrity | purpose | args | run |`);
  lines.push(`|---|---|---|---|---|---|---|`);
  const commandsBelow = [];
  for (const t of report.tools) {
    const shadowNote = (t.shadowed ? " (shadowed by project tool)" : "") + (t.duplicate ? " (duplicate name)" : "") + (t.malformed ? " (malformed)" : "") + (t.identityUncertain ? " (identity uncertain)" : "") + (t.malformedMatch ? " (malformed matching entry)" : "");
    const command = t.run ?? "";
    if (command) commandsBelow.push({ name: t.name, command });
    const runCell = command ? "see below" : "``";
    lines.push(
      `| ${mdEscape(t.name)}${shadowNote} | \`${displayPath(t.path)}\` | ${mdEscape(t.status)} | ${t.integrity} | ${mdEscape(t.purpose)} | \`${mdEscape(t.usage)}\` | ${runCell} |`
    );
  }
  lines.push("");
  for (const { name, command } of commandsBelow) {
    lines.push(`Run ${mdEscape(name)}:`, "", _fencedCommand(command), "");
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
  const counts = { OK: 0, DRIFTED: 0, MISSING: 0, UNINSPECTED: 0, RENAMED: 0, draft: 0, retired: 0 };
  for (const t of report.tools) counts[t.verify] += 1;
  return counts;
}
function summaryLine(label, report) {
  const c = countByStatus(report);
  return `- **${label}**: ${String(report.tools.length)} tool(s) \u2014 ${String(c.OK)} OK, ${String(c.DRIFTED)} drifted, ${String(c.MISSING)} missing, ` + (c.RENAMED ? `${String(c.RENAMED)} renamed, ` : "") + (c.UNINSPECTED ? `${String(c.UNINSPECTED)} uninspected, ` : "") + `${String(c.draft)} draft, ${String(c.retired)} retired; ${String(report.drafts.length)} pending draft(s).`;
}
function _collectList(root = _sessionProjectDir() ?? process.cwd(), resolveForRun = true) {
  const home = _resolveHome();
  const userStateDir = home ? _userStateDir(home, process.env, process.platform) : null;
  const sessionProject = _sessionProjectDir();
  const snapshots = /* @__PURE__ */ new Map();
  const userRegistry = home ? _userRegistryPath(home) : null;
  const projectAvailable = !resolveForRun || _sessionProjectDir() !== null || !_hostNamesProject();
  const conflated = projectAvailable && userRegistry !== null && _sameFile(_registryPathFor(root), userRegistry);
  const budget = { examined: 0, directories: /* @__PURE__ */ new Map() };
  const reports = [];
  if (!conflated && projectAvailable) {
    const projectScope2 = _resolveScope(false, root);
    if (projectScope2.ok) reports.push(buildScopeReport("Project", projectScope2.scope, budget, resolveForRun, snapshots));
  }
  const userScope = _resolveScope(true);
  if (userScope.ok) reports.push(buildScopeReport("User", userScope.scope, budget, resolveForRun, snapshots));
  const readSnapshot = (path) => {
    const key = resolve4(path);
    const observed = snapshots.get(key);
    if (observed) return observed;
    let snapshot;
    try {
      statSync5(path);
    } catch {
      snapshot = { status: "absent" };
      snapshots.set(key, snapshot);
      return snapshot;
    }
    try {
      const parsed = JSON.parse(_readRegularFile(path).toString("utf8"));
      const registry = parseRegistry(parsed);
      snapshot = registry ? { status: "present", registry } : { status: "invalid" };
    } catch {
      snapshot = { status: "invalid" };
    }
    snapshots.set(key, snapshot);
    return snapshot;
  };
  const sessionLookup = resolveForRun && home && userStateDir ? _createRunLookup(sessionProject, home, userStateDir, readSnapshot) : null;
  const projectLookup = resolveForRun && home && userStateDir ? sessionProject === root && sessionLookup ? sessionLookup : _createRunLookup(root, home, userStateDir, readSnapshot) : null;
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
  const projectScope = _resolveScope(false, root);
  if (resolveForRun && home && userStateDir) for (const report of reports) for (const tool of report.tools) {
    if (typeof tool.identity !== "string" || !_TOOL_NAME.test(tool.identity)) continue;
    if (!sessionLookup) {
      tool.run = null;
      continue;
    }
    let explicitProject = null;
    let selected = _selectRunTool(tool.identity, sessionProject, home, userStateDir, sessionLookup);
    if (!selected.ok && selected.notFound && !_hostNamesProject()) {
      if (!projectLookup) {
        tool.run = null;
        continue;
      }
      explicitProject = root;
      selected = _selectRunTool(tool.identity, root, home, userStateDir, projectLookup);
    }
    if (!selected.ok) {
      tool.run = null;
      continue;
    }
    if (report.label === "User") tool.shadowed = selected.tool.scope === "project";
    if (selected.tool.scope !== report.label.toLowerCase() || !sameRegistryEntry(selected.tool.entry, tool.entry)) {
      tool.run = null;
      continue;
    }
    const scope = selected.tool.scope === "user" ? userScope : projectScope;
    tool.run = typeof tool.entry.name === "string" && typeof tool.entry.path === "string" && tool.entry.status === "approved" && scope.ok && scope.scope.normalizeRegistered(tool.entry.path) !== null ? runLine(tool.identity, explicitProject) : null;
  }
  const extraInventory = conflated ? inspectDirectories("project", root, join6(root, ".claude", "toolfab"), null, null, budget) : null;
  return { reports, conflated, extraInventory };
}
function _runShow(name, json) {
  if (!_TOOL_NAME.test(name)) {
    process.stderr.write(`Error: "${name}" is not a tool name.
`);
    return 127;
  }
  const home = _resolveHome();
  if (!home) {
    process.stderr.write("Error: could not resolve the home directory.\n");
    return 1;
  }
  let project = _sessionProjectDir();
  const userStateDir = _userStateDir(home, process.env, process.platform);
  let selection = _selectRunTool(name, project, home, userStateDir);
  let explicitProject = null;
  if (!selection.ok && selection.notFound && !_hostNamesProject()) {
    explicitProject = process.cwd();
    project = explicitProject;
    selection = _selectRunTool(name, project, home, userStateDir);
  }
  if (!selection.ok) {
    process.stderr.write(`${selection.error}
See:

${_fencedCommand(_suggestToolfabCommand("list"))}
`);
    return selection.notFound ? 127 : 1;
  }
  const selected = selection.tool;
  const scope = _resolveScope(selected.scope === "user", project ?? void 0);
  if (!scope.ok) {
    process.stderr.write(scope.error);
    return 1;
  }
  const entry = selected.entry;
  const refusal = _runRefusal(selected, name);
  const valid = _validExample(name, entry.example);
  const projectUnprintable = explicitProject !== null && pathUnprintable(explicitProject);
  const stored = _suggestToolfabCommand(`run ${name}`);
  const prefix = runCommand(name, explicitProject);
  const example = !refusal && !projectUnprintable && valid && typeof entry.example === "string" ? prefix + entry.example.slice(stored.length) : void 0;
  const noExample = entry.example === void 0 || entry.example === null || entry.example === "";
  const exampleIssue = [
    projectUnprintable ? "Project path cannot be shown as a command." : "",
    noExample ? "No example is recorded; arguments may be required." : valid ? "" : "Invalid example; no usable example is recorded; arguments may be required."
  ].filter(Boolean).join(" ");
  const reports = _collectList().reports;
  const inventory = reports.flatMap((report) => report.tools.filter((t) => t.identity === name && !t.shadowed).map((t) => ({ report, t })));
  const listed = inventory.length === 1 ? inventory[0] : void 0;
  const selectionDiffers = listed !== void 0 && (listed.report.label.toLowerCase() !== selected.scope || !sameRegistryEntry(listed.t.entry, entry));
  const selectedReport = reports.find((report) => report.label.toLowerCase() === selected.scope);
  const selectedEntry = selectedReport?.tools.find((item) => item.identity === name && sameRegistryEntry(item.entry, entry));
  const draft = selectedReport?.drafts.find((item) => item.entry === selectedEntry?.entry);
  const tool = {
    name,
    scope: selected.scope,
    path: _metadataText(entry.path ?? ""),
    status: _metadataText(entry.status ?? ""),
    integrity: _verifyTool(entry, scope.scope).status,
    purpose: optionalText(entry.purpose),
    usage: optionalText(entry.args),
    ...example ? { example } : {},
    ...exampleIssue ? { exampleIssue } : {},
    ...draft ? { pendingDraft: { note: draft.note, since: draft.since, state: draft.state } } : {},
    toolScope: optionalText(entry.scope),
    run: example ?? null,
    shadowed: false,
    duplicate: false,
    malformed: false,
    identityUncertain: false,
    malformedMatch: false,
    ...selectionDiffers ? { selectionDiffers: true } : {}
  };
  if (json) process.stdout.write(JSON.stringify({ schemaVersion: 1, tool }) + "\n");
  else {
    const rows = [["name", tool.name], ["purpose", tool.purpose], ["usage", tool.usage], ["scope", tool.toolScope], ["registry scope", tool.scope], ["status", tool.status], ["integrity", tool.integrity]];
    if (draft) rows.push(["pending draft", draft.state]);
    process.stdout.write("| field | value |\n|---|---|\n" + rows.map(([key, value]) => `| ${key} | ${mdEscape(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")} |`).join("\n") + "\n\n");
    if (selectionDiffers) process.stdout.write("Run selects a different tool than list shows.\n\n");
    if (refusal) process.stdout.write(`Not runnable: ${refusal}
`);
    if (exampleIssue) process.stdout.write(`${exampleIssue}
`);
    if (example) process.stdout.write(`example:

${_fencedCommand(example)}

`);
    if (!refusal && _inBoundSession()) process.stdout.write(`Run \`${_runToolCommand(name)}\` as a command on its own, without \`npx\`.
`);
  }
  return 0;
}
function _runList(json = false) {
  const { reports, conflated, extraInventory } = _collectList();
  const anyBad = reports.some((r) => r.parseError || r.tools.some((t) => t.verify === "DRIFTED" || t.verify === "MISSING" || t.verify === "UNINSPECTED" || t.verify === "RENAMED"));
  if (json) {
    const scopes = reports.map((report) => ({
      scope: report.label.toLowerCase(),
      malformed: report.malformed,
      registry: { path: report.regPath, status: report.parseError ? "error" : report.absent ? "absent" : "present" },
      tools: report.tools.map((t) => ({
        name: t.name,
        scope: report.label.toLowerCase(),
        path: t.path,
        status: t.status,
        integrity: t.integrity,
        purpose: t.purpose,
        usage: t.usage,
        toolScope: optionalText(t.entry.scope),
        run: t.run,
        shadowed: t.shadowed,
        duplicate: t.duplicate,
        malformed: t.malformed,
        identityUncertain: t.identityUncertain,
        malformedMatch: t.malformedMatch
      })),
      drafts: report.drafts.map((d) => ({ name: d.name, note: d.note, since: d.since, state: d.state })),
      files: report.inventory.files,
      ...report.inventory.fileEncodings ? { fileEncodings: report.inventory.fileEncodings } : {},
      uninspected: report.inventory.uninspected,
      registrationKnown: !report.parseError
    }));
    if (extraInventory) scopes.unshift({ scope: "project", malformed: false, registry: { path: _registryPathFor(_sessionProjectDir() ?? process.cwd()), status: "shared" }, tools: [], drafts: [], ...extraInventory, registrationKnown: false });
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
      for (const [index, path] of inventory.files.entries()) lines.push(`- \`${displayPath(path)}\`${inventory.fileEncodings?.some((item) => item.index === index) ? " (non-UTF-8 path; see --json)" : ""}`);
      lines.push("");
    }
    if (inventory.uninspected.length > 0) {
      lines.push(`### Paths not inspected (${label} scope)`, "");
      for (const item of inventory.uninspected) lines.push(`- \`${displayPath(item.path)}\`${item.pathBytesBase64 ? " (non-UTF-8 path; see --json)" : ""} (${item.reason})`);
      lines.push("");
    }
  };
  if (conflated) {
    if (extraInventory) renderInventory(extraInventory, "project", true);
  }
  for (const report of reports) {
    for (const line of renderScope(report)) lines.push(line);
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
import { existsSync as existsSync11, readFileSync as readFileSync9 } from "node:fs";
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
    raw = readFileSync9(historyPath, "utf8");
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

// src/commands/draft.ts
import { existsSync as existsSync12, lstatSync as lstatSync5, mkdirSync as mkdirSync5, readFileSync as readFileSync10, realpathSync as realpathSync3, writeFileSync as writeFileSync6 } from "node:fs";
import { basename as basename2, dirname as dirname7, join as join9, relative as relative2, resolve as resolve5 } from "node:path";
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
function lstatExists(path) {
  try {
    lstatSync5(path);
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
  if (!existing && !opts.example || opts.example !== void 0 && !_validExample(name, opts.example)) {
    process.stderr.write(`Error: --example must use the form npx toolfab run <name> [args], starting with "${examplePrefix}", followed by literal plain, single-quoted, or double-quoted arguments without exclamation marks, expansions, or operators. Nothing written.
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
    const startFrom = isRevision && existsSync12(liveAbs) ? readFileSync10(liveAbs) : skeleton(name, opts.purpose, opts.args);
    writeFileSync6(stagedAbs, startFrom, { flag: "wx", mode: 420 });
    scriptNote = isRevision ? `copied the live script to ${stagedPath} so you can edit it` : `wrote a skeleton script to ${stagedPath}`;
  }
  _atomicWrite(scope.regPath, _toJsonFile({ ...registry, tools }));
  if (config) _atomicWrite(configPath, _toJsonFile(config));
  const approveTarget = scope.kind === "user" && livePath === defaultPath ? name : _formatLifecyclePathArgument(livePath);
  const outsideProject = scope.kind === "project" && resolve5(scope.root) !== process.cwd();
  const lintTarget = scope.kind === "user" || outsideProject ? scope.stagedAbs(stagedPath) : stagedPath;
  const projectPrefix = outsideProject ? `CLAUDE_PROJECT_DIR=${_formatPathArgument(scope.root)} ` : "";
  const pathUnprintable2 = /[\p{Cc}\p{Cf}\u2028\u2029]/u.test((lintTarget + projectPrefix).replaceAll("\n", ""));
  const step = (number, command) => pathUnprintable2 ? `  ${String(number)}. Path cannot be shown as a command.
` : `  ${String(number)}. Run:

${_fencedCommand(command)}

`;
  const hint = (command) => pathUnprintable2 ? "(path cannot be shown as a command)" : `

${_fencedCommand(command)}

`;
  const entryCovers = Array.isArray(entry.covers) ? entry.covers : [];
  process.stdout.write(
    `${existing ? "Updated" : "Added"} the ${isRevision ? "revision" : "draft"} entry for "${name}" in ${scope.regPath}; ${scriptNote}.
` + shadowNote + (config ? `Added ${String(opts.watch?.length ?? 0)} pattern(s) to watchlist.add in ${configPath}.
` : "") + (isRevision ? `The approved version remains live; staged changes take effect on approval.

` : `Nothing is live or granted until the draft is approved.

`) + `Next:
  1. Write the script in ${lintTarget}.
` + step(2, _suggestToolfabCommand(`lint ${_formatPathArgument(lintTarget)}`)) + (entryCovers.length > 0 ? `     Use the check command (${hint(`${projectPrefix}${_suggestToolfabCommand('check "<a command this tool replaces>"')}`)}); it must say "Watched: yes".
     If not, re-run ${hint(`${projectPrefix}${_suggestToolfabCommand(`draft ${name}${userFlag} --watch '<regex>'`)}`)} to add a watchlist pattern.
` : `     If the tool replaces a broad command, re-run ${hint(`${projectPrefix}${_suggestToolfabCommand(`draft ${name}${userFlag} --covers '<regex>'`)}`)}
     and use the check command (${hint(`${projectPrefix}${_suggestToolfabCommand('check "<that command>"')}`)}); add --watch '<regex>' if it says "Watched: no".
`) + step(3, `${projectPrefix}${_suggestToolfabCommand(`approve ${approveTarget}${userFlag} --dry-run`)}`)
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
function hookProjectDisplayPath(path) {
  if (!path.startsWith("./")) return path;
  const rest = path.slice(2);
  return rest.includes("/") && !rest.startsWith("/") ? rest : path;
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
  const path = userToolsDir ? join10(userToolsDir, raw.trim()) : hookProjectDisplayPath(raw);
  const hostUsesRunRule = !!(process.env["CLAUDE_PROJECT_DIR"] || process.env["TOOLFAB_PROJECT_DIR"]) && !process.env["CURSOR_PROJECT_DIR"] && !process.env["CURSOR_PLUGIN_ROOT"];
  const needsQuoting = _needsInvocationPathQuoting(path);
  const identity = _registeredToolName(tool);
  const name = typeof identity === "string" && _TOOL_NAME.test(identity) ? identity : null;
  const byName = hostUsesRunRule && name !== null && (tool.permissionRule === _runRuleFor(name) || userToolsDir !== null && needsQuoting);
  if (!byName && needsQuoting) return null;
  const shown = byName ? `toolfab run ${name}` : path;
  const args = typeof tool.args === "string" && tool.args ? ` ${tool.args}` : "";
  return `${shown}${args}`;
}

// src/main.ts
import { resolve as resolve6 } from "node:path";

// src/lib/settings-recovery.ts
import { existsSync as existsSync14, lstatSync as lstatSync6, readFileSync as readFileSync11, readdirSync as readdirSync2, readlinkSync as readlinkSync2, renameSync as renameSync4, rmdirSync, rmSync as rmSync4 } from "node:fs";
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
function _hasSettingsBackups(path) {
  const parent = dirname8(path);
  if (!existsSync14(parent)) return false;
  return readdirSync2(parent, { withFileTypes: true }).some((entry) => entry.isDirectory() && /^\.toolfab-settings-(?:p[1-9][0-9]*-)?[a-zA-Z0-9]{6}$/.test(entry.name));
}
function _recoverSettingsBackups(path) {
  const parent = dirname8(path);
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
      if (lstatSync6(path, { throwIfNoEntry: false }) === void 0) {
        renameSync4(backup, path);
      } else {
        const backupEntry = lstatSync6(backup);
        const target = backupEntry.isSymbolicLink() ? readlinkSync2(backup) : null;
        const backupSource = target === null ? backup : isAbsolute2(target) ? target : `${parent}/${target}`;
        const original = JSON.parse(readFileSync11(backupSource, "utf8"));
        const current = JSON.parse(readFileSync11(path, "utf8"));
        if (!containsSettings(current, original)) return `Settings at ${path} differ from the saved entry at ${backup}; inspect both before continuing.`;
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
import { closeSync as closeSync2, lstatSync as lstatSync7, mkdirSync as mkdirSync6, openSync as openSync2, readFileSync as readFileSync12, readdirSync as readdirSync3, realpathSync as realpathSync4, unlinkSync as unlinkSync3, writeFileSync as writeFileSync7 } from "node:fs";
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
  const fd = openSync2(claim, "wx", 384);
  closeSync2(fd);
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
    const record = JSON.parse(readFileSync12(lock, "utf8"));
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
      fd = openSync2(lock, "wx", 384);
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST") {
        process.stderr.write(`Error: could not acquire lock ${lock}: ${_errorMessage(error)}
`);
        return 1;
      }
      try {
        const before = lstatSync7(lock);
        if (before.isFile()) {
          const record = JSON.parse(readFileSync12(lock, "utf8"));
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
      closeSync2(fd);
    } catch (error) {
      try {
        closeSync2(fd);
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
Examples must be single-line text without exclamation marks or control characters.
Arguments must be literal plain words or quoted strings without expansions.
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
var DRAFT_VALUE_OPTIONS = /* @__PURE__ */ new Set(["--purpose", "--args", "--example", "--scope", "--covers", "--watch", "--replaces", "--note"]);
function parseDraftArgs(rest) {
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
    } else if (DRAFT_VALUE_OPTIONS.has(arg)) {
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
function recoverSettings(path) {
  const problem = _recoverSettingsBackups(path);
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
  const exampleValues = /* @__PURE__ */ new Set();
  if (argv[0] === "draft") for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg !== void 0 && DRAFT_VALUE_OPTIONS.has(arg)) {
      if (arg === "--example") exampleValues.add(i + 1);
      i++;
    }
  }
  const optionArgs = argv.filter((_, index) => !exampleValues.has(index));
  if (argv[0] !== "run" && (optionArgs.includes("--version") || argv[0] === "version")) {
    process.stdout.write(`${VERSION}
`);
    return 0;
  }
  const verb = argv[0];
  const rest = argv.slice(1);
  if (verb && verb !== "list" && !optionArgs.includes("--help") && !optionArgs.includes("-h")) {
    const project = verb === "run" && rest[0] === "--project" && rest[1] ? resolve6(rest[1]) : _projectRoot();
    const home = _resolveHome();
    const paths = /* @__PURE__ */ new Set([_settingsPathFor(project), ...home ? [_userSettingsPath(home)] : []]);
    const dryRun = (verb === "approve" || verb === "revoke") && rest.includes("--dry-run");
    const mutation = verb === "draft" || (verb === "approve" || verb === "revoke") && !dryRun && !rest.includes("--setup");
    if (!mutation) {
      for (const path of paths) {
        try {
          if (!_hasSettingsBackups(path)) continue;
          if (dryRun) process.stderr.write(`Warning: settings recovery is pending for ${path}; this preview may not reflect those settings.
`);
          else if (_withSettingsLock(path, () => recoverSettings(path)) !== 0) process.exit(1);
        } catch (error) {
          process.stderr.write(`Error: could not inspect settings recovery for ${path}: ${_errorMessage(error)}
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
  const wantsHelp = optionArgs.includes("--help") || optionArgs.includes("-h");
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
