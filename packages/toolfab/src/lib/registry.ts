/**
 * Registry types and readers for the toolfab CLI.
 *
 * Schema reference:
 * plugins/toolfab/skills/toolfab/references/registry-schema.md
 */
import { readFileSync } from "node:fs";

/** A pending artifact is distinct from live approval; its advisory hash is never an approval pin. */
interface StagedDraft {
  path: string;
  sha256?: string;
  note?: string;
  since?: string;
}

/** Registry metadata describes the extracted local lifecycle; it is not the founding Git commit-pin contract. @internal */
export interface ToolEntry {
  name?: string;
  path?: string;
  purpose?: string;
  args?: string;
  scope?: string;
  /** Preserve inherited records verbatim; mining consumes string covers only, while hooks also accept objects. */
  covers?: unknown[];
  status?: string;
  approvedSha256?: string;
  permissionRule?: string;
  staged?: StagedDraft;
  [key: string]: unknown;
}

/** The tool list is required; unrelated metadata survives lifecycle writes. @internal */
export interface Registry {
  version?: number;
  tools: ToolEntry[];
  [key: string]: unknown;
}

/** Optional registry/config reads return unknown data and leave failure policy to their consumers. @internal */
export function readJsonOrNull(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}

/** Narrow JSON records without accepting arrays as named-field metadata. @internal */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Read a registry file leniently: returns the parsed registry when it has the
 * expected shape, or null when the file is missing/unparseable/wrong-shaped.
 * Callers decide whether null is a hard error (approve/verify: fail closed)
 * or a reportable condition (list: surface a parse error for the scope).
 */
export function readRegistry(path: string): Registry | null {
  const parsed = readJsonOrNull(path);
  if (!isPlainObject(parsed) || !Array.isArray(parsed["tools"])) return null;
  const tools: unknown[] = parsed['tools'];
  if (!tools.every(isToolEntry)) return null;
  return { ...parsed, tools };
}

/** Narrow only the optional fields consumed by the inherited CLI; retain unknown registry metadata. */
function isToolEntry(value: unknown): value is ToolEntry {
 if (!isPlainObject(value)) return false;
 for (const key of ['name','path','purpose','args','scope','status','approvedSha256','permissionRule']) {
  if (value[key] !== undefined && typeof value[key] !== 'string') return false;
 }
 const covers: unknown = value['covers'];
 if (covers !== undefined && !Array.isArray(covers)) return false;
 const staged=value['staged'];
 return staged === undefined || (isPlainObject(staged) && typeof staged['path'] === 'string' && ['sha256','note','since'].every(key => staged[key] === undefined || typeof staged[key] === 'string'));
}
