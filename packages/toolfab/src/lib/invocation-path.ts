/** The CLI and installed hooks share the rules for displaying a direct invocation. */

/**
 * Only advertise path spellings that can stand as a single literal shell word.
 * The inherited invocation matcher does not resolve shell quoting or expansion.
 * This predicate examines a path value, independent of any command text.
 * @internal
 */
export function _needsInvocationPathQuoting(path: string): boolean {
  return path.length === 0 || /[^A-Za-z0-9._/+-]/.test(path);
}

/** Explain how to make a withheld path usable for the tool's registry scope. @internal */
export function _unsupportedInvocationPathNote(userScope: boolean): string {
  const instruction = userScope
    ? "Move your toolfab state directory (XDG_CONFIG_HOME/APPDATA) to a path without spaces or shell metacharacters."
    : "Use a project tool path without spaces or shell metacharacters.";
  return `Toolfab can't check this location in a command yet. ${instruction}`;
}
