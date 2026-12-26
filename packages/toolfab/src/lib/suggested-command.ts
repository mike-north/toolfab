/** Commands shown for interactive use must work with the documented npx-only setup. */

/** Format a toolfab command for a shell; callers supply already-quoted arguments. @internal */
export function _suggestToolfabCommand(argumentsText: string): string {
  return `npx toolfab ${argumentsText}`;
}

/**
 * Format how to run an approved tool, for whoever reads the output. A session
 * the plugin has bound to a project has the CLI on PATH, and its hook and the
 * tool's allow rule accept only the bare command. Elsewhere the reader may
 * have nothing but npx. @internal
 */
export function _runToolCommand(argumentsText: string): string {
  return process.env["TOOLFAB_PROJECT_DIR"] ? `toolfab run ${argumentsText}` : _suggestToolfabCommand(`run ${argumentsText}`);
}
