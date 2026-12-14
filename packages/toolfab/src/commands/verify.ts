/**
 * `toolfab verify` checks live pins and identifies legacy approvals with
 * missing replacements. It reports one line per registry tool and fails
 * when a live file is missing or drifted. Migration notices are advisory.
 */
import { existsSync } from "node:fs";
import { _inspectionReason } from "../lib/read-regular.js";
import { _sha256OfFile } from "../lib/fsutil.js";
import { _resolveLifecycleTarget } from "../lib/lifecycle-target.js";
import { _readRegistry, _metadataText, type _ToolEntry } from "../lib/registry.js";
import { _replacementMigrationProblem } from "../lib/replacement-migration.js";
import { _registeredToolName } from "../lib/run-rule.js";
import { _isLegacyUserRegistryPath, _resolveScope, type _Scope } from "../lib/scope.js";

/** Integrity states distinguish never-approved and retired tools from missing or modified approved artifacts. @internal */
export type _VerifyStatus = "OK" | "DRIFTED" | "MISSING" | "UNINSPECTED" | "RENAMED" | "draft" | "retired";

/** A single observed tool result supplies both CLI output and inventory reporting. @internal */
export interface _VerifyLine {
  status: _VerifyStatus;
  name: string;
  path: string;
  reason?: string;
}

/** Compute one tool's live-pin verification status. Never throws.
 * @internal
 */
export function _verifyTool(tool: _ToolEntry | null | undefined, scope: _Scope): _VerifyLine {
  const name = _metadataText((tool ? _registeredToolName(tool) : null) ?? "(unnamed)");
  const rawToolPath = tool?.path ?? "(no path)";
  // A revoked tool is reported as its own status, distinct from "draft" — it
  // was live once and no longer is, which reads very differently from "not
  // yet approved". Neither state redirects or grants anything.
  if (tool?.status === "retired") {
    return { status: "retired", name, path: _metadataText(rawToolPath) };
  }
  if (tool?.status !== "approved") {
    return { status: "draft", name, path: _metadataText(rawToolPath) };
  }
  // A registry entry's `path` is untrusted input (the registry could be
  // tampered, or hand-edited incorrectly): re-validate it with the same
  // strict path validation used on the write side before ever resolving it
  // to a script file. An invalid path is never touched on disk — it is
  // reported as MISSING and fails the run.
  const path = scope.normalizeRegistered(rawToolPath);
  if (!path) {
    return { status: "MISSING", name: _metadataText(tool.name ?? "(unnamed)"), path: _metadataText(rawToolPath) };
  }
  if (typeof tool.name === "string" && tool.name !== name) return { status: "RENAMED", name, path };
  const abs = scope.scriptAbs(path);
  let sha: string;
  try {
    sha = _sha256OfFile(abs);
  } catch (error: unknown) {
    const reason = _inspectionReason(error);
    return reason === "ENOENT" ? { status: "MISSING", name, path } : { status: "UNINSPECTED", name, path, reason };
  }
  return sha === tool.approvedSha256 ? { status: "OK", name, path } : { status: "DRIFTED", name, path };
}

/** Stable status columns keep integrity output legible across all lifecycle states. */
const STATUS_PAD: Record<_VerifyStatus, string> = {
  OK: "OK       ",
  DRIFTED: "DRIFTED  ",
  MISSING: "MISSING  ",
  RENAMED: "RENAMED  ",
  UNINSPECTED: "UNINSPECTED ",
  draft: "draft    ",
  retired: "retired  ",
};

/** Verification can inspect one normalized path or the whole selected registry without mutation. @internal */
export interface _VerifyOptions {
  rawPath?: string | undefined;
  nameOnly?: boolean;
  userScope: boolean;
}

/** Check live pins and legacy replacement declarations in the selected registry. @internal */
export function _runVerify({ rawPath, nameOnly, userScope }: _VerifyOptions): number {
  const resolution = _resolveScope(userScope);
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
  const registry = _readRegistry(regPath);
  if (!registry) {
    process.stderr.write(`Error: ${regPath} is not a valid registry (malformed JSON or missing "tools" array).\n`);
    return 1;
  }

  let tools = scope.homeProject ? registry.tools.filter((tool) => !_isLegacyUserRegistryPath(tool?.path)) : registry.tools;
  if (rawPath !== undefined && rawPath !== "") {
    const requestedPath = scope.normalize(rawPath);
    if (!requestedPath) {
      process.stderr.write(`Error: invalid path "${rawPath}".\n`);
      return 1;
    }
    const target = _resolveLifecycleTarget(scope, registry.tools, "verify", rawPath, requestedPath, nameOnly);
    if (!target.ok) {
      process.stderr.write(target.error);
      return 1;
    }
    if (target.index === -1) {
      process.stderr.write(`Error: no registry entry found with path "${target.path}".\n`);
      return 1;
    }
    tools = [registry.tools[target.index] ?? null];
  }

  let anyBad = false;
  for (const tool of tools) {
    const line = _verifyTool(tool, scope);
    const migration = _replacementMigrationProblem(tool, userScope);
    if (line.status === "DRIFTED" || line.status === "MISSING" || line.status === "UNINSPECTED" || line.status === "RENAMED") anyBad = true;
    process.stdout.write(`${STATUS_PAD[line.status]}${line.name}\t${line.path}\n`);
    if (line.status === "RENAMED") process.stderr.write(`Error: ${line.name} was renamed; revoke the approval and re-approve the new name.\n`);
    if (migration) process.stderr.write(`Warning: ${line.name}: ${migration}\n`);
  }

  return anyBad ? 1 : 0;
}
