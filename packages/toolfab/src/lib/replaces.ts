/**
 * Registry replacement declarations are word prefixes. Shell interpretation is
 * delegated to sh-ast and sh-analysis; only the declaration has its own grammar.
 */
import { basename, resolve } from "node:path";

import { DEFAULT_EMBEDDED_COMMAND_INTERPRETERS, DEFAULT_TRANSPARENT_WRAPPERS, enumerateCommands, resolveArgv0, type CommandSite, type WrapperSpec } from "sh-analysis";
import { ParseError, Pipe, PipeAll, parseSync, walk, type Node } from "sh-ast";

import { _LEGACY_WRAPPER_OPTIONS } from "./legacy-wrapper-options.js";
import { _hasInheritedDownloadExemption } from "./watch-defaults.js";
import { _executableRealpath } from "./invocation-path.js";

/** Augment sh-analysis's wrapper grammar with the inherited separate operands and BSD time's -l. */
const BASH_TRANSPARENT_WRAPPERS: readonly WrapperSpec[] = [
  ...DEFAULT_TRANSPARENT_WRAPPERS.map((wrapper) => {
    const { names, argFlags = [], unresolvableFlags = [], noArgFlags = [] } = wrapper;
    if (names.includes("sudo")) return { ...wrapper, argFlags: [...new Set([...argFlags, ..._LEGACY_WRAPPER_OPTIONS.sudo])] };
    if (names.includes("env")) {
      const inherited = _LEGACY_WRAPPER_OPTIONS.env.filter((flag) => !unresolvableFlags.includes(flag));
      return { ...wrapper, argFlags: [...new Set([...argFlags, ...inherited])] };
    }
    if (names.includes("time")) {
      return { ...wrapper, argFlags: [...new Set([...argFlags, ..._LEGACY_WRAPPER_OPTIONS.time])], noArgFlags: [...new Set([...noArgFlags, "-l"])] };
    }
    return wrapper;
  }),
  // Bash's builtin invokes its operand directly and has no executable-path alias.
  { names: ["builtin"], shellBuiltin: true },
];

/** File-running external interpreters can appear on PATH or as explicit executable paths. */
const SCRIPT_INTERPRETERS = new Set(["bash", "sh", "node"]);

/** Node eval and print take code, so subsequent words are data instead of a script path. */
const NODE_CODE_OPTION = /^(?:-[ep]|--(?:eval|print)(?:=|$))/;

/** Inherited Node options that consume a separate operand before a script file. */
const NODE_SCRIPT_OPTION_OPERANDS = new Set<string>(_LEGACY_WRAPPER_OPTIONS.node.filter((flag) => !NODE_CODE_OPTION.test(flag)));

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

/**
 * Approved invocations are governed by the tool's pin and the host's
 * normal permissions. Exempt the resolved CLI invocation or file itself,
 * without exempting an unrelated script with the same basename. Hooks can
 * inspect the identified file before deciding how to handle its invocation.
 * @internal
 */
export function _invokesApprovedTool<Tool extends { path: string; root: string; identity: unknown }>(
  argv: _ReplacementArgv,
  tools: readonly Tool[],
  cwd: string,
  inspectFile?: (tool: Tool) => void,
): boolean {
  const [executable, verb, name] = argv;
  if (!executable) return false;
  const leaf = basename(executable);
  if ((leaf === "toolfab" || leaf === "toolfab.mjs") && verb === "run" && typeof name === "string" &&
    tools.some((tool) => tool.identity === name)) return true;
  if (tools.length === 0) return false;
  const absolute = _executableRealpath(executable, cwd);
  if (absolute === null) return false;
  const tool = tools.find((candidate) => absolute === _executableRealpath(resolve(candidate.root, candidate.path), cwd));
  if (tool === undefined) return false;
  inspectFile?.(tool);
  return true;
}

/** A definition introduces its body to later calls. Its statements are deferred until a call. */
interface FunctionDefinition {
  kind: "definition";
  name: string | null;
  body: FunctionEvent[];
}

