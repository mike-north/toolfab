/** Serialize lifecycle writes without creating lock artifacts in projects or host configuration. */
import { createHash, randomUUID } from "node:crypto";
import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, unlinkSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { basename, dirname, join } from "node:path";
import { _isRecord, _errorMessage } from "./validation.js";

/** Limit how long a command waits for another process to finish its transaction. */
const WAIT_MS = 3000;
/** Polling is bounded so a held lock never hangs a command indefinitely. */
const POLL_MS = 50;

/** Resolve directory aliases even before the settings directory has been created. */
function canonicalSettingsEntry(settings: string): string {
  let parent = dirname(settings);
  const missing: string[] = [];
  for (;;) {
    try {
      // Settings writes replace the final directory entry, including a link;
      // its identity must not change while an atomic replacement is in flight.
      return join(realpathSync.native(parent), ...missing, basename(settings));
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
      const next = dirname(parent);
      if (next === parent) throw error;
      missing.unshift(basename(parent));
      parent = next;
    }
  }
}

/** A stable per-user lock name represents the settings entry, independent of registry location. @internal */
export function _settingsLockPath(settings: string): string {
  const user = process.getuid?.() ?? createHash("sha256").update(userInfo().username).digest("hex");
  const key = createHash("sha256").update(canonicalSettingsEntry(settings)).digest("hex");
  // A process-specific TMPDIR must not partition locks for the same settings.
  const temporaryRoot = process.platform === "win32" ? join(userInfo().homedir, "AppData", "Local", "Temp") : "/tmp";
  return join(temporaryRoot, `toolfab-locks-${String(user)}`, `${key}.lock`);
}

/** Return true only when the recorded process is known not to exist on this host. */
function stalePid(pid: unknown): boolean {
  if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return false; }
  catch (error) { return error instanceof Error && "code" in error && error.code === "ESRCH"; }
}

/** Recheck a dead lock while other stale-lock cleaners are excluded by live claims. */
function removeStaleLock(lock: string): boolean {
  const dir = dirname(lock);
  const prefix = `${basename(lock)}.claim-`;
  const claimName = `${prefix}${String(process.pid)}-${randomUUID()}`;
  const claim = join(dir, claimName);
  const fd = openSync(claim, "wx", 0o600);
  closeSync(fd);
  try {
    for (const name of readdirSync(dir)) {
      if (name === claimName) continue;
      if (!name.startsWith(prefix)) continue;
      const match = /^([1-9][0-9]*)-([0-9a-f-]{36})$/.exec(name.slice(prefix.length));
      if (!match) continue;
      if (!stalePid(Number(match[1]))) return false;
      try { unlinkSync(join(dir, name)); } catch { /* another cleaner removed the dead claim */ }
    }
    const before = lstatSync(lock);
    if (!before.isFile()) return false;
    const record: unknown = JSON.parse(readFileSync(lock, "utf8"));
    const after = lstatSync(lock);
    if (before.dev !== after.dev || before.ino !== after.ino || !_isRecord(record) || !stalePid(record["pid"])) return false;
    unlinkSync(lock);
    return true;
  } finally {
    unlinkSync(claim);
  }
}

/** Hold the settings lock across reads, mutations, and rollback. @internal */
export function _withSettingsLock(settings: string, action: () => number): number {
  let lock: string;
  try {
    lock = _settingsLockPath(settings);
    const dir = dirname(lock);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const entry = lstatSync(dir);
    const uid = process.getuid?.();
    if (!entry.isDirectory() || (uid !== undefined && (entry.uid !== uid || (entry.mode & 0o077) !== 0))) {
      throw new Error(`lock directory ${dir} is not private to this user`);
    }
  } catch (error) {
    process.stderr.write(`Error: could not prepare settings lock for ${settings}: ${_errorMessage(error)}\n`);
    return 1;
  }
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    let fd: number;
    try {
      fd = openSync(lock, "wx", 0o600);
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST") {
        process.stderr.write(`Error: could not acquire lock ${lock}: ${_errorMessage(error)}\n`);
        return 1;
      }
      try {
        const before = lstatSync(lock);
        if (before.isFile()) {
          const record: unknown = JSON.parse(readFileSync(lock, "utf8"));
          const after = lstatSync(lock);
          if (before.dev === after.dev && before.ino === after.ino && _isRecord(record) && stalePid(record["pid"])) {
            if (removeStaleLock(lock)) continue;
          }
        }
      } catch {
        // An incomplete or changing lock cannot safely be treated as stale.
      }
      if (Date.now() >= deadline) {
        process.stderr.write(`Error: timed out waiting for lock ${lock}.\n`);
        return 1;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, POLL_MS);
      continue;
    }
    try {
      writeFileSync(fd, JSON.stringify({ pid: process.pid }));
      closeSync(fd);
    } catch (error) {
      try { closeSync(fd); } catch { /* descriptor may already be closed */ }
      try { unlinkSync(lock); } catch { /* report the original failure */ }
      process.stderr.write(`Error: could not record lock ${lock}: ${_errorMessage(error)}\n`);
      return 1;
    }
    try { return action(); }
    finally { unlinkSync(lock); }
  }
}
