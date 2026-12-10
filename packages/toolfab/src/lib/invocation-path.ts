/** The CLI and installed hooks share path guidance for commands shown to the user. */

/**
 * Only advertise path spellings that can stand as a single literal shell word.
 * The inherited invocation matcher does not resolve shell quoting or expansion.
 * This predicate examines a path value, independent of any command text.
 * @internal
 */
export function _needsInvocationPathQuoting(path: string): boolean {
  return path.length === 0 || /[^A-Za-z0-9._/+-]/.test(path);
}

/**
 * Format one path argument for a POSIX shell, preserving literal single quotes.
 * This is for arguments only; a quoted executable path still cannot be pin-checked.
 * @internal
 */
export function _formatPathArgument(path: string): string {
  return _needsInvocationPathQuoting(path) ? "'" + path.replaceAll("'", "'\\''") + "'" : path;
}

/** Mark a project-root artifact as a path so it cannot be read as a tool name or option. @internal */
export function _formatLifecyclePathArgument(path: string): string {
  return _formatPathArgument(path.includes("/") ? path : `./${path}`);
}

/** Explain how to make a withheld path usable for the tool's registry scope. @internal */
export function _unsupportedInvocationPathNote(userScope: boolean): string {
  const instruction = userScope
    ? "Move your toolfab state directory (XDG_CONFIG_HOME/APPDATA) to a path without spaces or shell metacharacters."
    : "Use a project tool path without spaces or shell metacharacters.";
  return `Toolfab can't check this location in a command yet. ${instruction}`;
}
