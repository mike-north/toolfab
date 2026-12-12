/**
 * Registry replacement declarations are word prefixes. Shell interpretation is
 * delegated to sh-ast and sh-analysis; only the declaration has its own grammar.
 */
import { basename, relative, resolve } from "node:path";

import { DEFAULT_EMBEDDED_COMMAND_INTERPRETERS, DEFAULT_TRANSPARENT_WRAPPERS, enumerateCommands, resolveArgv0, type CommandSite, type WrapperSpec } from "sh-analysis";
import { ParseError, Pipe, PipeAll, parseSync, walk, type Node } from "sh-ast";

import { _LEGACY_WRAPPER_OPTIONS } from "./legacy-wrapper-options.js";
import { _NODE_NON_SCRIPT_MODE, _NODE_SCRIPT_OPTION_OPERANDS } from "./node-script-options.js";
import { _hasInheritedDownloadExemption } from "./download-exemption.js";
import { _executableRealpath, _scriptRealpath } from "./invocation-path.js";
import { _PACKAGE_RUNNERS } from "./package-runners.js";
import { _optionSpelling, _projectRuntimeWord, type _RuntimeWord } from "./runtime-word.js";

/** Homebrew ships these modeled utilities under a GNU `g`-prefixed name. */
const HOMEBREW_GNU_WRAPPERS = new Set(["env", "nice", "nohup", "time", "timeout"]);

/** macOS time(1) documents -o with a file operand and these four operand-free flags. */
const BSD_TIME_FLAGS = { values: ["-o"], withoutValues: ["-a", "-h", "-l", "-p"] } as const;

/**
 * Sudo's execution modes accept a command after these options. Listing can
 * inspect a named command and editing takes paths, so neither forwards argv.
 * The optional preserve-env list attaches with `=` and consumes no next word.
 * @see https://github.com/sudo-project/sudo/blob/v1.9.17p2/src/parse_args.c
 */
const SUDO_WRAPPER: WrapperSpec = {
  names: ["sudo"],
  assignmentOperands: "sudo",
  argFlags: ["-a", "-C", "-c", "-D", "-g", "-h", "-p", "-R", "-r", "-T", "-t", "-U", "-u",
    "--auth-type", "--close-from", "--login-class", "--chdir", "--group", "--host", "--prompt", "--chroot",
    "--role", "--command-timeout", "--type", "--other-user", "--user"],
  noArgFlags: ["-A", "-B", "-b", "-E", "-H", "-i", "-k", "-N", "-n", "-P", "-S", "-s",
    "--askpass", "--bell", "--background", "--preserve-env", "--set-home", "--login", "--reset-timestamp",
    "--no-update", "--non-interactive", "--preserve-groups", "--stdin", "--shell"],
  noArgFlagPattern: /^--preserve-env=/,
  stopsChainFlags: ["-e", "-K", "-l", "-V", "-v", "--edit", "--help", "--remove-timestamp", "--list", "--version", "--validate"],
};

/** Selective runners reshape argv, while transparent wrappers use the shared resolver's operand rules. */
type ReplacementWrapperSpec = WrapperSpec & { readonly project?: (typeof _PACKAGE_RUNNERS)[number]["project"] };

