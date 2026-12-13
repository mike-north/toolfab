/** Documented runner options and the parsed argv boundaries at which they apply. */
import { _optionSpelling, type _RuntimeWord } from "./runtime-word.js";

/** A parsed shell argument supplies a literal, a template, or no usable evidence. */
type RunnerWord = string | _RuntimeWord | null;

/** A runner replaces its own words with the original positions it passes to the selected executable. @internal */
export interface _RunnerArgv {
  /** Indices in the launcher argv, beginning with the selected command and ordered as it receives them. */
  readonly indices: readonly number[];
  /** Binary name inferred from a registry spec when it differs from the operand's spelling. */
  readonly packageBin?: string;
}

/** A wrapper-table entry has an argv projection when its grammar differs from a simple utility wrapper. @internal */
export interface _PackageRunnerSpec {
  /** Executable names that use this runner grammar. */
  readonly names: readonly string[];
  /** Identify the child argv, if the runner has an explicit command to launch. */
  readonly project: (words: readonly (string | _RuntimeWord | null)[]) => _RunnerArgv | null;
}

/** Option arity before the first positional argument in a runner phase. */
interface PrefixOptions {
  readonly required?: readonly string[];
  readonly flags?: readonly string[];
  readonly attached?: RegExp;
  readonly stops: readonly string[];
  readonly shortClusters?: boolean;
  /** Bun skips a pre-command separator and still interprets subsequent options. */
  readonly skipSeparators?: boolean;
}

/** An option phase identifies the first operand and whether --package selected its installation source. */
interface PrefixOperands {
  readonly first: number;
  readonly explicitPackage: boolean;
}

/** These help flags end the runner's option phase by printing usage. */
const HELP = ["-h", "--help"];
/** pnpm prints version information without starting a subprocess. */
const PNPM_INFO = [...HELP, "-v", "--version"];

/**
 * pnpm 11.28.10 global and recursive flags from pnpm --help, help exec, and help dlx.
 * @see https://pnpm.io/cli/exec
 */
const PNPM: PrefixOptions = {
  required: ["-C", "--dir", "--store-dir", "--state-dir", "--env-file", "--npmrc-auth-file", "--userconfig",
    "--workspace-packages", "--registry", "--http-proxy", "--https-proxy", "--no-proxy", "--reporter", "--loglevel",
    "-F", "--filter", "--filter-prod", "--workspace-concurrency", "--test-pattern", "--changed-files-ignore-pattern"],
  flags: ["-r", "--recursive", "-w", "--workspace-root", "-c", "--shell-mode", "-y", "--yes", "-s", "--silent", "--color",
    "--no-color", "--ignore-workspace", "--no-progress", "--stream", "--aggregate-output", "--use-stderr",
    "--fail-if-no-match", "--no-fail-if-no-match", "--include-workspace-root", "--no-include-workspace-root",
    "--sort", "--no-sort", "--reverse", "--parallel"],
  attached: /^--(?:color|config\.[^=]+)=/,
  stops: PNPM_INFO,
  shortClusters: true,
};

/** dlx adds package selection and install-platform options to pnpm's shared flags. */
const PNPM_DLX: PrefixOptions = {
  ...PNPM,
  required: [...(PNPM.required ?? []), "--package", "--allow-build", "--cpu", "--os", "--libc"],
};

/** Yarn 4.19.0 exec/dlx only parse their own options before the named command. */
const YARN_EXEC: PrefixOptions = { stops: HELP };
const YARN_DLX: PrefixOptions = {
  required: ["-p", "--package"],
  flags: ["-q", "--quiet", "--no-quiet"],
  attached: /^--quiet=(?:true|false)$/,
  stops: HELP,
};

/**
 * Bun 1.4.5 bunx/bun x help, plus the registry, runtime and npm-compatibility spellings from its parser.
 * @see https://bun.com/docs/pm/bunx
 * @see https://github.com/oven-sh/bun/blob/bun-v1.4.5/src/runtime/cli/bunx_command.rs
 */
