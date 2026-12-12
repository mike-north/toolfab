/** Explain which legacy approvals still need a published replacement declaration. */
import type { _ToolEntry } from "./registry.js";

/**
 * Legacy covers never produces a redirect. Check the published declaration
 * so a pending revision cannot make a migration appear complete.
 * @internal
 */
export function _replacementMigrationProblem(tool: _ToolEntry | null, userScope: boolean): string | null {
  if (tool?.status !== "approved" || tool.replaces !== undefined || !("covers" in tool) ||
    (Array.isArray(tool.covers) && tool.covers.length === 0)) {
    return null;
  }
  const scope = userScope ? " --user" : "";
  return `Legacy covers is ignored. Declare replaces with \`toolfab draft <name>${scope} --replaces '<prefix>'\`, ` +
    "then preview and approve the staged revision.";
}
