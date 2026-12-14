/** Render a command without allowing its contents to terminate the code block. @internal */
export function _fencedCommand(command: string): string {
  const longest = Math.max(2, ...Array.from(command.matchAll(/`+/g), (match) => match[0].length));
  const fence = "`".repeat(longest + 1);
  return `${fence}sh\n${command}\n${fence}`;
}
