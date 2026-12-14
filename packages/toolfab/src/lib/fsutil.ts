import { _errorMessage } from './validation.js';
/**
 * Filesystem primitives shared by the toolfab CLI's write paths: sha256
 * hashing, atomic placement, strict settings.json reading, and the BSD
 * immutable-flag helpers (write-denial layer 1,
 * docs/toolfab/staged-live-split.md §Write denial).
 */
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { basename, dirname, isAbsolute, join } from "node:path";
import { _isPlainObject } from "./registry.js";

/** Hash the exact artifact bytes used for the inherited integrity pin. @internal */
export function _sha256OfBytes(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Read and hash the on-disk artifact; callers decide how missing or unreadable files affect their operation. @internal */
export function _sha256OfFile(absPath: string): string {
  return _sha256OfBytes(readFileSync(absPath));
}

/**
 * Atomically write `content` to `path`: write to a temp file in the same
 * directory, then rename over the target. Readers never observe a partial
 * write; a crash mid-write leaves the original file intact.

 * @internal
 */
export function _atomicWrite(path: string, content: string | Buffer): void {
  atomicWrite(path, content);
}

/**
 * Write through settings links and retain the target's permission bits. A
 * null snapshot restores absence when approval created a settings target.
 * @internal
 */
export function _writeSettings(path: string, content: string | Buffer | null): void {
  const existing = lstatSync(path, { throwIfNoEntry: false });
  if (content === null) {
    if (existing === undefined) return;
    const target = existing.isSymbolicLink() ? settingsTarget(path) : path;
    const targetStat = lstatSync(target, { throwIfNoEntry: false });
    if (targetStat === undefined) return;
    if (!targetStat.isFile()) throw new Error("settings no longer name the regular file created by approval");
    unlinkSync(target);
    return;
  }
  if (existing === undefined) {
    atomicWrite(path, content);
    return;
  }
  const target = existing.isSymbolicLink() ? settingsTarget(path) : realpathSync(path);
  // Native realpath follows each directory link before interpreting `..`;
  // Node's JavaScript realpath can normalize those components prematurely.
  mkdirSync(dirname(target), { recursive: true });
  const destination = join(realpathSync.native(dirname(target)), basename(target));
  const targetStat = lstatSync(destination, { throwIfNoEntry: false });
  atomicWrite(destination, content, targetStat === undefined ? undefined : statSync(destination).mode & 0o7777);
}

/** Resolve settings links even when their final target has not been created yet. */
function settingsTarget(path: string): string {
  let target = path;
  const seen = new Set<string>();
  while (seen.size < 40) {
    if (seen.has(target)) throw new Error("settings symlink loop");
    seen.add(target);
    const entry = lstatSync(target, { throwIfNoEntry: false });
    if (!entry?.isSymbolicLink()) return target;
    const link = readlinkSync(target);
    target = isAbsolute(link) ? link : `${dirname(target)}/${link}`;
  }
  throw new Error("too many settings symlinks");
}

/** Set any inherited mode on the private temporary file before publication. */
function atomicWrite(path: string, content: string | Buffer, mode?: number): void {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true });
  const tmpDir = mkdtempSync(join(dir, ".toolfab-approve-"));
  const tmpFile = join(tmpDir, "tmp");
  try {
    if (Buffer.isBuffer(content)) writeFileSync(tmpFile, content);
    else writeFileSync(tmpFile, content, "utf8");
    if (mode !== undefined) chmodSync(tmpFile, mode);
    renameSync(tmpFile, path);
  } finally {
    try {
      rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup; the rename already moved the real file out
    }
  }
}

/** Serialize registry/settings records consistently for atomic replacement and reviewable diffs. @internal */
export function _toJsonFile(obj: unknown): string {
  return JSON.stringify(obj, null, 2) + "\n";
}

/** Settings failures remain distinguishable from an empty settings object so mutations can fail closed. @internal */
export type _SettingsRead =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; reason: string };

/**
 * Strictly resolve the settings.json object we're about to merge into, for
 * the write (non-dry-run) path only. Distinguishes "absent" (fine — start
 * from `{}`) from "present but unparseable / not a JSON object" (a
 * privileged, fail-closed writer must refuse to clobber a file it cannot
 * understand).

 * @internal
 */
export function _readSettingsStrict(path: string): _SettingsRead {
  if (!existsSync(path)) return { ok: true, value: {} };
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    return { ok: false, reason: `could not read ${path}: ${_errorMessage(err)}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      reason: `${path} exists but is not valid JSON; refusing to overwrite it — fix the JSON and re-run.`,
    };
  }
  if (!_isPlainObject(parsed)) {
    return {
      ok: false,
      reason: `${path} exists but its top level is not a JSON object; refusing to overwrite it — fix the JSON and re-run.`,
    };
  }
  // `permissions` and `permissions.allow`, if present at all, must already be
  // the shape we're about to merge into (object / array respectively) — a
  // present-but-wrong-shape value must never be silently coerced away.
  if ("permissions" in parsed && !_isPlainObject(parsed["permissions"])) {
    return {
      ok: false,
      reason: `${path} has a "permissions" field that is not a JSON object; refusing to overwrite it — fix the JSON and re-run.`,
    };
  }
  const permissions = parsed["permissions"];
  if (_isPlainObject(permissions) && "allow" in permissions && !Array.isArray(permissions["allow"])) {
    return {
      ok: false,
      reason: `${path} has a "permissions.allow" field that is not a JSON array; refusing to overwrite it — fix the JSON and re-run.`,
    };
  }
  return { ok: true, value: parsed };
}

// --- write-denial layer 1: mode + BSD immutable flag ------------------------
// `chflags` is BSD/macOS-only; elsewhere this degrades gracefully to
// mode-only protection and a warning — never a hard failure, since layers 2
// and 3 still hold without it.

let chflagsAvailableCache: boolean | undefined;
/** Discover the optional BSD filesystem flag utility; other platforms keep the documented protection limitation. @internal */
export function _chflagsAvailable(): boolean {
  if (chflagsAvailableCache === undefined) {
    try {
      const r = spawnSync("which", ["chflags"], { stdio: "ignore" });
      chflagsAvailableCache = r.status === 0;
    } catch {
      chflagsAvailableCache = false;
    }
  }
  return chflagsAvailableCache;
}

/** Best-effort filesystem protection reports failure without claiming the platform applied immutable flags. @internal */
export type _ChflagsResult = { ok: true } | { ok: false; reason: string };

/** Best-effort `chflags <flag> <absPath>`. Never throws.
 * @internal
 */
export function _tryChflags(flag: "uchg" | "nouchg", absPath: string): _ChflagsResult {
  if (!_chflagsAvailable()) {
    return { ok: false, reason: "chflags is not available on this platform (non-macOS/BSD)" };
  }
  try {
    // A successful availability probe does not guarantee the next spawn produces output.
    const r: SpawnSyncReturns<Buffer | null> = spawnSync("chflags", [flag, absPath], { stdio: "pipe" });
    if (r.status !== 0) {
      const stderr = (r.stderr?.toString() ?? "").trim();
      return { ok: false, reason: stderr || `chflags ${flag} exited with status ${String(r.status)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: _errorMessage(err) };
  }
}
