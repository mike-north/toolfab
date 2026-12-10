/** User scope is shared across hosts; project scope and host settings have separate roots. */
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, posix, relative, resolve, sep, win32 } from 'node:path';

/** The registry namespace for approved user tools, relative to the user state directory. */
export const USER_LIVE_DIR = 'use-only-toolfab-to-run';

/** Mirrors the CLI's location rule. Relative overrides must never depend on a hook's working directory. */
export function userStateDir(home: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string {
  const path = platform === 'win32' ? win32 : posix;
  const xdg = env['XDG_CONFIG_HOME'];
  const qualified = (value: string): boolean => platform === 'win32'
    ? /^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/.test(value)
    : path.isAbsolute(value);
  if (xdg && qualified(xdg)) return path.join(xdg, 'toolfab');
  const appData = env['APPDATA'];
  if (platform === 'win32' && appData && qualified(appData)) return path.join(appData, 'toolfab');
  return path.join(home, '.config', 'toolfab');
}

/** A home lookup failure leaves user scope unavailable to hooks. */
export function resolveHome(): string | null {
  try {
    return homedir() || null;
  } catch {
    return null;
  }
}

/** Recognize state aliases through symbolic or hard links, including equal paths that do not exist yet. */
export function sameFile(a: string, b: string): boolean {
  try {
    const left = statSync(a);
    const right = statSync(b);
    return left.dev === right.dev && left.ino === right.ino;
  } catch {
    return resolve(a) === resolve(b);
  }
}

/** Historical user location, also the project state location for sessions rooted at home. */
export function legacyUserStateDir(home: string): string {
  return join(home, '.claude', 'toolfab');
}

/** These retired entries are relative to old user state, so they cannot name home project tools. */
export function isLegacyUserRegistryPath(path: unknown): boolean {
  return typeof path === 'string' && path.trim().replace(/^\.\//, '').startsWith('tools/');
}

/** A direct user invocation can be advertised only when its path needs no shell quoting. */
export function isDirectInvocationPath(path: string): boolean {
  return /^[-A-Za-z0-9_./:+]+$/.test(path);
}

/** Only a safe registry-relative path in the live namespace names a user tool. */
export function isUserToolPath(rawPath: unknown): rawPath is string {
  if (typeof rawPath !== 'string') return false;
  const path = rawPath.trim().replace(/^\.\//, '');
  if (!path.startsWith(`${USER_LIVE_DIR}/`) || !/^[A-Za-z0-9._/-]+$/.test(path)) return false;
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/** Absolute and equivalent home-relative spellings of a managed path. */
export function userStateSpellings(stateDir: string, home: string, path: string): string[] {
  const absolute = join(stateDir, path);
  const insideHome = relative(home, stateDir);
  if (isAbsolute(insideHome) || insideHome === '..' || insideHome.startsWith(`..${sep}`)) return [absolute];
  const suffix = posix.join(insideHome.split(sep).join('/'), path);
  return [absolute, `~/${suffix}`, `$HOME/${suffix}`];
}
