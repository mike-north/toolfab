/** Recover settings entries left aside by interrupted approvals before handling commands. */
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, renameSync, rmdirSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { _isPlainObject } from "./registry.js";
import { _errorMessage } from "./validation.js";

/** Every original setting must still be present before an old backup may be discarded. */
function containsSettings(current: unknown, original: unknown): boolean {
  if (Array.isArray(original)) {
    if (!Array.isArray(current)) return false;
    let position = 0;
    for (const item of current) if (position < original.length && containsSettings(item, original[position])) position++;
    return position === original.length;
  }
  if (_isPlainObject(original)) {
    return _isPlainObject(current) && Object.entries(original).every(([key, value]) => key in current && containsSettings(current[key], value));
  }
  return isDeepStrictEqual(current, original);
}

/** Detect whether recovery may need to mutate this settings directory. @internal */
export function _hasSettingsBackups(path: string): boolean {
  const parent = dirname(path);
  if (!existsSync(parent)) return false;
  return readdirSync(parent, { withFileTypes: true }).some((entry) =>
    entry.isDirectory() && /^\.toolfab-settings-(?:p[1-9][0-9]*-)?[a-zA-Z0-9]{6}$/.test(entry.name));
}

/** Recover old settings backups without overwriting later edits or removing unrepresented contents. @internal */
export function _recoverSettingsBackups(path: string): string | null {
  const parent = dirname(path);
  if (!existsSync(parent)) return null;
  try {
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const match = /^\.toolfab-settings-(?:p([1-9][0-9]*)-)?[a-zA-Z0-9]{6}$/.exec(entry.name);
      if (!match) continue;
      if (match[1] !== undefined) {
        const pid = Number(match[1]);
        if (!Number.isSafeInteger(pid)) return `Cannot identify the approval that saved settings in ${join(parent, entry.name)}.`;
        try { process.kill(pid, 0); return `An approval is still active with saved settings in ${join(parent, entry.name)}.`; }
        catch (error) {
          if (!(error instanceof Error) || !("code" in error) || error.code !== "ESRCH") {
            return `Cannot determine whether the approval with saved settings in ${join(parent, entry.name)} is active.`;
          }
        }
      }
      const dir = join(parent, entry.name);
      const backup = join(dir, "original");
      const contents = readdirSync(dir);
      if (contents.some((name) => name !== "original")) return `Unexpected files in ${dir}; inspect them before continuing.`;
      if (contents.length === 0) { rmdirSync(dir); continue; }
      if (lstatSync(path, { throwIfNoEntry: false }) === undefined) {
        renameSync(backup, path);
      } else {
        const backupEntry = lstatSync(backup);
        const target = backupEntry.isSymbolicLink() ? readlinkSync(backup) : null;
        const backupSource = target === null ? backup : isAbsolute(target) ? target : `${parent}/${target}`;
        const original: unknown = JSON.parse(readFileSync(backupSource, "utf8"));
        const current: unknown = JSON.parse(readFileSync(path, "utf8"));
        if (!containsSettings(current, original)) return `Settings at ${path} differ from the saved entry at ${backup}; inspect both before continuing.`;
        rmSync(backup);
      }
      rmdirSync(dir);
    }
    return null;
  } catch (error) {
    return `Could not recover settings in ${parent}: ${_errorMessage(error)}`;
  }
}