const BUN_X: PrefixOptions = {
  required: ["-p", "--package", "--cwd", "--env-file", "--minimum-release-age", "--min-release-age",
    "--registry", "--reg", "--config.registry", "--ca", "--cafile"],
  flags: ["-b", "--bun", "--no-install", "--no", "--no-yes", "--yes", "--yes=false", "-n", "--offline",
    "--use-system-ca", "--use-openssl-ca", "--use-bundled-ca", "--trust", "--ignore-scripts",
    "--ignore-scripts=true", "--ignore-scripts=false", "--verbose", "--silent", "-v", "--version", "--revision"],
  stops: HELP,
  skipSeparators: true,
};

/**
 * npm 11.21.3 config definitions supply CLI option arity, including options inherited by exec.
 * @see https://docs.npmjs.com/cli/v11/commands/npm-exec/
 * @see https://github.com/npm/cli/blob/v11.21.3/workspaces/config/lib/definitions/definitions.js
 */
const NPM_VALUES = new Set([
  "_auth", "access", "allow-directory", "allow-file", "allow-git", "allow-remote", "allow-scripts", "also",
  "audit-level", "auth-type", "before", "ca", "cache", "cache-max", "cache-min", "cafile", "call", "cert",
  "cidr", "cpu", "depth", "diff", "diff-dst-prefix", "diff-src-prefix", "diff-unified", "editor",
  "expect-result-count", "expires", "fetch-retries", "fetch-retry-factor", "fetch-retry-maxtimeout",
  "fetch-retry-mintimeout", "fetch-timeout", "git", "globalconfig", "heading", "https-proxy", "include",
  "init-author-email", "init-author-name", "init-author-url", "init-license", "init-module", "init-type",
  "init-version", "init.author.email", "init.author.name", "init.author.url", "init.license", "init.module",
  "init.version", "install-strategy", "key", "libc", "local-address", "location", "lockfile-version",
  "loglevel", "logs-dir", "logs-max", "maxsockets", "message", "min-release-age", "min-release-age-exclude",
  "name", "node-gyp", "node-options", "noproxy", "omit", "only", "orgs", "orgs-permission", "os", "otp",
  "pack-destination", "package", "packages", "packages-and-scopes-permission", "password", "prefix", "preid",
  "provenance-file", "proxy", "registry", "replace-registry-host", "save-prefix", "sbom-format", "sbom-type",
  "scope", "scopes", "script-shell", "searchexclude", "searchlimit", "searchopts", "searchstaleness", "shell",
  "tag", "tag-version-prefix", "token-description", "umask", "user-agent", "userconfig", "viewer", "which",
  "workspace",
]);
/** Boolean npm options consume a following word only for a recognized Boolean value. */
const NPM_BOOLEANS = new Set([
  "all", "allow-same-version", "allow-scripts-pending", "allow-scripts-pin", "audit", "bin-links", "browser",
  "bypass-2fa", "color", "commit-hooks", "dangerously-allow-all-scripts", "description", "dev",
  "diff-ignore-all-space", "diff-name-only", "diff-no-prefix", "diff-text", "dry-run", "engine-strict",
  "expect-results", "force", "foreground-scripts", "format-package-lock", "fund", "git-tag-version", "global",
  "global-style", "if-present", "ignore-scripts", "include-attestations", "include-staged",
  "include-workspace-root", "init-private", "install-links", "json", "legacy-bundling", "legacy-peer-deps",
  "link", "long", "offline", "omit-lockfile-registry-resolved", "optional", "package-lock", "package-lock-only",
  "packages-all", "parseable", "prefer-dedupe", "prefer-offline", "prefer-online", "production", "progress",
  "provenance", "read-only", "rebuild-bundle", "save", "save-bundle", "save-dev", "save-exact", "save-optional",
  "save-peer", "save-prod", "shrinkwrap", "sign-git-commit", "sign-git-tag", "strict-allow-scripts",
  "strict-peer-deps", "strict-ssl", "timing", "unicode", "update-notifier", "usage", "version", "versions",
  "workspaces", "workspaces-update", "yes",
]);

