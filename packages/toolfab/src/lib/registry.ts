/**
 * Registry types and readers for the toolfab CLI.
 *
 * Schema reference:
 * plugins/toolfab/skills/toolfab/references/registry-schema.md
 */
import { readFileSync } from "node:fs";

/** A pending artifact is distinct from live approval; its advisory hash is never an approval pin.
 * @internal
 */
export interface _StagedDraft {
  path: string;
  sha256?: unknown;
  note?: unknown;
  since?: unknown;
}

/** Registry fields remain untrusted until consumed; optional display metadata must not erase independent path/status/pin evidence. @internal */
export interface _ToolEntry {
  name?: unknown;
  path?: unknown;
  purpose?: unknown;
  args?: unknown;
  scope?: unknown;
  /** Preserve inherited records verbatim; mining consumes string covers only, while hooks also accept objects. */
  covers?: unknown;
  status?: unknown;
  approvedSha256?: unknown;
  permissionRule?: unknown;
  staged?: unknown;
  [key: string]: unknown;
}

/** The tool list is required; unrelated metadata survives lifecycle writes. @internal */
export interface _Registry {
  version?: unknown;
  /** Empty slots are retained during lifecycle writes; consumers skip them when selecting tools. */
  tools: (_ToolEntry | null)[];
  [key: string]: unknown;
}

/** Optional registry/config reads return unknown data and leave failure policy to their consumers. @internal */
export function _readJsonOrNull(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}

/** Narrow JSON records without accepting arrays as named-field metadata. @internal */
export function _isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Read the registry envelope and record entries without validating optional metadata.
 * Individual consumers establish path, status, pin and staged-path meaning; a
 * malformed display field must not erase other entries or integrity evidence.
 * Callers decide whether null is a hard error (approve/verify: fail closed)
 * or a reportable condition (list: surface a parse error for the scope).

 * @internal
 */
export function _readRegistry(path: string): _Registry | null {
  const parsed = _readJsonOrNull(path);
  if (!_isPlainObject(parsed) || !Array.isArray(parsed["tools"])) return null;
  const tools: unknown[] = parsed['tools'];
  if (!tools.every((tool): tool is _ToolEntry | null => tool === null || _isPlainObject(tool))) return null;
  return { ...parsed, tools };
}

/** Staged-path consumers establish the path they need without rejecting unrelated optional draft metadata. @internal */
export function _readStagedDraft(value: unknown): _StagedDraft | null {
  if (!_isPlainObject(value) || typeof value['path'] !== 'string') return null;
  return { ...value, path: value['path'] };
}

/** Preserve legacy JSON-to-text rendering after callers choose their existing nullish or truthy fallback. @internal */
export function _metadataText(value: unknown): string {
  return String(value);
}

/**
 * Where a lifecycle command finds the entry for a tool path it has already
 * normalized. Operators edit registries by hand, so an entry may spell the
 * same path differently (`./scripts/x`, or a bare `<name>` in the user
 * scope); the hook and its messages accept those forms, so lookups do too.
 * An entry written exactly as given wins; otherwise the one entry whose path
 * normalizes to it. More than one such entry is ambiguous, and the caller
 * refuses rather than guess which tool to grant or revoke.
 * @internal
 */
export function _findToolEntry(
  tools: readonly (_ToolEntry | null)[],
  path: string,
  normalize: (rawPath: unknown) => string | null,
): { index: number; ambiguous: boolean } {
  const exact = tools.findIndex((t) => t?.path === path);
  if (exact !== -1) return { index: exact, ambiguous: false };
  const matches: number[] = [];
  tools.forEach((t, i) => {
    if (t && normalize(t.path) === path) matches.push(i);
  });
  const [only] = matches;
  if (matches.length === 1 && only !== undefined) return { index: only, ambiguous: false };
  return { index: -1, ambiguous: matches.length > 1 };
}

/** The refusal for a path that more than one hand-edited entry spells. @internal */
export function _ambiguousEntryMessage(path: string): string {
  return (
    `Error: more than one registry entry has a path that normalizes to "${path}". ` +
    `Edit the registry so exactly one entry names it. Nothing written.\n`
  );
}
