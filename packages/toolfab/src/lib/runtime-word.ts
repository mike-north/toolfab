/**
 * Project parser-observed words onto literal fragments separated by runtime
 * parts. sh-analysis owns shell decoding. The pathname parser is used only
 * on unquoted pathname pattern data that the shell analysis identified.
 */
import picomatch from "picomatch";
import { describeWord, resolveWord, type WordFacts } from "sh-analysis";
import { nodeEnd, nodePos, splitBraces, type Lit, type Node, type Word, type WordPart } from "sh-ast";

/** A decoded literal before, between, or after the runtime parts of a word. @internal */
export interface _RuntimeWord {
  readonly fragments: readonly string[];
}

/**
 * Preserve a fixed option spelling when the operand contains runtime text.
 * The marker is operand data and cannot complete a cluster of short flags.
 * @internal
 */
export function _optionSpelling(word: string | _RuntimeWord | null | undefined): string | null {
  if (typeof word === "string") return word;
  const prefix = word?.fragments[0] ?? "";
  return /^(?:--[^=]+=|[+-][^+-])/.test(prefix) ? `${prefix}\uE000` : null;
}

/** A process argument cannot contain this marker. It stands for any runtime text. */
const RUNTIME = "\0";

/** Pathname operators are identified without applying ignores, brace expansion, or regex syntax. */
const PATHNAME_OPTIONS = {
  maxLength: 65_536, windows: false, fastpaths: false, nonegate: true,
  noextglob: true, nobrace: true, noglobstar: true, regex: false, posix: true, literalBrackets: false,
};

/** Preserve each parser part's bounds when substituting its observed value. */
function literal(value: string, origin: Node): Lit {
  return { Type: "Lit", Value: value, ValuePos: nodePos(origin), ValueEnd: nodeEnd(origin) };
}

/**
 * The parser stores ordinary pathname operators inside unquoted Lit parts.
 * Pass only those parts to the pathname parser, with opaque slots for other
 * nodes. Quoted metacharacters stay literal, including when quoted text
 * occurs inside a bracket expression. Braces and extglobs have their own
 * shell AST nodes and are projected outside this pathname grammar.
 */
function pathnameParts(word: Word, parts: readonly WordPart[]): WordPart[] {
  const unquoted = parts.flatMap((part) => part.Type === "Lit" && typeof part.Value === "string" ? [part.Value] : []);
  let marker = "\uE000";
  while (unquoted.some((value) => value.includes(marker))) marker += "\uE000";
  const opaque = new Map<string, WordPart>();
  const slotFor = (part: WordPart): string => {
    const slot = `${marker}${String(opaque.size)}${marker}`;
    opaque.set(slot, part);
    return slot;
  };
  const pattern = parts.map((part) => {
    if (part.Type !== "Lit" || typeof part.Value !== "string") return slotFor(part);
    // The pathname parser compacts long backslash runs. Keep complete
    // pairs opaque so shell decoding retains the exact literal backslashes.
    return part.Value.replaceAll(/\\{2}/g, (pair) => slotFor(literal(pair, part)));
  }).join("");
  // Frame the pathname so the library does not strip a leading "./" or
  // synthesize a trailing slash for a glob at the end of the data.
  const { tokens } = picomatch.parse(`_${pattern}_`, PATHNAME_OPTIONS);
  const projected = tokens.map(({ type, value }) =>
    type === "star" || type === "globstar" || type === "qmark" || (type === "bracket" && value.startsWith("["))
      ? RUNTIME : value,
  ).join("").slice(1, -1);
  const slots = new RegExp(`(${marker}[0-9]+${marker})`, "u");
  return projected.split(slots).map((text) => opaque.get(text) ?? literal(text, word));
}

/** Keep quote interpretation with sh-analysis while replacing dynamic AST nodes with holes. */
function mask(part: WordPart): WordPart {
  if (part.Type === "Lit" || part.Type === "SglQuoted") return part;
  if (part.Type === "DblQuoted" && !part.Dollar) {
    return { ...part, Parts: part.Parts?.map((child) => child && mask(child)) ?? null };
  }
  return literal(RUNTIME, part);
}

/** Recover the literal text in a runtime word without evaluating its expansions. @internal */
export function _projectRuntimeWord(word: Word | null | undefined, facts: WordFacts | undefined): _RuntimeWord | null {
  if (!word?.Parts || !facts?.features.some((feature) => feature !== "unsupported")) return null;
  const projected = { ...word };
  if (facts.features.includes("brace")) splitBraces(projected);
  const parts = projected.Parts?.filter((part): part is WordPart => part !== null) ?? [];
  if (parts.length !== projected.Parts?.length) return null;
  let segments: WordPart[];
  try {
    segments = facts.features.includes("glob") ? pathnameParts(projected, parts) : parts;
  } catch (error) {
    // An overlong pathname can exceed the pathname parser's input limit.
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  projected.Parts = segments.map(mask);
  const options = { dialect: "bash", context: "command-argument", filenameGeneration: false, braceExpansion: false } as const;
  const decoded = resolveWord(projected, options);
  let text: string;
  if (decoded.static) {
    text = decoded.text;
  } else if (decoded.reason === "tilde") {
    // The analyzer supplies the text around a tilde expansion once the
    // other runtime parts have been replaced by single-field markers.
    const edges = describeWord(projected, options);
    text = `${edges.knownPrefix}${RUNTIME}${edges.knownSuffix}`;
  } else {
    return null;
  }
  return text.includes(RUNTIME) ? { fragments: text.split(RUNTIME) } : null;
}
