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

/** A recorded canonical grant retains the name under which the tool was published. @internal */
export function _runRuleName(rule: unknown): string | null {
  if (typeof rule !== "string") return null;
  const name = /^Bash\(toolfab run ([^:]+):\*\)$/.exec(rule)?.[1];
  return name && _TOOL_NAME.test(name) && _runRuleFor(name) === rule ? name : null;
}
