/** Explain which legacy approvals still need a published replacement declaration. */
import type { _ToolEntry } from "./registry.js";
import { _suggestToolfabCommand } from "./suggested-command.js";

/**
 * Check the published declaration so a pending revision cannot make a
 * migration appear complete. Covers remains active in the current hook.
 * @internal
 */
export function _replacementMigrationProblem(tool: _ToolEntry | null, userScope: boolean): string | null {
  if (tool?.status !== "approved" || tool.replaces !== undefined || tool.covers == null ||
    (Array.isArray(tool.covers) && tool.covers.length === 0)) {
    return null;
  }
  const scope = userScope ? " --user" : "";
  return `Legacy covers remains active; prepare a replaces declaration with \`${_suggestToolfabCommand(`draft <name>${scope} --replaces '<prefix>'`)}\`, ` +
    "then preview and approve the staged revision.";
}
