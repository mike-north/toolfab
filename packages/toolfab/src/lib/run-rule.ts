/** Source-module exports are inputs to reviewed internal analysis; the package exposes only its CLI. */
import { posix } from "node:path";
import { _normalizePath } from "./scope.js";
/**
 * The permission rule an approved tool gets: the toolfab CLI running that
 * one tool by name. Tools never get a rule of their own path, so the only
 * way a rule lets a tool run is through `toolfab run`, which checks its
 * hash first. The CLI is named bare, as it is found on PATH, so a project's
 * committed settings.json works on every clone: toolfab avoids accidents,
 * it does not defend against a tampered PATH.
 */

/** A tool name is one path segment that cannot be read as an option.
 * @internal
 */
export const _TOOL_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/** The allow rule for running one tool by name.
 * @internal
 */
export function _runRuleFor(name: string): string {
  return `Bash(toolfab run ${name}:*)`;
}

/** Read approval provenance, including older approvals that recorded the name in their grant. */
function recordedApprovalName(tool: { approvedName?: unknown; permissionRule?: unknown; path?: unknown }): string | null {
  if (typeof tool.approvedName === "string" && _TOOL_NAME.test(tool.approvedName)) return tool.approvedName;
  if (typeof tool.permissionRule === "string") {
    const name = /^Bash\(toolfab run ([^:]+):\*\)$/.exec(tool.permissionRule)?.[1];
    if (name && _TOOL_NAME.test(name) && _runRuleFor(name) === tool.permissionRule) return name;
    // Older approvals recorded the executable path in the grant; its last
    // component is the identity that grant authorized, not editable metadata.
    const path = /^Bash\((.+):\*\)$/.exec(tool.permissionRule)?.[1];
    if (path !== undefined) {
      const legacyName = posix.basename(path.replaceAll("\\", "/"));
      if (_TOOL_NAME.test(legacyName)) return legacyName;
    }
  }
  // Older entries may lack a grant record; their registered path still
  // identifies the executable whose approval must not migrate to a new name.
  const path = _normalizePath(tool.path);
  if (path !== null) {
    const name = posix.basename(path);
    if (_TOOL_NAME.test(name)) return name;
  }
  return null;
}

/** Use the recorded identity for active approvals and the draft name for other entries. @internal */
export function _registeredToolName(tool: { status?: unknown; approvedName?: unknown; permissionRule?: unknown; path?: unknown; name?: unknown }): unknown {
  return tool.status === "approved" ? (recordedApprovalName(tool) ?? tool.name) : tool.name;
}

/** A historical name can locate a retired artifact for re-drafting without reserving that name. @internal */
export function _wasRetiredAs(tool: { status?: unknown; approvedName?: unknown; permissionRule?: unknown; path?: unknown }, name: string): boolean {
  return tool.status === "retired" && recordedApprovalName(tool) === name;
}
