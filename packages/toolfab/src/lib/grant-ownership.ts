/** Determine whether another approval still owns a grant in a shared settings document. */
import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

import { _findToolEntry, _readRegistry, type _ToolEntry } from "./registry.js";
import { _isQuarantinedRegistryPath, _normalizePath, _normalizeUserRegistryPath, _projectRoot, _registryPathFor, _resolveHome, _sameFile, _settingsPathFor, _userRegistryPath, _userSettingsPath, type _Scope } from "./scope.js";

/** Each writer resolves its approvals in its own scope, even when settings are aliased. */
interface GrantWriter {
  readonly kind: _Scope["kind"];
  readonly registry: string;
  readonly settings: string;
  readonly homeProject: boolean;
}

/** A project settings symlink can point at a second project's own settings file. */
function settingsProject(settings: string): string | null {
  try {
    const target = realpathSync(settings);
    const directory = dirname(target);
    return basename(target) === "settings.json" && basename(directory) === ".claude" ? dirname(directory) : null;
  } catch {
    return null;
  }
}

/** Enumerate the current project, home project, personal registry, and any linked settings owner. */
function grantWriters(scope: _Scope): GrantWriter[] {
  const home = _resolveHome();
  const roots = new Set([_projectRoot(), scope.root, home, settingsProject(scope.settingsFile)]);
  const writers = [...roots].flatMap((root): GrantWriter[] => root === null ? [] : [{
    kind: "project",
    registry: _registryPathFor(root),
    settings: _settingsPathFor(root),
    homeProject: home !== null && _sameFile(root, home),
  }]);
  if (home !== null) {
    // If the project and personal registries alias, the shared registry stores personal paths.
    writers.unshift({ kind: "user", registry: _userRegistryPath(home), settings: _userSettingsPath(home), homeProject: false });
  }
  return writers;
}

/** Older approvals may have a path grant without a recorded permissionRule. */
function approvalGrant(tool: _ToolEntry, writer: GrantWriter): string | null {
  if (typeof tool.permissionRule === "string" && tool.permissionRule) return tool.permissionRule;
  if (writer.kind === "project") {
    const path = _normalizePath(tool.path);
    return path === null ? null : `Bash(${path}:*)`;
  }
  const path = _normalizeUserRegistryPath(tool.path);
  return path === null ? null : `Bash(${resolve(dirname(writer.registry), path)}:*)`;
}

/**
 * Keep a grant used by another approval writing this settings file. Consult
 * current registries at the time of the decision. An unreadable registry
 * cannot establish ownership and is reported to the operator.
 * @internal
 */
export function _hasOtherGrantOwner(scope: _Scope, path: string, rule: string): boolean {
  const seen: string[] = [];
  for (const writer of grantWriters(scope)) {
    if (!_sameFile(writer.settings, scope.settingsFile) || seen.some((registry) => _sameFile(registry, writer.registry))) continue;
    seen.push(writer.registry);
    try {
      if (lstatSync(writer.registry, { throwIfNoEntry: false }) === undefined) continue;
    } catch {
      process.stderr.write(`Warning: could not read registry ${writer.registry}; its grants cannot be checked.\n`);
      continue;
    }
    const current = _readRegistry(writer.registry);
    if (current === null) {
      process.stderr.write(`Warning: could not read registry ${writer.registry}; its grants cannot be checked.\n`);
      continue;
    }
    const selected = _sameFile(writer.registry, scope.regPath) ? _findToolEntry(current.tools, path).index : -1;
    if (current.tools.some((tool, index) => index !== selected && tool?.status === "approved" &&
      !_isQuarantinedRegistryPath(tool.path, writer.kind, writer.homeProject) && approvalGrant(tool, writer) === rule)) {
      return true;
    }
  }
  return false;
}
