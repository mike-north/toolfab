/**
 * The history watchlist surfaces infrequent commands worth considering for
 * tool authoring. It classifies log entries for the analyze report only.
 */
import { _isPlainObject, _readJsonOrNull } from "./registry.js";

/** Built-in signals for broad API and infrastructure commands. Config removes patterns by exact text. */
const DEFAULT_PATTERNS = [
  String.raw`(^|[|&;( ])gh(_\w+)?\s+api\b`,
  String.raw`(^|[|&;( ])gh(_\w+)?\s+graphql\b`,
  String.raw`(^|[|&;( ])curl\b(?!.*(localhost|127\.0\.0\.1))`,
  String.raw`(^|[|&;( ])wget\b(?!.*(localhost|127\.0\.0\.1))`,
  String.raw`(^|[|&;( ])aws\s+`,
  String.raw`(^|[|&;( ])gcloud\s+`,
  String.raw`(^|[|&;( ])kubectl\s+`,
  String.raw`(^|[|&;( ])op\s+(read|item|document|get)\b`,
];

/** Read one optional config list without treating malformed values as patterns. */
function patternList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** A more specific layer can remove inherited patterns and then add its own. */
function applyLayer(patterns: Set<string>, path: string): void {
  const config = _readJsonOrNull(path);
  const watchlist = _isPlainObject(config) ? config["watchlist"] : null;
  if (!_isPlainObject(watchlist)) return;
  for (const pattern of patternList(watchlist["remove"])) patterns.delete(pattern);
  for (const pattern of patternList(watchlist["add"])) patterns.add(pattern);
}

/** Compile discovery hints in broad-to-specific order. Invalid patterns contribute no match. @internal */
export function _miningWatchlist(userConfigPath: string | null, projectConfigPath: string): RegExp[] {
  const patterns = new Set(DEFAULT_PATTERNS);
  if (userConfigPath !== null) applyLayer(patterns, userConfigPath);
  applyLayer(patterns, projectConfigPath);
  return [...patterns].flatMap((pattern) => {
    try {
      return [new RegExp(pattern, "m")];
    } catch {
      return [];
    }
  });
}
