/** Commands shown for interactive use must work with the documented npx-only setup. */

/** Format a toolfab command for a shell; callers supply already-quoted arguments. @internal */
export function _suggestToolfabCommand(argumentsText: string): string {
  return `npx toolfab ${argumentsText}`;
}

/**
 * True in a session the plugin has bound to a project. Such a session has the
 * CLI on PATH, and its hook and each tool's allow rule accept only the bare
 * command. @internal
 */
export function _inBoundSession(): boolean {
  return Boolean(process.env["TOOLFAB_PROJECT_DIR"]);
}

/** Format how to run an approved tool; outside a bound session the reader may have nothing but npx. @internal */
export function _runToolCommand(argumentsText: string): string {
  return _inBoundSession() ? `toolfab run ${argumentsText}` : _suggestToolfabCommand(`run ${argumentsText}`);
}