/** Aliases without a second element retain the canonical option's arity. */
const NPM_ALIASES = new Map<string, readonly string[]>([
  ["enjoy-by", ["before"]],
  ["d", ["loglevel","info"]],
  ["dd", ["loglevel","verbose"]],
  ["ddd", ["loglevel","silly"]],
  ["quiet", ["loglevel","warn"]],
  ["q", ["loglevel","warn"]],
  ["s", ["loglevel","silent"]],
  ["silent", ["loglevel","silent"]],
  ["verbose", ["loglevel","verbose"]],
  ["desc", ["description"]],
  ["help", ["usage"]],
  ["local", ["no-global"]],
  ["n", ["no-yes"]],
  ["no", ["no-yes"]],
  ["porcelain", ["parseable"]],
  ["readonly", ["read-only"]],
  ["reg", ["registry"]],
  ["iwr", ["include-workspace-root"]],
  ["ws", ["workspaces"]],
  ["a", ["all"]],
  ["c", ["call"]],
  ["f", ["force"]],
  ["g", ["global"]],
  ["L", ["location"]],
  ["l", ["long"]],
  ["m", ["message"]],
  ["p", ["parseable"]],
  ["C", ["prefix"]],
  ["S", ["save"]],
  ["B", ["save-bundle"]],
  ["D", ["save-dev"]],
  ["E", ["save-exact"]],
  ["O", ["save-optional"]],
  ["P", ["save-prod"]],
  ["?", ["usage"]],
  ["H", ["usage"]],
  ["h", ["usage"]],
  ["v", ["version"]],
  ["w", ["workspace"]],
  ["y", ["yes"]],
]);

/** npm accepts unambiguous long-option abbreviations through nopt. */
const NPM_NAMES = [...NPM_VALUES, ...NPM_BOOLEANS];
/** Active information switches prevent exec from launching its selected command. */
const NPM_INFO = new Set(["usage", "version", "versions"]);

/** An explicit package supplies installation input but leaves the binary operand intact. */
const PACKAGE_OPTION = new Set(["--package", "-p"]);

/** Read option spelling from parser evidence without evaluating a runtime operand. */
function runnerOption(word: RunnerWord | undefined): string | null {
  if (typeof word === "string") return word.startsWith("-") && word !== "-" ? word : null;
  const prefix = word?.fragments[0] ?? "";
  return prefix.startsWith("-") ? _optionSpelling(word) ?? prefix : null;
}

/** Follow GNU short clusters only in the runner grammars that accept them. */
function shortOptions(word: string, grammar: PrefixOptions): readonly string[] {
  if (!grammar.shortClusters || !/^-[^-][^=]+$/.test(word)) return [word];
  const options: string[] = [];
  for (let index = 1; index < word.length; index++) {
    const key = `-${word[index] ?? ""}`;
    if (grammar.required?.includes(key)) {
      const attached = word.slice(index + 1);
      options.push(attached ? `${key}=${attached}` : key);
      break;
    }
    options.push(key);
  }
  return options;
}

