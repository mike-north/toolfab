/**
 * Draft and approval must agree on which registry entries reserve a name.
 * Each registry has its own namespace. Project precedence is applied at
 * lookup time when both registries are visible.
 */
import { _metadataText, type _Registry } from "./registry.js";
import { _registeredToolName } from "./run-rule.js";
import { _isQuarantinedRegistryPath, type _Scope } from "./scope.js";

/** Report a name owned by any eligible entry other than the one being drafted or approved. @internal */
export function _nameReservationError(scope: _Scope, registry: _Registry, index: number, name: string): string | null {
  const { kind, homeProject, regPath } = scope;
  for (const [i, tool] of registry.tools.entries()) {
    if (i === index || tool === null || _isQuarantinedRegistryPath(tool.path, kind, homeProject)) continue;
    if (_registeredToolName(tool) !== name) continue;
    // An invalid record still occupies its name in this registry.
    if (scope.normalizeRegistered(tool.path) === null) {
      return `Error: the ${kind} registry entry for "${name}" in ${regPath} has an invalid path. Fix the registry first. Nothing written.\n`;
    }
    if (tool.status === "approved") {
      // Display the editable field so the operator can locate this record.
      return `Error: approved ${kind} tool "${_metadataText(tool.name ?? "(unnamed)")}" in ${regPath} holds the approved name "${name}". ` +
        "Revoke that entry by its recorded live path before re-drafting. Nothing written.\n";
    }
    return `Error: another entry in ${regPath} is also named "${name}". ` +
      "`toolfab run` finds a tool by name, so each name must be unique within a registry. Rename one. Nothing written.\n";
  }
  return null;
}
