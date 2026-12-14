/**
 * Registry types and readers for the toolfab CLI.
 *
 * Schema reference:
 * plugins/toolfab/skills/toolfab/references/registry-schema.md
 */
import { _readRegularFile } from "./read-regular.js";
import { _normalizePath } from "./scope.js";

/** A pending artifact is distinct from live approval; its advisory hash is never an approval pin.
 * @internal
 */
export interface _StagedDraft {
  path: string;
  sha256?: unknown;
  note?: unknown;
  since?: unknown;
  /** Proposed replacement prefixes; promotion installs them with the staged script. */
  replaces?: unknown;
}

/** Registry fields remain untrusted until consumed; optional display metadata must not erase independent path/status/pin evidence. @internal */
export interface _ToolEntry {
  name?: unknown;
  path?: unknown;
  purpose?: unknown;
  args?: unknown;
  /** Complete invocation illustrating typical use. */
  example?: unknown;
  scope?: unknown;
  /** Last published prefixes, retained as history after revocation. */
  replaces?: unknown;
  /** Existing redirect expressions remain active until the hook adopts replacement prefixes. */
  covers?: unknown;
  status?: unknown;
  /** The fixed identity of the approved tool, independent of mutable registry edits. */
  approvedName?: unknown;
  approvedSha256?: unknown;
  /** The exact execution grant recorded at approval. */
  permissionRule?: unknown;
  /** The interpreter `toolfab run` hands the verified bytes to; approve pins it from the reviewed shebang. */
  interpreter?: unknown;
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
    return JSON.parse(_readRegularFile(path).toString("utf8")) as unknown;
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
  return _parseRegistry(_readJsonOrNull(path));
}

/** Interpret a registry envelope independently of file access. @internal */
export function _parseRegistry(parsed: unknown): _Registry | null {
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

/** A staged list overrides the previous declaration; revisions may inherit it and older drafts stored it at the top level. @internal */
export function _pendingReplaces(entry: _ToolEntry, staged: _StagedDraft): unknown {
  return staged.replaces === undefined ? entry.replaces : staged.replaces;
}

/** Preserve JSON-to-text rendering when possible; malformed object coercion must not erase unrelated observations. @internal */
export function _metadataText(value: unknown): string {
  try { return String(value); } catch { return ""; }
}

/**
 * Where a lifecycle command finds the entry for a tool path it has already
 * normalized. Operators edit registries by hand, so an entry may spell the
 * same path differently (`./scripts/x`, or `./use-only-toolfab-to-run/x` in the user scope);
 * the hook and its messages accept those forms, so lookups do too. Only the
 * spelling is forgiven: an entry matches when its own path, normalized
 * without any scope prefix, equals `path`, so a personal entry written as a
 * bare `x` (which the hook ignores) is not activated as `use-only-toolfab-to-run/x`. A path
 * with no directory (`x`) only matches an entry spelled exactly so: its rule
 * `Bash(x:*)` would also allow whatever `x` is on PATH, so an entry written
 * as `./x` must never be found, rewritten and granted under that name.
 * More than one matching entry is ambiguous, even when one is spelled
 * exactly, and the caller refuses rather than guess which tool to grant or
 * revoke: the hook would keep reading the other one.
 * @internal
 */
export function _findToolEntry(
  tools: readonly (_ToolEntry | null)[],
  path: string,
): { index: number; ambiguous: boolean } {
  const byNormalForm = path.includes("/");
  const matches: number[] = [];
  tools.forEach((t, i) => {
    if (!t) return;
    if (t.path === path || (byNormalForm && _normalizePath(t.path) === path)) matches.push(i);
  });
  const [only] = matches;
  if (matches.length === 1 && only !== undefined) return { index: only, ambiguous: false };
  return { index: -1, ambiguous: matches.length > 1 };
}

/** The refusal for a path that more than one hand-edited entry spells. @internal */
export function _ambiguousEntryMessage(path: string): string {
  return (
    `Error: more than one registry entry has a path that names "${path}". ` +
    `Edit the registry so exactly one entry names it. Nothing written.\n`
  );
}
