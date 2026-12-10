/** Source-module exports are inputs to reviewed internal analysis; the package exposes only its CLI. */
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

/** Use the fixed approval name or recover it from an older approval's recorded run grant. @internal */
export function _approvedToolName(tool: { approvedName?: unknown; permissionRule?: unknown; name?: unknown }): string | null {
  if (typeof tool.approvedName === "string" && _TOOL_NAME.test(tool.approvedName)) return tool.approvedName;
  if (typeof tool.permissionRule === "string") {
    const name = /^Bash\(toolfab run ([^:]+):\*\)$/.exec(tool.permissionRule)?.[1];
    if (name && _TOOL_NAME.test(name) && _runRuleFor(name) === tool.permissionRule) return name;
  }
  return typeof tool.name === "string" && _TOOL_NAME.test(tool.name) ? tool.name : null;
}

/** An approved entry keeps the name of its approval until retirement. @internal */
export function _registeredToolName(tool: { status?: unknown; approvedName?: unknown; permissionRule?: unknown; name?: unknown }): unknown {
  return tool.status === "approved" ? (_approvedToolName(tool) ?? tool.name) : tool.name;
}
