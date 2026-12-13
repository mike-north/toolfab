/**
 * Registry replacement declarations are word prefixes. Shell interpretation is
 * delegated to sh-ast and sh-analysis; only the declaration has its own grammar.
 */
import { realpathSync } from "node:fs";
import { basename, delimiter, isAbsolute, resolve } from "node:path";

import { DEFAULT_TRANSPARENT_WRAPPERS, enumerateCommands, resolveArgv0, type CommandSite, type WrapperSpec } from "sh-analysis";
import { ParseError, Pipe, PipeAll, parseSync, walk, type Node } from "sh-ast";

import { _executableRealpath } from "./invocation-path.js";
import { _optionSpelling, _projectRuntimeWord, type _RuntimeWord } from "./runtime-word.js";
import { _TOOL_NAME } from "./run-rule.js";

/** Wrappers whose ordinary command operand can be represented by a contiguous argv suffix. */
const WRAPPERS: readonly WrapperSpec[] = [
  ...DEFAULT_TRANSPARENT_WRAPPERS.filter(({ names }) =>
    names.some((name) => name === "env" || name === "command" || name === "nice" || name === "nohup")),
  { names: ["builtin"], shellBuiltin: true },
  { names: ["time"], noArgFlags: ["-p"] },
  { names: ["sudo"], argFlags: ["-u"] },
];

/** A declared spelling and the argv positions it constrains. @internal */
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

/**
 * A literal word carries its decoded value. A runtime word occupies one
 * position even when the shell could expand it to several fields. Null
 * means the analyzer supplied no usable observation for the word.
 * @internal
 */
export type _ReplacementArgv = readonly (string | _RuntimeWord | null)[];

/**
 * Approved invocations are governed by the tool's pin and the host's
 * normal permissions. Exempt the resolved CLI invocation or file itself,
 * without exempting an unrelated script with the same basename. Hooks can
 * inspect the identified file before deciding how to handle its invocation.
 * @internal
 */
