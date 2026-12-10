/**
 * Registry replacement declarations are word prefixes. Shell interpretation is
 * delegated to sh-ast and sh-analysis; only the declaration has its own grammar.
 */
import { DEFAULT_EMBEDDED_COMMAND_INTERPRETERS, DEFAULT_TRANSPARENT_WRAPPERS, enumerateCommands, resolveArgv0, type CommandSite } from "sh-analysis";
import { ParseError, Pipe, PipeAll, parseSync, walk, type Node } from "sh-ast";

/** Bash's `builtin` takes the command directly and has no executable-path alias. */
const BASH_TRANSPARENT_WRAPPERS = [
  ...DEFAULT_TRANSPARENT_WRAPPERS,
  { names: ["builtin"], shellBuiltin: true },
] as const;

/** The inherited executable projection treated these bare names as script entry points. */
const SCRIPT_INTERPRETERS = new Set(["bash", "sh", "source", ".", "node"]);

/** These inherited Node options consume a separate operand before the script, unless attached with `=`. */
const NODE_SCRIPT_OPTION_OPERANDS = new Set(["-r", "--require", "--import", "--loader", "--env-file"]);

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
 * Project a script invocation from the terminal interpreter's decoded words.
 * sh-analysis identifies outer wrappers and shell command-string mode. The
 * remaining legacy file forms start at the first operand after interpreter
 * options. Only that file's own argument tail participates in a replacement.
 */
function scriptArgv(argv: _ReplacementArgv, start: number, interpreter: string): _ReplacementArgv | undefined {
  const shell = DEFAULT_EMBEDDED_COMMAND_INTERPRETERS.find((entry) => entry.names.includes(interpreter));
  for (let index = start + 1; index < argv.length; index++) {
    const word = argv[index];
    if (!word || word === "-") return undefined;
    if (word === "--") {
      return argv[index + 1] && argv[index + 1] !== "-" ? argv.slice(index + 1) : undefined;
    }
    if (shell?.noOperandLongOptions?.includes(word)) continue;
    // Stdin mode leaves the rest as data. Shell option operands were outside
    // the inherited file forms, so never use such an operand as a filename.
    if (shell && (shell.operandLongOptions?.includes(word) || /^-[^-]*[sOo]/.test(word) || word.startsWith("+"))) {
      return undefined;
    }
    // sh-analysis reports shell -c; Node's eval and print are also non-file modes.
    if (interpreter === "node" && /^(?:-[ep]|--(?:eval|print)(?:=|$))/.test(word)) return undefined;
    if (!word.startsWith("-")) return argv.slice(index);
    if (interpreter === "node" && NODE_SCRIPT_OPTION_OPERANDS.has(word)) {
      if (argv[index + 1] == null) return undefined;
      index++;
    }
  }
  return undefined;
}

/** Shell facts identify command positions and terminal interpreter invocations. @internal */
export function _replacementArgv(command: string): readonly _ReplacementArgv[] {
  try {
    const dialect = "bash";
    const root = parseSync(command);
    const { commands } = enumerateCommands(root, { dialect });
    return reachableSites(root, commands).flatMap((site) => {
      const argv = site.argv.map((word) => word.static ? word.text : null);
      const { chain, chainIndices, effective } = resolveArgv0(site, { transparentWrappers: BASH_TRANSPARENT_WRAPPERS });
      // An index can also point to a flag or operand where resolution stopped.
      // Only a known command starts an invocation, even if a later link is unknown.
      const invocations = chainIndices.flatMap((start, position) =>
        chain[position]?.static ? [argv.slice(start)] : [],
      );
      const start = chainIndices.at(-1);
      if (start !== undefined && effective.static && SCRIPT_INTERPRETERS.has(effective.text)) {
        const script = scriptArgv(argv, start, effective.text);
        if (script) return [...invocations, script];
      }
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
