/** Serialize lifecycle writes that share one settings directory. */
import { randomUUID } from "node:crypto";
import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { _isRecord, _errorMessage } from "./validation.js";

/** Limit how long a command waits for another process to finish its transaction. */
const WAIT_MS = 3000;
/** Polling is bounded so a held lock never hangs a command indefinitely. */
const POLL_MS = 50;

/** Return true only when the recorded process is known not to exist on this host. */
function stalePid(pid: unknown): boolean {
  if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return false; }
  catch (error) { return error instanceof Error && "code" in error && error.code === "ESRCH"; }
}

/** Recheck a dead lock while other stale-lock cleaners are excluded by live claims. */
function removeStaleLock(lock: string): boolean {
  const dir = dirname(lock);
  const claimName = `.toolfab.lock.claim-${String(process.pid)}-${randomUUID()}`;
  const claim = join(dir, claimName);
  const fd = openSync(claim, "wx", 0o600);
  closeSync(fd);
  try {
    for (const name of readdirSync(dir)) {
      if (name === claimName) continue;
      const match = /^\.toolfab\.lock\.claim-([1-9][0-9]*)-([0-9a-f-]{36})$/.exec(name);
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
  const dir = dirname(settings);
  const lock = join(dir, ".toolfab.lock");
  try { mkdirSync(dir, { recursive: true }); }
  catch (error) { process.stderr.write(`Error: could not create lock ${lock}: ${_errorMessage(error)}\n`); return 1; }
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