export function _invokesApprovedTool<Tool extends { path: string; root: string }>(
  argv: readonly (string | null)[],
  tools: readonly Tool[],
  cwd: string | null,
  inspectFile?: (tool: Tool) => void,
): boolean {
  const [executable, verb, name] = argv;
  if (!executable) return false;
  const leaf = basename(executable);
  if ((leaf === "toolfab" || leaf === "toolfab.mjs") && verb === "run" && typeof name === "string" &&
    _TOOL_NAME.test(name)) return true;
  if (tools.length === 0) return false;
  // An unknown directory can make any relative spelling (including a PATH
  // alias) resolve to a pinned file. Do not redirect on an uncertain identity.
  if (cwd === null && !isAbsolute(executable) && (executable.includes("/") ||
    (process.env["PATH"] ?? "").split(delimiter).some((part) => !isAbsolute(part)))) return true;
  const directory = cwd ?? "/";
  const absolute = _executableRealpath(executable, directory);
  const tool = tools.find((candidate) => {
    const path = resolve(candidate.root, candidate.path);
    return absolute === null
      ? executable.includes("/") && resolve(directory, executable) === path
      : absolute === _executableRealpath(path, directory);
  });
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
 * Resolve wrappers on AST-backed words. A runtime assignment with a fixed
 * name can stand in for the original word while the resolver finds argv0.
 * Original words remain the only values used for prefix matching.
 */
function resolveWrapperChain(site: CommandSite, words: _ReplacementArgv): ReturnType<typeof resolveArgv0> {
  for (;;) {
    const resolution = resolveArgv0(site, { transparentWrappers: WRAPPERS });
    const { chain, chainIndices, effective } = resolution;
    const index = chainIndices.at(-1);
    const wrapper = chain.at(-2);
    const facts = site.argvFacts;
    if (effective.static || index === undefined || !wrapper?.static || !facts) return resolution;
    const word = words[index];
    if (!word || typeof word === "string") return resolution;
    const env = wrapper.text === "env" || (wrapper.text.startsWith("/") && basename(wrapper.text) === "env");
    const assignment = env ? /^[^=]+=/.exec(word.fragments[0] ?? "")?.[0] : undefined;
    const operand = _optionSpelling(word) ?? assignment;
    if (operand == null) return resolution;
    const standIn = { static: true, text: operand } as const;
    const trial = {
      ...site,
      argv: site.argv.map((value, position) => position === index ? standIn : value),
      argvFacts: facts.map((value, position) => position === index ? { ...value, resolution: standIn } : value),
    };
    const observed = resolveArgv0(trial, { transparentWrappers: WRAPPERS });
    if (!observed.chainIndices.includes(index)) {
      site = trial;
      continue;
    }
    return isCommandWord(observed.effective) ? resolution : observed;
  }
}

/** Ignore markers where sh-analysis stopped at syntax that cannot name a command. */
function isCommandWord(word: ReturnType<typeof resolveArgv0>["effective"] | undefined): boolean {
  if (!word) return false;
  return word.static || (word.reason !== "embedded-command" && word.reason !== "unknown-flag" && word.reason !== "ambiguous-assignment");
}

/** A simple curl or wget invocation with one literal loopback destination. */
function simpleLoopbackDownload([file, ...args]: _ReplacementArgv): boolean {
  if (typeof file !== "string") return false;
  const executable = basename(file);
  if (executable !== "curl" && executable !== "wget") return false;
  // These switches take no operands. Leave other options to their own grammar
  // so a URL in option data cannot exempt a transfer to a different host.
  const switches = executable === "curl" ? /^-[fsSLIiv46qN]+$/ : /^(?:-[qv46]+|-nv)$/;
  const urls = args.filter((arg) => typeof arg !== "string" || !switches.test(arg));
  const url = urls[0];
  return urls.length === 1 && typeof url === "string" &&
    /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?(?:[/?#][^\s]*)?$/.test(url);
}

/** Project executed argv prefixes while keeping pinned invocations exempt. @internal */
export function _replacementArgv(command: string, exclude?: (terminal: readonly (string | null)[], directory: string | null) => boolean, cwd = process.cwd()): readonly _ReplacementArgv[] {
  try {
    const root = parseSync(command);
    const { commands } = enumerateCommands(root, { dialect: "bash" });
    const timed = timingPrefixes(root);
    // Nested shell scopes and dynamic operands prevent a reliable directory
    // identity; a simple literal cd can be resolved using the filesystem.
    let directory: string | null = cwd;
    return reachableSites(root, commands).flatMap((site) => {
      const words = site.argv.map((word, index) => word.static
        ? word.text
        : _projectRuntimeWord(site.node.Args?.[index], site.argvFacts?.[index]));
      const { chain, chainIndices, effective } = resolveWrapperChain(site, words);
      if (site.argv0.static && site.argv0.text === "cd") {
        const target = words[1];
        if (directory !== null && words.length === 2 && typeof target === "string" &&
          !target.startsWith("-") && site.context.every((frame) => frame.kind === "and" || frame.kind === "or")) {
          try { directory = realpathSync.native(resolve(directory, target)); } catch { directory = null; }
        } else directory = null;
      }
      const start = chainIndices.at(-1);
      if (start !== undefined && effective.static) {
        const terminal = words.slice(start);
        const literal = terminal.map((word) => typeof word === "string" ? word : null);
        if (exclude?.(literal, directory) || simpleLoopbackDownload(terminal)) return [];
      }
      const invocations = chainIndices.flatMap((offset, index) => isCommandWord(chain[index]) ? [words.slice(offset)] : []);
      return [...invocations, ...(timed.get(site.node) ?? []).map((prefix) => [...prefix, ...words])];
    });
  } catch (error) {
    // Invalid shell source supplies no facts. Let the caller handle an
    // unavailable parser according to its own failure policy.
    if (error instanceof ParseError) return [];
    throw error;
  }
}

/** Match a known word against the fixed fragments around arbitrary holes. */
function matchesLiteral(fragments: readonly string[], word: string): boolean {
  if (!word || /\s/.test(word)) return false;
  const first = fragments[0] ?? "";
  const last = fragments.at(-1) ?? "";
  if (!word.startsWith(first) || !word.endsWith(last)) return false;
  let cursor = first.length;
  const end = word.length - last.length;
  for (const fragment of fragments.slice(1, -1)) {
    const index = word.indexOf(fragment, cursor);
    if (index < 0) return false;
    cursor = index + fragment.length;
  }
  return cursor <= end;
}

/** Test whether a declaration and the observed argument can describe the same word. */
function matchesWord(pattern: string, argument: _ReplacementArgv[number] | undefined): boolean {
  if (argument == null) return false;
  if (!pattern.includes("*")) return typeof argument === "string" ? pattern === argument : matchesLiteral(argument.fragments, pattern);
  const declared = pattern.split("*");
  if (typeof argument === "string") return matchesLiteral(declared, argument);

  // Both sides have arbitrary holes. Once their anchored ends agree, a
  // common word can fit the interior fragments from both sides in order.
  if (argument.fragments.some((fragment) => /\s/.test(fragment))) return false;
  const declaredStart = declared[0] ?? "";
  const declaredEnd = declared.at(-1) ?? "";
  const actualStart = argument.fragments[0] ?? "";
  const actualEnd = argument.fragments.at(-1) ?? "";
  return (declaredStart.startsWith(actualStart) || actualStart.startsWith(declaredStart)) &&
    (declaredEnd.endsWith(actualEnd) || actualEnd.endsWith(declaredEnd));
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
