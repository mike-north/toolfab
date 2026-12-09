/**
 * toolfab supports Node.js 24 and later (package.json `engines`). npm only
 * warns about `engines` at install time, and `npx` not at all, so the CLI
 * checks the running version itself and warns on stderr. It still runs:
 * the warning says the version is unsupported, not that it is broken.
 * Setting TOOLFAB_NO_NODE_WARNING=1 silences it for someone who has chosen
 * to stay on an older Node.js.
 */

/** The oldest supported major version, matching package.json `engines`. @internal */
export const _MIN_NODE_MAJOR = 24;

/** The environment variable that, set to a non-empty value other than `0`, silences the warning. @internal */
export const _NO_NODE_WARNING_ENV = "TOOLFAB_NO_NODE_WARNING";

/**
 * The warning to print for a running Node.js version, or null when it is
 * supported or the warning is turned off in `env`. @internal
 */
export function _nodeVersionWarning(version: string, env: Readonly<Record<string, string | undefined>> = {}): string | null {
  const off = env[_NO_NODE_WARNING_ENV];
  if (off !== undefined && off !== "" && off !== "0") return null;
  const major = Number.parseInt(version.replace(/^v/, "").split(".")[0] ?? "", 10);
  if (!Number.isFinite(major) || major >= _MIN_NODE_MAJOR) return null;
  return (
    `Warning: toolfab requires Node.js ${String(_MIN_NODE_MAJOR)} or later; this is Node.js ${version.replace(/^v/, "")}. ` +
    `It may work, but it is not tested or supported. Upgrade Node.js (for example \`nvm install ${String(_MIN_NODE_MAJOR)}\`), ` +
    `or set ${_NO_NODE_WARNING_ENV}=1 to hide this warning.\n`
  );
}
