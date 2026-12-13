/** Source-module exports are inputs to reviewed internal analysis; the package exposes only its CLI. */
/**
 * Scope resolution for the toolfab CLI: the project/user duality defined by
 * the shared-contract table in
 * plugins/toolfab/skills/toolfab/references/registry-schema.md.
 *
 * Project artifacts belong to a repository. User artifacts share one state
 * directory across host installations, while grants remain in host settings.
 */
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, posix, resolve, win32 } from "node:path";

/** Conservative safe character set for a project-relative path. Anything
 * outside this set (whitespace, `(`, `)`, `:`, shell metacharacters, …) is
 * rejected outright: such characters would corrupt the generated
 * `Bash(<path>:*)` rule string or fail to round-trip as a registry match. */
const SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;

/** The registry namespace for approved user tools, relative to the user state directory. @internal */
export const _USER_LIVE_DIR = "use-only-toolfab-to-run";

/** Locate user state independently of the host. Relative overrides cannot move state with the working directory. @internal */
export function _userStateDir(home: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string {
  const path = platform === "win32" ? win32 : posix;
  const xdg = env["XDG_CONFIG_HOME"];
  const qualified = (value: string): boolean => platform === "win32"
    ? /^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/.test(value)
    : path.isAbsolute(value);
  if (xdg && qualified(xdg)) return path.join(xdg, "toolfab");
  const appData = env["APPDATA"];
  if (platform === "win32" && appData && qualified(appData)) return path.join(appData, "toolfab");
  return path.join(home, ".config", "toolfab");
}

/**
 * Validate a project-relative path: reject absolute paths, `..`/`.` traversal
 * segments, backslashes, and any character outside a conservative safe set.
 * Normalize a leading `./`. Returns the normalized path, or null if invalid.
 * @internal
 */
export function _normalizePath(rawPath: unknown): string | null {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (trimmed.includes("\\")) return null;
  if (trimmed.startsWith("/")) return null;
  // Windows-style absolute (e.g. C:\) is already caught by the backslash
  // check above; still guard drive-letter-colon forms defensively.
  if (/^[A-Za-z]:/.test(trimmed)) return null;
  const stripped = trimmed.startsWith("./") ? trimmed.slice(2) : trimmed;
  if (!stripped || stripped.startsWith("/")) return null;
  if (!SAFE_PATH_CHARS.test(stripped)) return null;
  const segments = stripped.split("/");
  if (segments.some((seg) => seg === ".." || seg === "." || seg === "")) return null;
  return stripped;
}

/**
 * Accept either "<prefix>/<name>" or a bare "<name>" for a user-scope path,
 * normalize the bare form to "<prefix>/<name>", validate with the same strict
 * _normalizePath() used for project paths, and additionally require the first
 * path segment to be exactly `prefix` — so the result can only ever resolve
 * under the corresponding namespace in the user state directory.
 * @internal
 */
export function _normalizeUserScopedPath(rawPath: unknown, prefix: string): string | null {
  if (typeof rawPath !== "string") return null;
  // `./<prefix>/x` names the same file as `<prefix>/x`, so
  // one leading `./` is dropped before the prefix is checked.
  const trimmed = rawPath.trim().replace(/^\.\//, "");
  if (!trimmed || trimmed === prefix) return null;
  const candidate = trimmed.includes("/") ? trimmed : `${prefix}/${trimmed}`;
  const normalized = _normalizePath(candidate);
  if (!normalized) return null;
  const segments = normalized.split("/");
  if (segments[0] !== prefix || segments.length < 2 || !segments[1]) return null;
  return normalized;
}

/** User live artifacts resolve inside the live namespace of the selected state directory.
 * @internal
 */
export function _normalizeUserPath(rawPath: unknown): string | null {
  return _normalizeUserScopedPath(rawPath, _USER_LIVE_DIR);
}

/** Stored user paths must name the live namespace explicitly. Bare names are CLI argument shorthand. @internal */
export function _normalizeUserRegistryPath(rawPath: unknown): string | null {
  const path = _normalizePath(rawPath);
  return path?.startsWith(_USER_LIVE_DIR + "/") ? path : null;
}

/** User pending artifacts must stay within the staging namespace and remain distinct from live tools.
 * @internal
 */
export function _normalizeUserStagedPath(rawPath: unknown): string | null {
  return _normalizeUserScopedPath(rawPath, "staging");
}

/**
 * A project-scope entry's `staged.path` must resolve strictly under
 * `.claude/toolfab/staging/` (the mirrored sibling namespace, per
 * docs/toolfab/staged-live-split.md §Registry schema changes) — unlike the
 * live `path` field, which may be anywhere in the project.
 * @internal
 */
export function _normalizeStagedProjectPath(rawPath: unknown): string | null {
  const normalized = _normalizePath(rawPath);
  if (!normalized) return null;
  const segments = normalized.split("/");
  if (segments.length < 4 || !segments[3]) return null;
  if (segments[0] !== ".claude" || segments[1] !== "toolfab" || segments[2] !== "staging") return null;
  return normalized;
}

/** Find the nearest enclosing project, retaining the starting directory outside a project. @internal */
export function _findProjectRoot(start: string): string {
  const initial = resolve(start);
  for (let directory = initial; ; directory = dirname(directory)) {
    if (existsSync(join(directory, ".git")) || existsSync(join(directory, ".claude", "toolfab", "registry.json"))) return directory;
    if (dirname(directory) === directory) return initial;
  }
}

/** Resolve a host project binding or discover the nearest enclosing project. @internal*/
export function _projectRoot(): string {
  return _findProjectRoot(process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || process.cwd());
}

/**
 * Resolve the user's home directory defensively: `os.homedir()` can throw or
 * return an empty string in odd environments. The write side is fail-CLOSED,
 * so an unresolvable home directory is a hard error for `--user` invocations.

 * @internal*/
export function _resolveHome(): string | null {
  try {
    const home = homedir();
    return typeof home === "string" && home ? home : null;
  } catch {
    return null;
  }
}

/**
 * Detect project and user state reached through the same path or a link.
 * A lexical comparison also catches a shared location before the file exists.

 * @internal*/
export function _sameFile(a: string, b: string): boolean {
  try {
    const left = statSync(a);
    const right = statSync(b);
    return left.dev === right.dev && left.ino === right.ino;
  } catch {
    return resolve(a) === resolve(b);
  }
}

/** Project lifecycle metadata belongs under the renamed toolfab namespace only. @internal*/
export function _registryPathFor(root: string): string {
  return join(root, ".claude", "toolfab", "registry.json");
}

/** Project grants share the host's settings document; mutations must preserve unrelated settings.
 * @internal
 */
export function _settingsPathFor(root: string): string {
  return join(root, ".claude", "settings.json");
}

/** Resolve the user registry from the same state directory as its artifacts. @internal*/
export function _userRegistryPath(home: string): string {
  return join(_userStateDir(home, process.env, process.platform), "registry.json");
}

/** The historical user state path, also the project state path when working at home. @internal */
export function _legacyUserStateDir(home: string): string {
  return join(home, ".claude", "toolfab");
}

/** The old user live namespace is ambiguous only in the home project registry. @internal */
export function _isLegacyUserRegistryPath(path: unknown): boolean {
  return typeof path === "string" && path.trim().replace(/^\.\//, "").startsWith("tools/");
}

/** Retired user paths are invisible to name lookup in user state and in the home project. @internal */
export function _isQuarantinedRegistryPath(path: unknown, kind: "project" | "user", homeProject = false): boolean {
  return (kind === "user" || homeProject) && _isLegacyUserRegistryPath(path);
}

/**
 * Return the registry path used by the invocation hook, or null when the
 * entry cannot participate in replacement. Name lookup separately retains
 * malformed records so lifecycle commands can refuse their use.
 * @internal
 */
export function _hookRegistryPath(path: unknown, kind: "project" | "user", homeProject = false): string | null {
  if (_isQuarantinedRegistryPath(path, kind, homeProject)) return null;
  if (kind === "user") return _normalizeUserRegistryPath(path);
  return typeof path === "string" ? path : null;
}

/** User grants share the host's home settings document rather than a separate toolfab permission store.
 * @internal
 */
export function _userSettingsPath(home: string): string {
  return join(home, ".claude", "settings.json");
}

/** A scope descriptor shared by approve/verify/list so project and user
 * scope run through one implementation.
 * @internal*/
export interface _Scope {
  kind: "project" | "user";
  /** A project at home can share its registry's history with the retired user namespace. */
  homeProject: boolean;
  /** Absolute root the scope resolves against — the project root for
   * "project" scope, the home directory for "user" scope. Used by the
   * attest-it admission gate (project scope only, D-018). */
  root: string;
  /** Directory containing this scope's registry, configuration and staging area. User live paths are relative to this directory. */
  stateDir: string;
  normalize: (rawPath: unknown) => string | null;
  /** Validate stored live paths without applying command-line shorthand. */
  normalizeRegistered: (rawPath: unknown) => string | null;
  normalizeStaged: (rawPath: unknown) => string | null;
  regPath: string;
  settingsFile: string;
  scriptAbs: (path: string) => string;
  stagedAbs: (stagedPath: string) => string;
  /** The rule an older approve granted, naming the tool's own path; revoke
   * still removes it when the entry records no permissionRule. */
  legacyRuleFor: (path: string, scriptAbs: string) => string;
  displayPath: (path: string, scriptAbs: string) => string;
  invalidPathMessage: (rawPath: string) => string;
  invalidStagedPathMessage: (rawPath: string) => string;
}

/** A scope is either usable with explicit path/grant rules or carries a diagnostic; callers must not guess a root. @internal*/
export type _ScopeResolution = { ok: true; scope: _Scope } | { ok: false; error: string };

/**
 * Build the scope descriptor for project or user scope. Fail-closed on the
 * two hard cases: `--user` with an unresolvable home directory, and a
 * project registry that aliases the user registry through configuration or
 * symlinks. The same entries cannot safely be interpreted in both scopes.

 * @internal*/
export function _resolveScope(userScope: boolean): _ScopeResolution {
  if (!userScope) {
    const root = _projectRoot();
    const stateDir = join(root, ".claude", "toolfab");
    const regPath = _registryPathFor(root);
    const home = _resolveHome();
    const homeProject = home !== null && _sameFile(root, home);
    const normalize = (path: unknown) => homeProject && _isLegacyUserRegistryPath(path) ? null : _normalizePath(path);
    const userRegistry = home ? _userRegistryPath(home) : null;
    if (userRegistry && _sameFile(regPath, userRegistry)) {
      return {
        ok: false,
        error:
          `Error: the project registry (${regPath}) resolves to the user registry. Re-run with --user ` +
          `so paths resolve against the user state directory.\n`,
      };
    }
    return {
      ok: true,
      scope: {
        kind: "project",
        homeProject,
        root,
        stateDir,
        normalize,
        normalizeRegistered: normalize,
        normalizeStaged: _normalizeStagedProjectPath,
        regPath,
        settingsFile: _settingsPathFor(root),
        scriptAbs: (path) => join(root, path),
        stagedAbs: (stagedPath) => join(root, stagedPath),
        legacyRuleFor: (path) => `Bash(${path}:*)`,
        displayPath: (path) => path,
        invalidPathMessage: (rawPath) =>
          `Error: invalid path "${rawPath}". Paths must be project-relative, contain no ".." ` +
          `segments, and use forward slashes only. Nothing written.\n`,
        invalidStagedPathMessage: (rawPath) =>
          `Error: invalid staged.path "${rawPath}" in the registry entry. It must be project-` +
          `relative, under ".claude/toolfab/staging/", with no ".." segments. Nothing written.\n`,
      },
    };
  }
  const home = _resolveHome();
  if (!home) {
    return { ok: false, error: `Error: could not resolve the home directory for --user. Nothing written.\n` };
  }
  const stateDir = _userStateDir(home, process.env, process.platform);
  return {
    ok: true,
    scope: {
      kind: "user",
      homeProject: false,
      root: home,
      stateDir,
      normalize: _normalizeUserPath,
      normalizeRegistered: _normalizeUserRegistryPath,
      normalizeStaged: _normalizeUserStagedPath,
      regPath: join(stateDir, "registry.json"),
      settingsFile: _userSettingsPath(home),
      scriptAbs: (path) => resolve(stateDir, path),
      stagedAbs: (stagedPath) => resolve(stateDir, stagedPath),
      legacyRuleFor: (_path, scriptAbs) => `Bash(${scriptAbs}:*)`,
      displayPath: (_path, scriptAbs) => scriptAbs,
      invalidPathMessage: (rawPath) =>
        `Error: invalid tool "${rawPath}". Expected a bare tool name or "${_USER_LIVE_DIR}/<name>", with no ` +
        `".." segments, resolving under ${join(stateDir, _USER_LIVE_DIR)}. Nothing written.\n`,
      invalidStagedPathMessage: (rawPath) =>
        `Error: invalid staged tool "${rawPath}" in the registry entry. Expected "staging/<name>", ` +
        `with no ".." segments, resolving under ${join(stateDir, "staging")}. Nothing written.\n`,
    },
  };
}
