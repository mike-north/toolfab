import { _suggestToolfabCommand } from "./suggested-command.js";

/** Accept a canonical invocation followed by literal, individually quoted or unquoted arguments. @internal */
export function _validExample(name: string, value: unknown): value is string {
  if (typeof value !== "string" || value.includes("!") || /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value)) return false;
  const prefix = _suggestToolfabCommand(`run ${name}`);
  if (!value.startsWith(prefix)) return false;
  return /^(?: +(?:[\p{L}\p{N}_./,:=@%+\-]+|'[^']*'|"[^"$`\\]*"))*$/u.test(value.slice(prefix.length));
}
