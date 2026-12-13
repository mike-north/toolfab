/** Project explicit child prefixes from xargs options and find actions over decoded argv. */
import type { _ReplacementArgv } from "./replaces.js";
import { _optionSpelling } from "./runtime-word.js";

/** A fixed argv range ends before arguments synthesized by the launcher. @internal */
export interface _BatchInvocation {
  readonly start: number;
  readonly end: number;
  /** A find -execdir child runs from the matched file's directory. */
  readonly usesMatchedDirectory?: true;
}

/**
 * GNU and BSD xargs share the common short options. GNU adds long aliases and
 * BSD adds insertion and replacement limits. Optional values attach to their
 * option, so a following command word cannot become that option's value.
 * @see https://man7.org/linux/man-pages/man1/xargs.1.html
 * @see https://man.freebsd.org/cgi/man.cgi?query=xargs&sektion=1
 */
const XARGS_REQUIRED = new Set([
  "-a", "-d", "-E", "-I", "-J", "-L", "-n", "-P", "-R", "-s", "-S",
  "--arg-file", "--delimiter", "--max-args", "--max-chars", "--max-procs", "--process-slot-var",
]);
const XARGS_OPTIONAL = new Set(["-e", "-i", "-l", "--eof", "--replace", "--max-lines"]);
const XARGS_FLAGS = new Set([
  "-0", "-o", "-p", "-r", "-t", "-x",
  "--null", "--open-tty", "--interactive", "--no-run-if-empty", "--verbose", "--exit", "--show-limits",
]);

/** The last applicable mode determines where input enters the child's argv. */
interface XargsInput {
  readonly marker: string;
  readonly wholeWord: boolean;
}

/** Return the fixed command prefix before the first replaced or inserted input argument. */
function xargsInvocation(words: _ReplacementArgv): readonly _BatchInvocation[] {
  let input: XargsInput | undefined;
  let start = 1;
  for (; start < words.length; start++) {
    const word = words[start];
    const spelling = _optionSpelling(word);
    if (spelling === "--") {
      start++;
      break;
    }
    if (!spelling?.startsWith("-") || spelling === "-") break;
    const long = spelling.startsWith("--");
    const equals = long ? spelling.indexOf("=") : -1;
    const options = long
      ? [equals === -1 ? spelling : spelling.slice(0, equals)]
      : Array.from(spelling.slice(1), (letter) => `-${letter}`);
    for (const [offset, option] of options.entries()) {
      const attached = long ? equals !== -1 : offset < options.length - 1;
      if (XARGS_FLAGS.has(option)) {
        if (long && attached) return [];
        continue;
      }
      const required = XARGS_REQUIRED.has(option);
      if (!required && !XARGS_OPTIONAL.has(option)) return [];
      const value = attached
        ? (typeof word === "string" ? word.slice(long ? equals + 1 : offset + 2) : null)
        : required ? words[++start] : (option === "-i" || option === "--replace" ? "{}" : undefined);
      if (required && value === undefined) return [];
      if (option === "-I" || option === "-i" || option === "--replace" || option === "-J") {
        input = typeof value === "string" && value.length > 0 ? { marker: value, wholeWord: option === "-J" } : undefined;
      }
      // GNU xargs retains replacement mode for the special case -n1.
      if (input && !input.wholeWord && (option === "-L" || option === "-l" || option === "--max-lines" ||
        ((option === "-n" || option === "--max-args") && value !== "1"))) input = undefined;
      break;
    }
  }
  if (words[start] == null) return [];
  const replacement = input && words.findIndex((word, index) => index > start && typeof word === "string" &&
    (input.wholeWord ? word === input.marker : word.includes(input.marker)));
  return [{ start, end: replacement === undefined || replacement < 0 ? words.length : replacement }];
}

/**
 * find parses tests and actions according to their operand counts, including
 * predicate operands that happen to spell an action.
 * @see https://man7.org/linux/man-pages/man1/find.1.html
 * @see https://man.freebsd.org/cgi/man.cgi?query=find&sektion=1
 */