/** Subshells share the parent's starting bindings and discard their own changes on exit. */
type FunctionEvent = FunctionDefinition | { kind: "command"; site: CommandSite } | { kind: "subshell"; body: FunctionEvent[] };

/** Each stage of a pipeline has its own environment under Bash's default pipeline behavior. */
function startsSubshell(node: Node, parent: Node | undefined): boolean {
  switch (node.Type) {
    case "Subshell":
    case "CmdSubst":
    case "ProcSubst":
    case "CoprocClause":
      return true;
    case "Stmt":
      return node.Background ||
        (parent?.Type === "BinaryCmd" && (parent.Op === Pipe || parent.Op === PipeAll));
    default:
      return false;
  }
}

/** Use AST node identity to associate sh-analysis sites with their enclosing executable sequence. */
function functionEvents(root: Node, sites: readonly CommandSite[]): FunctionEvent[] {
  const byNode = new Map(sites.map((site) => [site.node, site]));
  const outer: FunctionEvent[] = [];
  const enclosing: FunctionEvent[][] = [];
  const nodes: { node: Node; enclosesEvents: boolean }[] = [];
  let events = outer;
  walk(root, (node) => {
    if (node !== null) {
      const subshell = startsSubshell(node, nodes.at(-1)?.node);
      nodes.push({ node, enclosesEvents: node.Type === "FuncDecl" || subshell });
      if (node.Type === "FuncDecl") {
        const name = node.Name?.Value;
        const body: FunctionEvent[] = [];
        events.push({ kind: "definition", name: typeof name === "string" ? name : null, body });
        enclosing.push(events);
        events = body;
      } else if (subshell) {
        const body: FunctionEvent[] = [];
        events.push({ kind: "subshell", body });
        enclosing.push(events);
        events = body;
      }
    } else {
      const finished = nodes.pop();
      if (finished?.enclosesEvents) events = enclosing.pop() ?? outer;
      else if (finished?.node.Type === "CallExpr") {
        // Commands needed for word expansion are visited before the call itself.
        const site = byNode.get(finished.node);
        if (site) events.push({ kind: "command", site });
      }
    }
    return true;
  });
  return outer;
}

/** Explicit body frames keep long chains of function calls off the JavaScript call stack. */
type PendingEvent = FunctionEvent | { kind: "enter" | "leave"; definition: FunctionDefinition } |
  { kind: "leave-subshell"; parent: FunctionScope };

/** Each shell owns its declarations and the body visits made with those declarations in force. */
interface FunctionScope {
  parent: FunctionScope | null;
  definitions: Map<string, Set<FunctionDefinition>>;
  visitedAt: Map<FunctionDefinition, number>;
  generation: number;
}

/** Start a shell with access to its parent's current definitions. */
function newFunctionScope(parent: FunctionScope | null): FunctionScope {
  return { parent, definitions: new Map(), visitedAt: new Map(), generation: 0 };
}

/** The nearest shell with a binding determines the possible definitions for this call. */
function visibleDefinitions(scope: FunctionScope, name: string): ReadonlySet<FunctionDefinition> | undefined {
  for (let current: FunctionScope | null = scope; current !== null; current = current.parent) {
    const definitions = current.definitions.get(name);
    if (definitions) return definitions;
  }
  return undefined;
}

/** A body runs in order before execution resumes in its caller. */
function scheduleBody(pending: PendingEvent[], body: FunctionEvent[]): void {
  for (let index = body.length - 1; index >= 0; index--) {
    const event = body[index];
    if (event) pending.push(event);
  }
}