/** Add the inherited wrapper grammar, including standalone time's BSD and GNU forms. */
const BASH_TRANSPARENT_WRAPPERS: readonly ReplacementWrapperSpec[] = [
  ...DEFAULT_TRANSPARENT_WRAPPERS.map((wrapper) => {
    const { names, argFlags = [], unresolvableFlags = [], noArgFlags = [] } = wrapper;
    const aliases = names.filter((name) => HOMEBREW_GNU_WRAPPERS.has(name)).map((name) => `g${name}`);
    const withAliases = aliases.length ? { ...wrapper, names: [...names, ...aliases] } : wrapper;
    if (names.includes("sudo")) return SUDO_WRAPPER;
    if (names.includes("env")) {
      const inherited = _LEGACY_WRAPPER_OPTIONS.env.filter((flag) => !unresolvableFlags.includes(flag));
      return { ...withAliases, argFlags: [...new Set([...argFlags, ...inherited, "-P"])] };
    }
    if (names.includes("time")) {
      return {
        ...withAliases,
        argFlags: [...new Set([...argFlags, ..._LEGACY_WRAPPER_OPTIONS.time, ...BSD_TIME_FLAGS.values])],
        noArgFlags: [...new Set([...noArgFlags, ...BSD_TIME_FLAGS.withoutValues, "-v", "--append", "-q", "--quiet"])],
        stopsChainFlags: ["--help", "-V", "--version"],
      };
    }
    return withAliases;
  }),
  // Bash's builtin invokes its operand directly and has no executable-path alias.
  { names: ["builtin"], shellBuiltin: true },
  ..._PACKAGE_RUNNERS,
];

/** The sh-analysis table accepts only wrappers that forward a contiguous tail. */
const DIRECT_WRAPPERS = BASH_TRANSPARENT_WRAPPERS.filter(({ project }) => project === undefined);

