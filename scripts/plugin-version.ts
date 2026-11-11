/**
 * Plugin release identity: one stable 0.x version and a digest of the plugin
 * tree it identifies. The digest normalizes version and digest fields in its
 * own record and manifest versions, avoiding self-reference while governing metadata.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** These are the host-consumed manifests whose version must match the source. */
export const manifests = ['.claude-plugin/plugin.json', '.codex-plugin/plugin.json', '.cursor-plugin/plugin.json', '.plugin/plugin.json'];
/** The identity record is normalized before hashing to avoid self-reference. */
const recordName = 'version.json';

/** The record is untrusted JSON until its version and optional digest are checked. */
export async function readIdentity(root: string): Promise<{version: string; digest: string | undefined}> {
  const value: unknown = JSON.parse(await readFile(join(root, 'plugins/toolfab', recordName), 'utf8'));
  if (typeof value !== 'object' || value === null || !('version' in value) || typeof value.version !== 'string' || !/^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value.version)) {
    throw new Error('Plugin version must be a stable 0.x.y version');
  }
  const digest = 'digest' in value && typeof value.digest === 'string' ? value.digest : undefined;
  return {version: value.version, digest};
}

/** The next patch release of a stable 0.x.y plugin version. */
export function nextPatchVersion(version: string): string {
  const match = /^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (match?.[1] === undefined || match[2] === undefined) throw new Error('Plugin version must be a stable 0.x.y version');
  return `0.${match[1]}.${String(Number(match[2]) + 1)}`;
}

/** Preserve all manifest bytes other than the one top-level version value. */
export function replaceManifestVersion(text: string, version: string, path: string): string {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || !('version' in parsed) || typeof parsed.version !== 'string') {
    throw new Error(`Plugin manifest has no version: ${path}`);
  }
  const matches = [...text.matchAll(/"version"\s*:\s*"[^"\\]*"/g)];
  if (matches.length !== 1 || matches[0]?.index === undefined) {
    throw new Error(`Plugin manifest version is ambiguous: ${path}`);
  }
  return text.replace(/("version"\s*:\s*)"[^"\\]*"/, `$1"${version}"`);
}

/** Hash tracked files and non-ignored additions, including hidden and generated assets. */
export async function pluginDigest(root: string): Promise<string> {
  const plugin = join(root, 'plugins/toolfab');
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'plugins/toolfab'], {cwd: root, encoding: 'utf8'});
  const paths = [...new Set(listed.split('\0').filter(Boolean))].sort();
  const hash = createHash('sha256');
  for (const repoPath of paths) {
    const name = repoPath.slice('plugins/toolfab/'.length);
    const path = join(plugin, name);
    let stat;
    try {
      stat = await lstat(path);
    } catch (error) {
      // A tracked deletion changes the digest by removing that path.
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue;
      throw error;
    }
    if (!stat.isFile()) {
      throw new Error(`Plugin content must be a regular file: ${path}`);
    }
    let bytes = await readFile(path);
    if (manifests.includes(name) || name === recordName) {
      let normalized = replaceManifestVersion(bytes.toString('utf8'), '<plugin-version>', name);
      if (name === recordName) {
        if (!/"digest"\s*:\s*"[^"\\]*"/.test(normalized)) {
          throw new Error('Plugin version record has no digest');
        }
        normalized = normalized.replace(/("digest"\s*:\s*)"[^"\\]*"/, '$1"<plugin-digest>"');
      }
      bytes = Buffer.from(normalized);
    }
    hash.update(`${String(Buffer.byteLength(name))}:${name}:${stat.mode & 0o111 ? 'x' : '-'}:${String(bytes.length)}:`);
    hash.update(bytes);
  }
  return hash.digest('hex');
}