/** Follow direct calls using only definitions encountered so far in the represented order. */
function reachableSites(root: Node, sites: readonly CommandSite[]): readonly CommandSite[] {
  if (!sites.some((site) => site.context.some((frame) => frame.kind === "function"))) {
    return sites;
  }
  const pending: PendingEvent[] = functionEvents(root, sites).reverse();
  const reached = new Set<CommandSite>();
  let scope = newFunctionScope(null);
  const active = new Set<FunctionDefinition>();
  // New declarations can make a later invocation of an already visited
  // body reach more sites. With the same declarations there is no new evidence.
  for (let event = pending.pop(); event; event = pending.pop()) {
    switch (event.kind) {
      case "subshell":
        pending.push({ kind: "leave-subshell", parent: scope });
        scope = newFunctionScope(scope);
        scheduleBody(pending, event.body);
        break;
      case "leave-subshell":
        scope = event.parent;
        break;
      case "definition": {
        if (event.name === null) break;
        const candidates = scope.definitions.get(event.name) ?? new Set<FunctionDefinition>();
        if (!candidates.has(event)) {
          candidates.add(event);
          scope.definitions.set(event.name, candidates);
          scope.generation++;
        }
        break;
      }
      case "command": {
        const { site } = event;
        reached.add(site);
        // A wrapped name is not a direct function call. In particular,
        // `command name` deliberately skips a function named `name`.
        if (!site.argv0.static) break;
        for (const definition of visibleDefinitions(scope, site.argv0.text) ?? []) {
          pending.push({ kind: "enter", definition });
        }
        break;
      }
      case "enter": {
        const { definition } = event;
        if (active.has(definition) || scope.visitedAt.get(definition) === scope.generation) break;
        active.add(definition);
        scope.visitedAt.set(definition, scope.generation);
        pending.push({ kind: "leave", definition });
        scheduleBody(pending, definition.body);
        break;
      }
      case "leave":
        active.delete(event.definition);
    }
  }
  return sites.filter((site) => reached.has(site));
}

/**
 * Record each Bash `time` spelling on the leading simple command it times.
 * The AST distinguishes the keyword from the standalone utility and keeps
 * later pipeline stages out of the keyword's argv prefix.
 */
function timingPrefixes(root: Node): ReadonlyMap<Node, readonly _ReplacementArgv[]> {
  const prefixes = new Map<Node, _ReplacementArgv[]>();
  walk(root, (node) => {
    if (node?.Type !== "TimeClause") return true;
    let timed = node;
    const words: string[] = [];
    for (;;) {
      words.push("time");
      if (timed.PosixFormat) words.push("-p");
      if (timed.Stmt?.Negated) words.push("!");
      let command = timed.Stmt?.Cmd;
      while (command?.Type === "BinaryCmd" && (command.Op === Pipe || command.Op === PipeAll)) {
        command = command.X?.Cmd;
      }
      if (command?.Type === "TimeClause") {
        timed = command;
        continue;
      }
      if (command?.Type === "CallExpr") {
        const existing = prefixes.get(command) ?? [];
        existing.push(words);
        prefixes.set(command, existing);
      }
      return true;
    }
  });
  return prefixes;
}

/**
 * Project a script invocation from the terminal interpreter's decoded words.
 * sh-analysis identifies outer wrappers and shell command-string mode. The
 * remaining legacy file forms start at the first operand after interpreter
 * options. Only that file's own argument tail participates in a replacement.
 */
function scriptArgv(argv: _ReplacementArgv, start: number, interpreter: string): _ReplacementArgv | undefined {
  const leaf = basename(interpreter);
  if (!SCRIPT_INTERPRETERS.has(leaf) && interpreter !== "source" && interpreter !== ".") return undefined;
  const shell = DEFAULT_EMBEDDED_COMMAND_INTERPRETERS.find((entry) => entry.names.includes(leaf));
  for (let index = start + 1; index < argv.length; index++) {
    const word = argv[index];
    if (!word || word === "-") return undefined;
    if (word === "--") {
      return argv[index + 1] && argv[index + 1] !== "-" ? argv.slice(index + 1) : undefined;
    }
    if (shell && (word.startsWith("-") || word.startsWith("+"))) {
      const longOperand = shell.operandLongOptions?.includes(word);
      if (shell.noOperandLongOptions?.includes(word) || (word.startsWith("--") && !longOperand)) continue;
      // Bash and sh take a separate word for each -o/-O or +o/+O in a
      // cluster. A long option can take a file that is not the script.
      const letters = word.slice(1).split("");
      const takesOperand = longOperand ? 1 : letters.filter((letter) => shell.operandOptions.includes(letter)).length;
      if (!longOperand && word.startsWith("-") && letters.includes("s")) return undefined;
      const operands = argv.slice(index + 1, index + 1 + takesOperand);
      if (operands.length !== takesOperand || operands.includes(null)) return undefined;
      index += takesOperand;
      continue;
    }
    // sh-analysis reports shell -c; Node's eval and print are also non-file modes.
    if (leaf === "node" && NODE_CODE_OPTION.test(word)) return undefined;
    if (!word.startsWith("-")) return argv.slice(index);
    if (leaf === "node" && NODE_SCRIPT_OPTION_OPERANDS.has(word)) {
      if (argv[index + 1] == null) return undefined;
      index++;
    }
  }
  return undefined;
}

