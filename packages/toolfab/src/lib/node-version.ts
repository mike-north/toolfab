/**
 * toolfab supports Node.js 24 and later (package.json `engines`). npm only
 * warns about `engines` at install time, and `npx` not at all, so the CLI
 * checks the running version itself and warns on stderr. It still runs:
 * the warning says the version is unsupported, not that it is broken.
 */

/** The oldest supported major version, matching package.json `engines`. @internal */
export const _MIN_NODE_MAJOR = 24;

/** The warning to print for a running Node.js version, or null when it is supported. @internal */
export function _nodeVersionWarning(version: string): string | null {
  const major = Number.parseInt(version.replace(/^v/, "").split(".")[0] ?? "", 10);
  if (!Number.isFinite(major) || major >= _MIN_NODE_MAJOR) return null;
  return (
    `Warning: toolfab requires Node.js ${String(_MIN_NODE_MAJOR)} or later; this is Node.js ${version.replace(/^v/, "")}. ` +
    `It may work, but it is not tested or supported. Upgrade Node.js (for example \`nvm install ${String(_MIN_NODE_MAJOR)}\`).\n`
  );
}
