/** Commands shown for interactive use must work with the documented npx-only setup. */

/** Format a toolfab command for a shell; callers supply already-quoted arguments. @internal */
export function _suggestToolfabCommand(argumentsText: string): string {
  return `npx toolfab ${argumentsText}`;
}