/** File-running external interpreters can appear on PATH or as explicit executable paths. */
const SCRIPT_INTERPRETERS = new Set(["bash", "sh", "zsh", "ksh", "ksh93", "dash", "node"]);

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
export function _invokesApprovedTool<Tool extends { path: string; root: string; identity: unknown }>(
  argv: readonly (string | null)[],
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

/** File operands either introduce one script's arguments or name independent test files. */
interface FileOperands {
  readonly first: number;
  readonly independent: boolean;
}

/**
 * Project file operands from the terminal interpreter's decoded words.
 * sh-analysis identifies outer wrappers and shell command-string mode. The
 * remaining legacy file forms start at the first operand after interpreter
 * options. Only that file's own argument tail participates in a replacement.
 */
function scriptOperands(words: _ReplacementArgv, interpreter: string): FileOperands | undefined {
  const leaf = basename(interpreter);
  if (!SCRIPT_INTERPRETERS.has(leaf) && interpreter !== "source" && interpreter !== ".") return undefined;
  const shell = DEFAULT_EMBEDDED_COMMAND_INTERPRETERS.find((entry) => entry.names.includes(leaf));
  let scanningShellOptions = true;
  let debugging = false;
  let testRunner = false;
  // Syntax-only mode can be enabled and disabled by successive shell options.
  let noexec = false;
  // Once the option grammar assigns a word to an operand, its value does
  // not determine where scanning resumes. Keep one position per word.
  const operand = (first: number): FileOperands | undefined =>
    !noexec && words[first] != null && words[first] !== "-" ? { first, independent: testRunner } : undefined;
  for (let index = 1; index < words.length; index++) {
    const argument = words[index];
    if (!scanningShellOptions) return operand(index);
    // A runtime word can occupy the first file slot even when the path starts
    // with an expansion. An anchored option prefix belongs to the option scan.
    if (argument && typeof argument !== "string") {
      const prefix = argument.fragments[0] ?? "";
      if (!prefix.startsWith("-") && (!shell || !prefix.startsWith("+"))) return operand(index);
    }
    const word = _optionSpelling(argument);
    if (!word || word === "-") return undefined;
    if (leaf === "node") {
      if (word === "inspect" && !debugging && !testRunner) {
        debugging = true;
        continue;
      }
      // Interactive inspector attach targets do not name a script to run.
      if (debugging && (word === "-p" || /^[^:]+:\d+$/.test(word) || /^--probe(?:=|$)/.test(word))) return undefined;
      if (!debugging && (word === "--test" || word === "--no-test")) testRunner = word === "--test";
    }
    if (word === "--") {
      // Node still dispatches its literal inspect subcommand after the CLI separator.
      if (leaf === "node" && !debugging && !testRunner && words[index + 1] === "inspect") {
        debugging = true;
        index++;
        continue;
      }
      return operand(index + 1);
    }
    if (shell && (word.startsWith("-") || word.startsWith("+"))) {
      if (word === "--help" || word === "--version") return undefined;
      if (leaf === "bash" && (word === "--dump-strings" || word === "--dump-po-strings")) return undefined;
      if (leaf === "zsh") {
        if (word === "--noexec" || word === "--no-exec") noexec = true;
        if (word === "--exec") noexec = false;
      }
      if (shell.optionTerminatorWords?.includes(word)) {
        scanningShellOptions = false;
        continue;
      }
      if (shell.operandLongOptions?.includes(word)) {
        if (words[++index] == null) return undefined;
        continue;
      }
      if (shell.noOperandLongOptions?.includes(word) || word.startsWith("--")) continue;
      // The shell grammar distinguishes a separate operand from one attached
      // to the rest of a cluster, for example Bash -o errexit and ksh -oerrexit.
      const letters = word.slice(1).split("");
      const enabled = word.startsWith("-");
      for (const [position, letter] of letters.entries()) {
        if (letter === "c" && (enabled || shell.plusCSelectsCommand === true)) return undefined;
        if (enabled && (letter === "s" || (leaf === "bash" && letter === "D"))) return undefined;
        if (letter === "n") noexec = enabled;
        if (shell.optionTerminatorLetters?.includes(letter)) scanningShellOptions = false;
        if (!shell.operandOptions.includes(letter)) continue;
        if (shell.operandAttachment === "rest-of-cluster" && position + 1 < letters.length) {
          if (letter === "o" && word.slice(position + 2) === "noexec") noexec = enabled;
          break;
        }
        const next = _optionSpelling(words[index + 1]);
        if (shell.optionalOperandOptions?.includes(letter) && next && /^[+-]/.test(next)) continue;
        if (words[++index] == null) return undefined;
        if (letter === "o" && next === "noexec") noexec = enabled;
      }
      continue;
    }
    // sh-analysis reports shell -c; Node's eval and print are also non-file modes.
    if (leaf === "node" && _NODE_NON_SCRIPT_MODE.test(word)) return undefined;
    if (!word.startsWith("-")) return operand(index);
    if (leaf === "node" && _NODE_SCRIPT_OPTION_OPERANDS.has(word)) {
      if (words[++index] == null) return undefined;
    }
  }
  return undefined;
}

/** A resolver view must keep each argv resolution aligned with its parser node and facts. */
function selectArgv(site: CommandSite, keep: (_word: unknown, index: number) => boolean): CommandSite {
  return {
    ...site,
    node: { ...site.node, Args: (site.node.Args ?? []).filter(keep) },
    argv: site.argv.filter(keep),
    ...(site.argvFacts ? { argvFacts: site.argvFacts.filter(keep) } : {}),
  };
}

/**
 * Resolve wrappers on AST-backed words. An empty env split adds no words.
 * An env assignment with a fixed name contributes only its identity to the
 * wrapper resolver. Preserve original arguments and indices for matching.
 */
function resolveWrapperChain(
  site: CommandSite,
  words: _ReplacementArgv,
  wrappers: readonly WrapperSpec[],
): ReturnType<typeof resolveArgv0> {
  let remaining = site;
  let originalIndices = site.argv.map((_word, index) => index);
  for (;;) {
    const resolution = resolveArgv0(remaining, { transparentWrappers: wrappers });
    const { chain, chainIndices, effective } = resolution;
    const flagIndex = chainIndices.at(-1);
    const wrapper = chain.at(-2);
    if (effective.static || !wrapper?.static || flagIndex === undefined) {
      return { ...resolution, chainIndices: chainIndices.map((index) => originalIndices[index] ?? index) };
    }
    const wrapperName = basename(wrapper.text);
    const spec = wrappers.find(({ names, shellBuiltin }) =>
      names.includes(wrapper.text) || (shellBuiltin !== true && wrapper.text.startsWith("/") && names.includes(wrapperName)));
    if (spec?.assignmentOperands === "env" && effective.reason === "embedded-command") {
      const flag = remaining.argv[flagIndex];
      const operand = remaining.argv[flagIndex + 1];
      const separate = flag?.static && (flag.text === "-S" || flag.text === "--split-string") && operand?.static && operand.text === "";
      const attached = flag?.static && flag.text === "--split-string=";
      if (separate || attached) {
        const end = flagIndex + (separate ? 2 : 1);
        const keep = (_value: unknown, index: number) => index < flagIndex || index >= end;
        originalIndices = originalIndices.filter(keep);
        remaining = selectArgv(remaining, keep);
        continue;
      }
    }
    const original = originalIndices[flagIndex];
    const word = original === undefined ? null : words[original];
    const argvFacts = remaining.argvFacts;
    if (word && typeof word !== "string" && spec && argvFacts) {
      const assignment = spec.assignmentOperands === undefined ? undefined : /^[A-Za-z_][A-Za-z0-9_]*=/.exec(word.fragments[0] ?? "")?.[0];
      const prefix = word.fragments[0] ?? "";
      const positional = (spec.positionalOperandsBeforeCommand ?? 0) > 0
        ? (prefix.startsWith("-") ? `${prefix}\uE000` : "0")
        : null;
      const operand = _optionSpelling(word) ?? assignment ?? positional;
      if (operand !== null) {
        const standIn = { static: true, text: operand } as const;
        const trial = {
          ...remaining,
          argv: remaining.argv.map((value, index) => index === flagIndex ? standIn : value),
          argvFacts: argvFacts.map((facts, index) => index === flagIndex ? { ...facts, resolution: standIn } : facts),
        };
        // Let sh-analysis decide whether its grammar consumed the word.
        // Never turn the stand-in into a reported executable or selector.
        const observed = resolveArgv0(trial, { transparentWrappers: wrappers });
        if (!observed.chainIndices.includes(flagIndex)) {
          remaining = trial;
          continue;
        }
        // A fixed option spelling can also establish why resolution stops.
        // Keep that reason so the runtime word cannot match as a command.
        if (observed.chainIndices.at(-1) === flagIndex && !isCommandWord(observed.effective)) {
          return { ...observed, chainIndices: observed.chainIndices.map((index) => originalIndices[index] ?? index) };
        }
      }
    }
    return { ...resolution, chainIndices: chainIndices.map((index) => originalIndices[index] ?? index) };
  }
}

/** Ignore markers where sh-analysis stopped at syntax that cannot name a command. */
function isCommandWord(word: ReturnType<typeof resolveArgv0>["effective"] | undefined): boolean {
  if (!word) return false;
  return word.static || (word.reason !== "embedded-command" && word.reason !== "unknown-flag" && word.reason !== "ambiguous-assignment");
}

/** A chain retains wrapper prefixes and the terminal argv used for interpreter or exemption rules. */
interface InvocationChain {
  readonly invocations: _ReplacementArgv[];
  readonly terminal?: _ReplacementArgv;
}

/** Retain parser facts when a launcher replaces a registry package spec with its binary name. */
function runnerSite(site: CommandSite, keep: (_word: unknown, index: number) => boolean, packageBin: string | undefined): CommandSite {
  const selected = selectArgv(site, keep);
  if (packageBin === undefined) return selected;
  const argv0 = { static: true, text: packageBin } as const;
  return {
    ...selected,
    argv0,
    argv: selected.argv.map((word, index) => index === 0 ? argv0 : word),
    ...(selected.argvFacts ? {
      argvFacts: selected.argvFacts.map((facts, index) => index === 0 ? { ...facts, resolution: argv0 } : facts),
    } : {}),
  };
}

/** Feed each runner's remaining argv into the same wrapper and interpreter matching path. */
function resolveInvocationChain(site: CommandSite, words: _ReplacementArgv): InvocationChain {
  const invocations: _ReplacementArgv[] = [];
  for (;;) {
    const { chain, chainIndices, effective } = resolveWrapperChain(site, words, DIRECT_WRAPPERS);
    for (const [position, start] of chainIndices.entries()) {
      if (isCommandWord(chain[position])) invocations.push(words.slice(start));
    }
    const start = chainIndices.at(-1);
    if (start === undefined || !effective.static) return { invocations };
    const terminal = words.slice(start);
    const name = effective.text.startsWith("/") ? basename(effective.text) : effective.text;
    const wrapper = BASH_TRANSPARENT_WRAPPERS.find(({ names, project }) => project && names.includes(name));
    const projected = wrapper?.project?.(terminal);
    if (!projected) return { invocations, terminal };
    const retained = new Set(projected.indices.map((index) => start + index));
    const keep = (_word: unknown, index: number) => retained.has(index);
    site = runnerSite(site, keep, projected.packageBin);
    const forwarded = words.filter(keep);
    if (projected.packageBin !== undefined) forwarded[0] = projected.packageBin;
    words = forwarded;
  }
}

/** Only literal words can identify a pinned executable for an exemption. */
function literalArgv(words: _ReplacementArgv): readonly (string | null)[] {
  return words.map((word) => typeof word === "string" ? word : null);
}

/** Both ordinary files and Node test operands use the same matching, canonical paths and exemptions. */
function fileInvocations(
  argv: _ReplacementArgv,
  interpreter: string,
  cwd: string,
  exclude?: (terminal: readonly (string | null)[]) => boolean,
): readonly _ReplacementArgv[] {
  const [operand, ...tail] = argv;
  if (operand == null) return [];
  const scriptPath = typeof operand === "string" ? _scriptRealpath(operand, cwd, interpreter) : null;
  const execution = [scriptPath, ...tail];
  if (exclude?.(literalArgv(execution)) || _hasInheritedDownloadExemption(execution)) return [];
  if (!scriptPath) return [argv];
  const local = relative(_executableRealpath(resolve(cwd), cwd) ?? cwd, scriptPath);
  const spellings = new Set([scriptPath, local]);
  if (!local.startsWith("../")) spellings.add(`./${local}`);
  if (typeof operand === "string") spellings.delete(operand);
  return [argv, ...[...spellings].map((word) => [word, ...tail])];
}

/** Project wrapper prefixes and explicit interpreter operands while keeping approved invocations exempt. @internal */
export function _replacementArgv(command: string, cwd: string, exclude?: (terminal: readonly (string | null)[]) => boolean): readonly _ReplacementArgv[] {
  try {
    const dialect = "bash";
    const root = parseSync(command);
    const { commands } = enumerateCommands(root, { dialect });
    const timed = timingPrefixes(root);
    return reachableSites(root, commands).flatMap((site) => {
      const words = site.argv.map((word, index) => word.static
        ? word.text
        : _projectRuntimeWord(site.node.Args?.[index], site.argvFacts?.[index]));
      const { invocations, terminal } = resolveInvocationChain(site, words);
      const executable = terminal?.[0];
      if (terminal && typeof executable === "string") {
        const operands = scriptOperands(terminal, executable);
        if (operands) {
          const files = terminal.slice(operands.first);
          const requests = operands.independent ? files.map((file) => [file]) : [files];
          const scripts = requests.flatMap((argv) => fileInvocations(argv, executable, cwd, exclude));
          if (scripts.length === 0) return [];
          for (const script of scripts) invocations.push(script);
        } else if (exclude?.(literalArgv(terminal)) || _hasInheritedDownloadExemption(terminal)) {
          return [];
        }
      }
      for (const prefix of timed.get(site.node) ?? []) invocations.push([...prefix, ...words]);
      return invocations;
    });
  } catch (error) {
    // Invalid shell source supplies no invocation facts. Surface parser
    // infrastructure failures to the caller's own error policy.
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