/**
 * Resolve wrappers on AST-backed words. An empty env split adds no words, so
 * the remaining argv still describes the utility. Preserve the original
 * indices for matching wrapper prefixes as the operator wrote them.
 */
function resolveReplacementArgv0(site: CommandSite): ReturnType<typeof resolveArgv0> {
  let remaining = site;
  let originalIndices = site.argv.map((_word, index) => index);
  for (;;) {
    const resolution = resolveArgv0(remaining, { transparentWrappers: BASH_TRANSPARENT_WRAPPERS });
    const { chain, chainIndices, effective } = resolution;
    const flagIndex = chainIndices.at(-1);
    const wrapper = chain.at(-2);
    if (!effective.static && effective.reason === "embedded-command" &&
      wrapper?.static && /(^|\/)env$/.test(wrapper.text) && flagIndex !== undefined) {
      const flag = remaining.argv[flagIndex];
      const operand = remaining.argv[flagIndex + 1];
      const separate = flag?.static && (flag.text === "-S" || flag.text === "--split-string") && operand?.static && operand.text === "";
      const attached = flag?.static && flag.text === "--split-string=";
      if (separate || attached) {
        const end = flagIndex + (separate ? 2 : 1);
        const keep = (_value: unknown, index: number) => index < flagIndex || index >= end;
        originalIndices = originalIndices.filter(keep);
        remaining = {
          ...remaining,
          node: { ...remaining.node, Args: (remaining.node.Args ?? []).filter(keep) },
          argv: remaining.argv.filter(keep),
          ...(remaining.argvFacts ? { argvFacts: remaining.argvFacts.filter(keep) } : {}),
        };
        continue;
      }
    }
    return { ...resolution, chainIndices: chainIndices.map((index) => originalIndices[index] ?? index) };
  }
}

/** Project wrapper prefixes, omitting a whole site when its resolved invocation is excluded. @internal */
export function _replacementArgv(command: string, exclude?: (terminal: _ReplacementArgv) => boolean): readonly _ReplacementArgv[] {
  try {
    const dialect = "bash";
    const root = parseSync(command);
    const { commands } = enumerateCommands(root, { dialect });
    const timed = timingPrefixes(root);
    return reachableSites(root, commands).flatMap((site) => {
      const argv = site.argv.map((word) => word.static ? word.text : null);
      const { chain, chainIndices, effective } = resolveReplacementArgv0(site);
      const start = chainIndices.at(-1);
      const terminal = start !== undefined && effective.static ? argv.slice(start) : undefined;
      const script = start !== undefined && effective.static
        ? scriptArgv(argv, start, effective.text)
        : undefined;
      const execution = script ?? terminal;
      if (execution && (exclude?.(execution) || _hasInheritedDownloadExemption(execution))) return [];
      // An index can also point to a flag or operand where resolution stopped.
      // Only a known command starts an invocation, even if a later link is unknown.
      const invocations: _ReplacementArgv[] = chainIndices.flatMap((start, position) =>
        chain[position]?.static ? [argv.slice(start)] : [],
      );
      if (script) invocations.push(script);
      for (const prefix of timed.get(site.node) ?? []) invocations.push([...prefix, ...argv]);
      return invocations;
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
