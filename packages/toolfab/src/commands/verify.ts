/**
 * `toolfab verify` — read-only integrity check of LIVE pins (contract §2's
 * producer side): one line per registry tool, prefixed OK / DRIFTED / MISSING
 * / draft / retired. Exit 0 when everything checks out, 1 when anything
 * drifted or is missing. Ported from `toolfab-approve.mjs --verify`,
 * byte-compatible output so callers (and the /toolfab:list wrapper) keep
 * working.
 */
import { existsSync } from "node:fs";
import { sha256OfFile } from "../lib/fsutil.js";
import { readRegistry, metadataText, type ToolEntry } from "../lib/registry.js";
import { resolveScope, type Scope } from "../lib/scope.js";

/** Integrity states distinguish never-approved and retired tools from missing or modified approved artifacts. @internal */
export type VerifyStatus = "OK" | "DRIFTED" | "MISSING" | "draft" | "retired";

/** A single observed tool result supplies both CLI output and inventory reporting. @internal */
export interface VerifyLine {
  status: VerifyStatus;
  name: string;
  path: string;
}

/** Compute one tool's live-pin verification status. Never throws.
 * @internal
 */
export function verifyTool(tool: ToolEntry | null | undefined, scope: Scope): VerifyLine {
  const name = metadataText(tool?.name ?? "(unnamed)");
  const rawToolPath = tool?.path ?? "(no path)";
  // A revoked tool is reported as its own status, distinct from "draft" — it
  // was live once and no longer is, which reads very differently from "not
  // yet approved". Neither state redirects or grants anything.
  if (tool?.status === "retired") {
    return { status: "retired", name, path: metadataText(rawToolPath) };
  }
  if (tool?.status !== "approved") {
    return { status: "draft", name, path: metadataText(rawToolPath) };
  }
  // A registry entry's `path` is untrusted input (the registry could be
  // tampered, or hand-edited incorrectly): re-validate it with the same
  // strict path validation used on the write side before ever resolving it
  // to a script file. An invalid path is never touched on disk — it is
  // reported as MISSING and fails the run.
  const path = scope.normalize(rawToolPath);
  if (!path) {
    return { status: "MISSING", name, path: metadataText(rawToolPath) };
  }
  const abs = scope.scriptAbs(path);
  if (!existsSync(abs)) {
    return { status: "MISSING", name, path };
  }
  let sha: string;
  try {
    sha = sha256OfFile(abs);
  } catch {
    return { status: "MISSING", name, path };
  }
  return sha === tool.approvedSha256 ? { status: "OK", name, path } : { status: "DRIFTED", name, path };
}

/** Stable status columns keep integrity output legible across all lifecycle states. */
const STATUS_PAD: Record<VerifyStatus, string> = {
  OK: "OK       ",
  DRIFTED: "DRIFTED  ",
  MISSING: "MISSING  ",
  draft: "draft    ",
  retired: "retired  ",
};

/** Verification can inspect one normalized path or the whole selected registry without mutation. @internal */
export interface VerifyOptions {
  rawPath?: string | undefined;
  userScope: boolean;
}

/** Check live artifact pins and signal missing or drifted approved files with a failing exit status. @internal */
export function runVerify({ rawPath, userScope }: VerifyOptions): number {
  const resolution = resolveScope(userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const scope = resolution.scope;

  const regPath = scope.regPath;
  if (!existsSync(regPath)) {
    process.stderr.write(`Error: no registry found at ${regPath}.\n`);
    return 1;
  }
  const registry = readRegistry(regPath);
  if (!registry) {
    process.stderr.write(`Error: ${regPath} is not a valid registry (malformed JSON or missing "tools" array).\n`);
    return 1;
  }

  let filterPath: string | null = null;
  if (rawPath) {
    filterPath = scope.normalize(rawPath);
    if (!filterPath) {
      process.stderr.write(`Error: invalid path "${rawPath}".\n`);
      return 1;
    }
  }

  const tools = filterPath ? registry.tools.filter((t) => t?.path === filterPath) : registry.tools;
  if (filterPath && tools.length === 0) {
    process.stderr.write(`Error: no registry entry found with path "${filterPath}".\n`);
    return 1;
  }

  let anyBad = false;
  for (const tool of tools) {
    const line = verifyTool(tool, scope);
    if (line.status === "DRIFTED" || line.status === "MISSING") anyBad = true;
    process.stdout.write(`${STATUS_PAD[line.status]}${line.name}\t${line.path}\n`);
  }

  return anyBad ? 1 : 0;
}
