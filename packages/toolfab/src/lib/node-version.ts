/**
 * toolfab supports Node.js 22.18 and later (package.json `engines`). npm only
 * warns about `engines` at install time, and `npx` not at all, so the CLI
 * checks the running version itself and warns on stderr. It still runs:
 * the warning says the version is unsupported, not that it is broken.
 */

/** The oldest supported version as [major, minor], matching package.json `engines`. @internal */
export const _MIN_NODE_VERSION: readonly [number, number] = [22, 18];

/** The warning to print for a running Node.js version, or null when it is supported. @internal */
export function _nodeVersionWarning(version: string): string | null {
  const bare = version.replace(/^v/, "");
  const [major, minor] = bare.split(".").map((part) => Number.parseInt(part, 10));
  if (major === undefined || !Number.isFinite(major)) return null;
  const [minMajor, minMinor] = _MIN_NODE_VERSION;
  if (major > minMajor || (major === minMajor && (minor ?? 0) >= minMinor)) return null;
  const floor = `${String(minMajor)}.${String(minMinor)}`;
  return (
    `Warning: toolfab requires Node.js ${floor} or later; this is Node.js ${bare}. ` +
    `It may work, but it is not tested or supported. Upgrade Node.js (for example \`nvm install 22\`).\n`
  );
}
