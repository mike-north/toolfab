/** Source-module exports are inputs to reviewed internal analysis; the package exposes only its CLI. */
/**
 * Scope resolution for the toolfab CLI: the project/user duality defined by
 * the shared-contract table in
 * plugins/toolfab/skills/toolfab/references/registry-schema.md.
 *
 * Ported from plugins/toolfab/scripts/toolfab-approve.mjs — behavior is
 * intentionally identical (same validation rules, same error strings' intent)
 * so the vitest port of test-approve.sh passes against the CLI unchanged.
 */
import { realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";

/** Conservative safe character set for a project-relative path. Anything
 * outside this set (whitespace, `(`, `)`, `:`, shell metacharacters, …) is
 * rejected outright: such characters would corrupt the generated
 * `Bash(<path>:*)` rule string or fail to round-trip as a registry match. */
const SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;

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
 * under `<home>/.claude/toolfab/<prefix>/`.
 * @internal
 */
export function _normalizeUserScopedPath(rawPath: unknown, prefix: string): string | null {
  if (typeof rawPath !== "string") return null;
  // `./tools/x` names the same file as `tools/x` (the hook reads both), so
  // one leading `./` is dropped before the prefix is checked.
  const trimmed = rawPath.trim().replace(/^\.\//, "");
  if (!trimmed) return null;
  const candidate = trimmed.startsWith(`${prefix}/`) ? trimmed : `${prefix}/${trimmed}`;
  const normalized = _normalizePath(candidate);
  if (!normalized) return null;
  const segments = normalized.split("/");
  if (segments[0] !== prefix || segments.length < 2 || !segments[1]) return null;
  return normalized;
}

/** User live artifacts must stay within the inherited tools namespace.
 * @internal
 */
export function _normalizeUserPath(rawPath: unknown): string | null {
  return _normalizeUserScopedPath(rawPath, "tools");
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

/** Resolve the inherited host/project root precedence; an empty host override falls back to the current directory. @internal*/
export function _projectRoot(): string {
  return process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || process.cwd();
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
 * True if two paths name the same file on disk. Used to detect the
 * project-root-IS-home-directory conflation (issue #36). Prefers realpath so
 * a symlinked $HOME is still caught; if either path doesn't exist yet
 * (realpath throws), falls back to a plain resolved-path string comparison.

 * @internal*/
export function _sameFile(a: string, b: string): boolean {
  try {
    return realpathSync(a) === realpathSync(b);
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

/** User lifecycle metadata belongs under the renamed home registry only. @internal*/
export function _userRegistryPath(home: string): string {
  return join(home, ".claude", "toolfab", "registry.json");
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
  /** Absolute root the scope resolves against — the project root for
   * "project" scope, the home directory for "user" scope. Used by the
   * attest-it admission gate (project scope only, D-018). */
  root: string;
  normalize: (rawPath: unknown) => string | null;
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
 * "project" registry that is actually the user registry because the session's
 * project root IS the home directory (issue #36).

 * @internal*/
export function _resolveScope(userScope: boolean): _ScopeResolution {
  if (!userScope) {
    const root = _projectRoot();
    const regPath = _registryPathFor(root);
    const home = _resolveHome();
    if (home && _sameFile(regPath, _userRegistryPath(home))) {
      return {
        ok: false,
        error:
          `Error: this session's project root is the home directory, so the "project" registry ` +
          `(${regPath}) is actually the user-scope registry. Re-run with --user so paths resolve ` +
          `against ~/.claude/toolfab/ correctly.\n`,
      };
    }
    return {
      ok: true,
      scope: {
        kind: "project",
        root,
        normalize: _normalizePath,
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
  return {
    ok: true,
    scope: {
      kind: "user",
      root: home,
      normalize: _normalizeUserPath,
      normalizeStaged: _normalizeUserStagedPath,
      regPath: _userRegistryPath(home),
      settingsFile: _userSettingsPath(home),
      scriptAbs: (path) => resolve(home, ".claude", "toolfab", path),
      stagedAbs: (stagedPath) => resolve(home, ".claude", "toolfab", stagedPath),
      legacyRuleFor: (_path, scriptAbs) => `Bash(${scriptAbs}:*)`,
      displayPath: (_path, scriptAbs) => scriptAbs,
      invalidPathMessage: (rawPath) =>
        `Error: invalid tool "${rawPath}". Expected a bare tool name or "tools/<name>", with no ` +
        `".." segments, resolving under ~/.claude/toolfab/tools/. Nothing written.\n`,
      invalidStagedPathMessage: (rawPath) =>
        `Error: invalid staged tool "${rawPath}" in the registry entry. Expected "staging/<name>", ` +
        `with no ".." segments, resolving under ~/.claude/toolfab/staging/. Nothing written.\n`,
    },
  };
}