const FIND_TEST_OPERANDS = new Set([
  "-amin", "-anewer", "-atime", "-Bmin", "-Bnewer", "-Btime", "-cmin", "-cnewer", "-ctime", "-context",
  "-files0-from", "-flags", "-fls", "-fprint", "-fprint0", "-fstype", "-gid", "-group", "-ilname", "-iname",
  "-inum", "-ipath", "-iregex", "-iwholename", "-level", "-links", "-lname", "-maxdepth", "-mindepth",
  "-mmin", "-mtime", "-name", "-newer", "-path", "-perm", "-printf", "-regex", "-regextype", "-samefile",
  "-size", "-type", "-uid", "-used", "-user", "-wholename", "-xattrname", "-xtype",
]);
const FIND_STANDALONE_TERMS = new Set([
  "!", "(", ")", ",", "-a", "-and", "-o", "-or", "-not", "-acl", "-daystart", "-delete", "-empty",
  "-executable", "-false", "-follow", "-ignore_readdir_race", "-ls", "-mount", "-noignore_readdir_race",
  "-nogroup", "-noleaf", "-nouser", "-nowarn", "-print", "-print0", "-prune", "-quit", "-readable", "-true",
  "-warn", "-writable", "-xattr", "-xdev",
]);
const FIND_EXEC_ACTIONS = new Set(["-exec", "-execdir", "-ok", "-okdir"]);
const FIND_GLOBAL_FLAGS = new Set(["-H", "-L", "-P", "-E", "-X", "-d", "-s", "-x", "--"]);

/** Global options precede the starting paths and the expression. */
function findExpressionStart(words: _ReplacementArgv): number {
  let index = 1;
  for (; index < words.length; index++) {
    const word = words[index];
    if (word === "-D" || word === "-f") {
      if (words[index + 1] == null || (word === "-D" && words[index + 1] === "help")) return words.length;
      index++;
    } else if (word === "-O" || (typeof word === "string" && /^-O[0-3]$/.test(word))) {
      if (word === "-O") index++;
    } else if (!FIND_GLOBAL_FLAGS.has(typeof word === "string" ? word : "")) {
      break;
    }
    if (word === "--") {
      index++;
      break;
    }
  }
  return index;
}

/** Each action consumes its own command through a literal semicolon or the final brace-plus pair. */
function findInvocations(words: _ReplacementArgv): readonly _BatchInvocation[] {
  const children: _BatchInvocation[] = [];
  let inExpression = false;
  let groups = 0;
  for (let index = findExpressionStart(words); index < words.length; index++) {
    const word = words[index];
    if (!inExpression && !(typeof word === "string" && (word.startsWith("-") || word === "(" || word === "!"))) continue;
    inExpression = true;
    if (typeof word !== "string") return [];
    if (word === "(") groups++;
    if (word === ")" && --groups < 0) return [];
    if (FIND_STANDALONE_TERMS.has(word)) continue;
    if (word === "-depth") {
      const depth = words[index + 1];
      if (typeof depth === "string" && /^[+-]?\d+$/.test(depth)) index++;
      continue;
    }
    if (FIND_TEST_OPERANDS.has(word) || /^-newer[aBcm][aBcmt]$/.test(word)) {
      if (++index >= words.length) return [];
      continue;
    }
    if (word === "-fprintf") {
      index += 2;
      if (index >= words.length) return [];
      continue;
    }
    if (!FIND_EXEC_ACTIONS.has(word)) return [];
    const start = index + 1;
    const exec = word === "-exec" || word === "-execdir";
    let placeholder = -1;
    let repeated = false;
    for (index = start; index < words.length; index++) {
      const argument = words[index];
      if (argument === ";" || (exec && argument === "+" && words[index - 1] === "{}")) break;
      if (typeof argument === "string" && argument.includes("{}")) {
        repeated ||= placeholder !== -1;
        if (placeholder === -1) placeholder = index;
      }
    }
    if (index === start || index >= words.length) return [];
    if (words[index] === "+" && (placeholder !== index - 1 || repeated)) return [];
    const end = placeholder < 0 ? index : placeholder;
    if (exec && end > start) children.push({ start, end, ...(word === "-execdir" ? { usesMatchedDirectory: true } : {}) });
  }
  return groups === 0 ? children : [];
}

/** Only explicit child commands contribute fixed prefixes. Input-dependent words stay outside them. @internal */
export function _batchInvocations(name: string, words: _ReplacementArgv): readonly _BatchInvocation[] {
  if (name === "xargs" || name === "gxargs") return xargsInvocation(words);
  if (name === "find" || name === "gfind") return findInvocations(words);
  return [];
}
