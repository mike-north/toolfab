/** Source-module exports are inputs to reviewed internal analysis; the package exposes only its CLI. */
/**
 * Inherited invocation-matching debt: command-steering owns the rule schema
 * and matcher. This copy exists only to keep the extracted mining behavior
 * consistent with the extracted hook, not as an independent matching API.
 *
 * Effective-watchlist computation, ported from toolfab-check.mjs so the
 * analyze verb classifies commands with exactly the semantics the PreToolUse
 * hook enforces: shipped defaults, then the user config, then the project
 * config, applied broad→specific (registry-schema.md §config.json).
 */
import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { _readJsonOrNull, _isPlainObject } from "./registry.js";

/** Inherited config layers add and remove textual patterns; canonical rule ownership belongs to command-steering. */
interface WatchlistConfigLayer {
  watchlist?: {
    add?: unknown;
    remove?: unknown;
  };
}

/** The shipped watchlist defaults, injected at build time from the plugin's
 * watchlist-defaults.json (see packages/toolfab/scripts/build.ts). This is
 * the fallback that keeps a bare npm install (`npm i -g toolfab`,
 * no plugin directory anywhere nearby) working with the real shipped
 * defaults instead of silently starting from an empty watchlist. */
declare const __TOOLFAB_WATCHLIST_DEFAULTS__: string;

/** Use build-injected defaults when the npm executable has no adjacent plugin installation. */
function bundledDefaults(): unknown {
  try {
    return typeof __TOOLFAB_WATCHLIST_DEFAULTS__ === "string"
      ? (JSON.parse(__TOOLFAB_WATCHLIST_DEFAULTS__) as unknown)
      : null;
  } catch {
    return null;
  }
}

/**
 * Locate the shipped watchlist defaults. The CLI bundle lives at
 * `<plugin>/scripts/toolfab`, so the defaults sit at
 * `../skills/toolfab/references/watchlist-defaults.json` relative to the
 * executable; CLAUDE_PLUGIN_ROOT (set by the host when commands run) wins
 * when present.
 * @internal
 */
export function _defaultWatchlistPath(): string | null {
  const pluginRoot = process.env["CLAUDE_PLUGIN_ROOT"];
  const rel = ["skills", "toolfab", "references", "watchlist-defaults.json"];
  if (pluginRoot) return join(pluginRoot, ...rel);
  const argv1 = process.argv[1];
  if (!argv1) return null;
  try {
    return join(dirname(realpathSync(argv1)), "..", ...rel);
  } catch {
    return join(dirname(argv1), "..", ...rel);
  }
}

/** Where an effective watchlist pattern came from, so a report can say which file to edit. @internal */
export type _WatchlistSource = "shipped default" | "user config" | "project config";

/** One effective watchlist pattern with the layer that contributed it. @internal */
export interface _SourcedPattern {
  pattern: string;
  source: _WatchlistSource;
}

/** Apply one config layer's `remove` (verbatim match) then union in `add`. */
function applyWatchlistLayer(patterns: _SourcedPattern[], config: unknown, source: _WatchlistSource): _SourcedPattern[] {
  const layer = _isPlainObject(config) ? (config as WatchlistConfigLayer) : {};
  const remove = new Set(
    Array.isArray(layer.watchlist?.remove) ? layer.watchlist.remove.filter((p): p is string => typeof p === "string") : [],
  );
  const add = Array.isArray(layer.watchlist?.add)
    ? layer.watchlist.add.filter((p): p is string => typeof p === "string")
    : [];
  const kept = patterns.filter((p) => !remove.has(p.pattern));
  for (const pattern of add) {
    if (!kept.some((p) => p.pattern === pattern)) kept.push({ pattern, source });
  }
  return kept;
}

/** The effective watchlist with each pattern's source, defaults ± user ± project config.
 * Defaults resolution: the plugin's on-disk watchlist-defaults.json when one
 * is reachable (CLAUDE_PLUGIN_ROOT, or relative to the executable inside the
 * plugin), falling back to the copy bundled at build time — so a bare npm
 * install still classifies against the real shipped defaults.
 * @internal*/
export function _effectiveWatchlist(userConfigPath: string | null, projectConfigPath: string | null): _SourcedPattern[] {
  const defaultsPath = _defaultWatchlistPath();
  const defaults = (defaultsPath ? _readJsonOrNull(defaultsPath) : null) ?? bundledDefaults();
  const watchlist = _isPlainObject(defaults) ? defaults["watchlist"] : null;
  const defaultPatterns = Array.isArray(watchlist)
    ? watchlist
        .map((e: unknown) => (_isPlainObject(e) ? e["pattern"] : null))
        .filter((p): p is string => typeof p === "string")
    : [];
  let patterns: _SourcedPattern[] = [...new Set(defaultPatterns)].map((pattern) => ({
    pattern,
    source: "shipped default" as const,
  }));
  patterns = applyWatchlistLayer(patterns, userConfigPath ? _readJsonOrNull(userConfigPath) : null, "user config");
  patterns = applyWatchlistLayer(patterns, projectConfigPath ? _readJsonOrNull(projectConfigPath) : null, "project config");
  return patterns;
}

/** The effective watchlist pattern strings, defaults ± user ± project config. @internal*/
export function _effectiveWatchlistPatterns(userConfigPath: string | null, projectConfigPath: string): string[] {
  return _effectiveWatchlist(userConfigPath, projectConfigPath).map((p) => p.pattern);
}

/** Malformed user patterns contribute no match rather than breaking the caller's hook or report. @internal*/
export function _toRegExp(pattern: string, flags?: string): RegExp | null {
  try {
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}

/** A missing or unusable inherited matcher never produces a positive match. @internal*/
export function _safeTest(re: RegExp | null, s: string): boolean {
  if (!re) return false;
  try {
    return re.test(s);
  } catch {
    return false;
  }
}