/** Read one option phase while leaving the command's arguments exactly where the runner left them. */
function prefixOperands(words: readonly RunnerWord[], start: number, grammar: PrefixOptions): PrefixOperands | null {
  let explicitPackage = false;
  for (let index = start; index < words.length; index++) {
    const word = words[index];
    if (word == null || word === "") return null;
    const option = runnerOption(word);
    if (option === null) return { first: index, explicitPackage };
    if (option === "--") {
      if (grammar.skipSeparators) continue;
      return { first: index + 1, explicitPackage };
    }
    let following = 0;
    for (const token of shortOptions(option, grammar)) {
      const [name = ""] = token.split("=", 1);
      if (grammar.stops.includes(name)) return null;
      if (grammar.attached?.test(token) || grammar.flags?.includes(token)) {
        if (grammar.skipSeparators && token === "--yes" && words[index + 1] === "false") following = 1;
        continue;
      }
      if (!grammar.required?.includes(name)) return null;
      explicitPackage ||= PACKAGE_OPTION.has(name);
      if (token === name) following = 1;
    }
    index += following;
    if (words[index] == null) return null;
  }
  return null;
}

/** A registry spec supplies the unscoped name for the synthesized invocation. */
function registryBin(word: RunnerWord | undefined): string | undefined {
  if (typeof word === "string") {
    return /^(?:@[a-z\d._-]+\/)?([a-z\d][a-z\d._-]*)(?:@[^\r\n]+)?$/i.exec(word)?.[1];
  }
  // A runtime version can follow a name that is already fully specified.
  return /^(?:@[a-z\d._-]+\/)?([a-z\d][a-z\d._-]*)@/i.exec(word?.fragments[0] ?? "")?.[1];
}

/** Use only command positions left by the runner. An explicit binary keeps its written name. */
function project(
  words: readonly RunnerWord[],
  indices: readonly number[],
  packageSpec: boolean,
): _RunnerArgv | null {
  const first = indices[0];
  if (first === undefined || words[first] == null || words[first] === "") return null;
  const packageBin = packageSpec ? registryBin(words[first]) : undefined;
  return packageBin === undefined || packageBin === words[first] ? { indices } : { indices, packageBin };
}

/** From the selected operand onward these runners pass arguments through without parsing them. */
function projectTail(words: readonly RunnerWord[], start: number, grammar: PrefixOptions, mode: "command" | "package" | "descriptor"): _RunnerArgv | null {
  const operands = prefixOperands(words, start, grammar);
  if (!operands) return null;
  const indices = words.slice(operands.first).map((_word, index) => operands.first + index);
  return project(words, indices, mode === "descriptor" || (mode === "package" && !operands.explicitPackage));
}

/** pnpm shares global options on either side of the explicit launch subcommand. */
function projectPnpm(words: readonly RunnerWord[]): _RunnerArgv | null {
  const outer = prefixOperands(words, 1, PNPM);
  if (!outer) return null;
  switch (words[outer.first]) {
    case "exec": return projectTail(words, outer.first + 1, PNPM, "command");
    case "dlx": return projectTail(words, outer.first + 1, PNPM_DLX, "package");
    default: return null;
  }
}

/** Yarn accepts its global --cwd only as the very first argument. */
function projectYarn(words: readonly RunnerWord[]): _RunnerArgv | null {
  const option = runnerOption(words[1]);
  const subcommand = option === "--cwd" ? 3 : option?.startsWith("--cwd=") ? 2 : 1;
  switch (words[subcommand]) {
    case "exec": return projectTail(words, subcommand + 1, YARN_EXEC, "command");
    case "dlx": return projectTail(words, subcommand + 1, YARN_DLX, "descriptor");
    default: return null;
  }
}

/** Bun selects x before processing its x options, with an optional leading delimiter. */
function projectBun(words: readonly RunnerWord[]): _RunnerArgv | null {
  const selector = words[1] === "--" ? 2 : 1;
  return words[selector] === "x" ? projectTail(words, selector + 1, BUN_X, "package") : null;
}

