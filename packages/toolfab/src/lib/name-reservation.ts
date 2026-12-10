/**
 * Draft and approval must agree on which registry entries reserve a name.
 * The current registry must resolve names uniquely. In a peer registry, an
 * approval reserves its name and any name still carried by its execution grant.
 */
import { _metadataText, _readRegistry, type _Registry } from "./registry.js";
import { _approvedToolName } from "./run-rule.js";
import { _hookRegistryPath, _projectRoot, _registryPathFor, _resolveHome, _sameFile, _userRegistryPath, type _Scope } from "./scope.js";

/** Report a name owned by any eligible entry other than the one being drafted or approved. @internal */
export function _nameReservationError(scope: _Scope, registry: _Registry, index: number, name: string): string | null {
  const home = _resolveHome();
  const peerKind = scope.kind === "project" ? "user" : "project";
  const peerRegistries = scope.kind === "project"
    ? [{ path: home ? _userRegistryPath(home) : null, homeProject: false }]
    : [...new Set([_projectRoot(), scope.root])].map((root) => ({
      path: _registryPathFor(root), homeProject: home !== null && _sameFile(root, home),
    }));
  const registries = [
    { path: scope.regPath, kind: scope.kind, homeProject: scope.homeProject, tools: registry.tools, selectedIndex: index },
    ...peerRegistries.flatMap(({ path, homeProject }) => path && !_sameFile(path, scope.regPath)
      ? [{ path, kind: peerKind, homeProject, tools: _readRegistry(path)?.tools ?? [], selectedIndex: null } as const]
      : []),
  ];
  for (const { path, kind, homeProject, tools, selectedIndex } of registries) {
    const owner = tools.find((tool, i) => i !== selectedIndex && tool !== null &&
      _hookRegistryPath(tool.path, kind, homeProject) !== null &&
      ((tool.status === "approved" && _approvedToolName(tool) === name) ||
        (tool.name === name && (selectedIndex !== null || tool.status === "approved"))));
    if (!owner) continue;
    if (owner.status === "approved" && _approvedToolName(owner) === name) {
      return `Error: approved ${kind} tool "${_metadataText(owner.name ?? "(unnamed)")}" in ${path} holds the approved name "${name}". ` +
        "Revoke that entry by its recorded live path in its own scope before re-drafting. Nothing written.\n";
    }
    return `Error: another entry in ${path} is also named "${name}". ` +
      "`toolfab run` finds a tool by name, so each name must be unique. Rename one. Nothing written.\n";
  }
  return null;
}
