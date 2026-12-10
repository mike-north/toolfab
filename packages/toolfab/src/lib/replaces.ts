/**
 * Registry replacement declarations are word prefixes. Shell interpretation is
 * delegated to sh-ast and sh-analysis; only the declaration has its own grammar.
 */
import { enumerateCommands, resolveArgv0 } from "sh-analysis";
import { ParseError, parseSync } from "sh-ast";

/** A reviewed spelling and the argv positions it constrains. @internal */
export interface _ReplacementPrefix {
  readonly text: string;
  readonly words: readonly string[];
}

/** Read a nonempty list of nonempty, whitespace-separated declarations. @internal */
export function _readReplaces(value: unknown): readonly _ReplacementPrefix[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const prefixes: _ReplacementPrefix[] = [];
  for (const text of value) {
    if (typeof text !== "string" || !text.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(text.replaceAll("\t", ""))) {
      return null;
    }
    prefixes.push({ text, words: text.trim().split(/\s+/) });
  }
  return prefixes;
}

/** Unresolved words retain their position so a prefix cannot match across an expansion. @internal */
export type _ReplacementArgv = readonly (string | null)[];

/** Shell facts give the original command and, when known, its wrapper's target. @internal */
export function _replacementArgv(command: string): readonly _ReplacementArgv[] {
  try {
    const dialect = "bash";
    const { commands } = enumerateCommands(parseSync(command), { dialect });
    return commands.flatMap((site) => {
      const argv = site.argv.map((word) => word.static ? word.text : null);
      const resolved = resolveArgv0(site);
      const start = resolved.chainIndices.at(-1);
      return resolved.effective.static && start !== undefined && start > 0
        ? [argv, argv.slice(start)]
        : [argv];
    });
  } catch (error) {
    // Invalid shell source supplies no invocation facts. Surface parser
    // infrastructure failures to the caller's own error policy.
    if (error instanceof ParseError) return [];
    throw error;
  }
}

/**
 * Wildcards stay inside one nonempty, whitespace-free argv word. Find the
 * literal fragments in order to avoid a backtracking search on arbitrary input.
 */
function matchesWord(pattern: string, word: string | null | undefined): boolean {
  if (!pattern.includes("*")) return pattern === word;
  if (!word || /\s/.test(word)) return false;
  const [first = "", ...fragments] = pattern.split("*");
  const last = fragments.pop() ?? "";
  if (!word.startsWith(first) || !word.endsWith(last)) return false;
  let cursor = first.length;
  const end = word.length - last.length;
  for (const fragment of fragments) {
    const index = word.indexOf(fragment, cursor);
    if (index < 0) return false;
    cursor = index + fragment.length;
  }
  return cursor <= end;
}

/** Find the first declared prefix satisfied by a represented invocation. @internal */
export function _matchReplacement(
  prefixes: readonly _ReplacementPrefix[] | null,
  invocations: readonly _ReplacementArgv[],
): _ReplacementPrefix | undefined {
  return prefixes?.find(({ words }) =>
    invocations.some((argv) => words.every((pattern, index) => matchesWord(pattern, argv[index]))),
  );
}