/** npm's config parser consumes long options, aliases and clusters differently from getopt. */
function npmOptionNames(name: string, npx: boolean): readonly (readonly string[])[] {
  if (npx && name === "p") return [["package"]];
  if (npx && name === "shell") return [["script-shell"]];
  if (npx && name === "no-install") return [["yes", "false"]];
  const alias = NPM_ALIASES.get(name);
  if (alias) return [alias];
  if (NPM_VALUES.has(name) || NPM_BOOLEANS.has(name) || name.startsWith("no-")) return [[name]];
  const shorts = Array.from(name, (letter) => NPM_ALIASES.get(letter));
  if (shorts.length > 1 && shorts.every((part) => part !== undefined)) return shorts;
  const matches = NPM_NAMES.filter((option) => option.startsWith(name));
  return [[matches.length === 1 ? matches[0] ?? name : name]];
}

/** A config option can remove an operand or prevent execution altogether. */
interface NpmOptions {
  readonly explicitPackage: boolean;
  readonly indices: readonly number[];
}

/**
 * npx stops reading options at the first positional argument. npm exec uses
 * npm's global parser, which consumes options even after the binary name
 * until its first double dash. Additional separators belong to the target.
 */
function npmOperands(words: readonly RunnerWord[], npx: boolean): NpmOptions | null {
  const indices: number[] = [];
  const controls = new Map<string, boolean>();
  let explicitPackage = false;
  for (let index = 1; index < words.length; index++) {
    const word = words[index];
    const option = runnerOption(word);
    if (option !== null && /^--+$/.test(option)) {
      for (let tail = index + 1; tail < words.length; tail++) indices.push(tail);
      break;
    }
    if (option === null) {
      indices.push(index);
      if (!npx) continue;
      for (let tail = index + 1; tail < words.length; tail++) indices.push(tail);
      break;
    }
    const spelling = option.replace(/^-+/, "");
    const equals = spelling.indexOf("=");
    const key = equals === -1 ? spelling : spelling.slice(0, equals);
    const attached = equals === -1 ? undefined : spelling.slice(equals + 1);
    const names = npmOptionNames(key, npx);
    for (const [position, [fullName = "", preset]] of names.entries()) {
      let name = fullName;
      let negated = false;
      while (name.startsWith("no-")) {
        negated = !negated;
        name = name.slice(3);
      }
      let value: RunnerWord | undefined = preset ?? (position === names.length - 1 ? attached : undefined);
      const next = words[index + 1];
      if (NPM_VALUES.has(name) && !negated) {
        if (value === undefined && next != null && next !== "--") value = words[++index];
        if (name === "call") controls.set(name, value !== "");
        if (name === "package" && value !== "") explicitPackage = true;
      } else {
        // nopt also permits an explicit separated Boolean value, and has
        // two mixed forms that can consume other values (color and browser).
        if (value === undefined && (next === "true" || next === "false" ||
          (name === "color" && next === "always") ||
          (name === "browser" && next != null && runnerOption(next) === null))) value = words[++index];
        if (NPM_INFO.has(name)) controls.set(name, negated ? value === "false" : value !== "false");
      }
    }
  }
  if ([...controls.values()].some(Boolean)) return null;
  return { explicitPackage, indices };
}

/** npm exec and its x alias share the same package syntax as npx. */
function projectNpm(words: readonly RunnerWord[], npx: boolean): _RunnerArgv | null {
  const operands = npmOperands(words, npx);
  if (!operands) return null;
  if (npx) return project(words, operands.indices, !operands.explicitPackage);
  const selector = words[operands.indices[0] ?? -1];
  if (selector !== "exec" && selector !== "x") return null;
  return project(words, operands.indices.slice(1), !operands.explicitPackage);
}

/** Package launchers share the wrapper table but supply their own downstream argv rules. @internal */
export const _PACKAGE_RUNNERS: readonly _PackageRunnerSpec[] = [
  { names: ["pnpm"], project: projectPnpm },
  { names: ["npm"], project: (words) => projectNpm(words, false) },
  { names: ["npx"], project: (words) => projectNpm(words, true) },
  { names: ["yarn"], project: projectYarn },
  { names: ["bun"], project: projectBun },
  { names: ["bunx"], project: (words) => projectTail(words, 1, BUN_X, "package") },
];
