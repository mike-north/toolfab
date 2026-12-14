/** Resolve lifecycle operands within one registry before a command can touch the selected artifact. */
import { existsSync, statSync } from "node:fs";

import { _readSettingsStrict } from "./fsutil.js";
import { _hasOtherGrantOwner } from "./grant-ownership.js";
import { _formatPathArgument } from "./invocation-path.js";
import { _ambiguousEntryMessage, _findToolEntry, type _ToolEntry } from "./registry.js";
import { _registeredToolName, _TOOL_NAME, _wasRetiredAs } from "./run-rule.js";
import { _isQuarantinedRegistryPath, type _Scope } from "./scope.js";
import { _isArray, _isRecord } from "./validation.js";
import { _suggestToolfabCommand } from "./suggested-command.js";

/** The artifact's normalized path and unique record, or a refusal that selects neither. @internal */
export type _LifecycleTarget = { ok: true; path: string; index: number } | { ok: false; error: string };

/** The verbs that accept an explicit approved name or a live path in one scope. @internal */
export type _LifecycleVerb = "approve" | "revoke" | "verify";

/** Describe both disambiguated commands. Mutating verbs offer a preview. */
function conflictingTargets(scope: _Scope, verb: _LifecycleVerb, name: string, path: string, orphan: boolean): _LifecycleTarget {
  const user = scope.kind === "user" ? " --user" : "";
  const preview = verb === "verify" ? "" : " --dry-run";
  return {
    ok: false,
    error: `Error: "${name}" selects both a name and a different ${orphan ? "unregistered path" : "entry"} in ${scope.kind} scope. Nothing written.\n` +
      `By name: \`${_suggestToolfabCommand(`${verb} --name ${name}${user}${preview}`)}\`\n` +
      `By path: \`${_suggestToolfabCommand(`${verb} ${_formatPathArgument(`./${path}`)}${user}${preview}`)}\`\n`,
  };
}

/** An unregistered path still has a revoke target when cleanup can remove a file or a grant. */
function hasOrphanTarget(scope: _Scope, path: string): boolean {
  const live = scope.scriptAbs(path);
  if (existsSync(live)) {
    // A directory cannot be a script target, even if a stale path grant exists.
    try {
      return statSync(live).isFile();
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

/**
 * Revoke accepts a bare registered name or a live path, including an
 * orphan path. Approve and verify keep their path default.
 * For every verb an explicit path bypasses name lookup, and --name bypasses
 * the argument's path interpretation. A collision in a bare argument
 * refuses before either interpretation can act.
 * @internal
 */
export function _resolveLifecycleTarget(
  scope: _Scope,
  tools: readonly (_ToolEntry | null)[],
  verb: _LifecycleVerb,
  argument: string,
  requestedPath: string,
  nameOnly = false,
): _LifecycleTarget {
  const name = argument.trim();
  const bare = _TOOL_NAME.test(name);
  if (nameOnly && !bare) {
    return { ok: false, error: `Error: --name requires a bare tool name in the ${scope.kind} registry. Nothing written.\n` };
  }
  const requested = nameOnly ? { index: -1, ambiguous: false } : _findToolEntry(tools, requestedPath);
  if (requested.ambiguous) return { ok: false, error: _ambiguousEntryMessage(requestedPath) };
  if (!bare) return { ok: true, path: requestedPath, index: requested.index };

  const eligible = tools.filter((tool): tool is _ToolEntry =>
    tool !== null && !_isQuarantinedRegistryPath(tool.path, scope.kind, scope.homeProject) &&
    (verb === "revoke" || tool.status === "approved"));
  let matches = eligible.filter((tool) => _registeredToolName(tool) === name);
  if (verb === "revoke" && matches.length === 0) {
    // A retired identity can finish removing a file left by an interrupted revoke.
    matches = eligible.filter((tool) => {
      if (!_wasRetiredAs(tool, name)) return false;
      const path = scope.normalizeRegistered(tool.path);
      return path !== null && existsSync(scope.scriptAbs(path));
    });
  }
  const named = matches[0];
  const orphan = verb === "revoke" && !nameOnly && requested.index === -1 &&
    matches.some((tool) => scope.normalizeRegistered(tool.path) !== requestedPath) && hasOrphanTarget(scope, requestedPath);
  const collides = requested.index !== -1 && matches.some((tool) => tools[requested.index] !== tool);
  const selectName = nameOnly || verb === "revoke";
  if (matches.length > 1 && (selectName || collides)) {
    return { ok: false, error:
      `Error: more than one ${scope.kind} registry entry is named "${name}". Use the recorded live path. Nothing written.\n` };
  }
  if (collides || orphan) return conflictingTargets(scope, verb, name, requestedPath, orphan);
  if (selectName && named !== undefined) {
    const path = scope.normalizeRegistered(named.path);
    if (path === null) {
      return { ok: false, error: `Error: the ${scope.kind} registry entry "${name}" has an invalid live path. Nothing written.\n` };
    }
    const found = _findToolEntry(tools, path);
    if (found.ambiguous) return { ok: false, error: _ambiguousEntryMessage(path) };
    if (tools[found.index] !== named) {
      return { ok: false, error: `Error: the ${scope.kind} registry entry "${name}" does not have a unique recorded path. Nothing written.\n` };
    }
    return { ok: true, path, index: found.index };
  }
  if (nameOnly) {
    if (verb === "verify" && eligible.some((tool) => tool.name === name && _registeredToolName(tool) !== name)) {
      return { ok: false, error: `Error: "${name}" is a renamed approval; revoke the approval and re-approve the new name.\n` };
    }
    return { ok: false, error: `Error: no matching tool named "${name}" in the ${scope.kind} registry. Nothing written.\n` };
  }
  return { ok: true, path: requestedPath, index: requested.index };
}
