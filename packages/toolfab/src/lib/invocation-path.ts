/** The CLI and installed hooks share path guidance for commands shown to the user. */
import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { basename, delimiter, isAbsolute, resolve, sep } from "node:path";

/** The filesystem resolves `..` after following preceding symlinks in a path. */
function pathFrom(cwd: string, path: string): string {
  return isAbsolute(path) ? path : `${cwd}${sep}${path}`;
}

/** Relative entries in PATH use the same starting directory as the invocation. */
function pathCandidates(name: string, cwd: string): string[] {
  const path = process.env["PATH"];
  return path === undefined ? [] : path.split(delimiter).map((directory) => pathFrom(cwd, directory ? `${directory}${sep}${name}` : name));
}

/**
 * Resolve a literal executable at the hook's working directory. For a bare
 * name, use the first executable file on the host's PATH, following aliases
 * to their real paths. Relative and empty PATH entries are relative to cwd.
 * @internal
 */
export function _executableRealpath(executable: string, cwd: string): string | null {
  if (executable.includes("/")) {
    try { return realpathSync.native(pathFrom(cwd, executable)); } catch { return null; }
  }
  for (const candidate of pathCandidates(executable, cwd)) {
    try {
      if (!statSync(candidate).isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return realpathSync.native(candidate);
    } catch {
      // Missing and non-executable entries do not stop shell PATH search.
    }
  }
  return null;
}

/**
 * Interpreters read their operands as files, without an execute-bit check.
 * Bash and sh can search PATH for a bare script missing in the working
 * directory. Bash's source builtins search PATH before that directory.
 * @internal
 */
export function _scriptRealpath(script: string, cwd: string, interpreter: string): string | null {
  const local = resolve(cwd, script);
  const leaf = basename(interpreter);
  let candidates = [local];
  if (!script.includes("/")) {
    if (leaf === "bash" || leaf === "sh") {
      candidates = [local, ...pathCandidates(script, cwd)];
    } else if (leaf === "source" || leaf === ".") {
      candidates = [...pathCandidates(script, cwd), local];
    }
  }
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) {
        accessSync(candidate, constants.R_OK);
        return realpathSync(candidate);
      }
    } catch {
      // Missing files and unusable PATH entries do not identify a script.
    }
  }
  return null;
}

/**
 * Only advertise path spellings that can stand as a single literal shell word.
 * The inherited invocation matcher does not resolve shell quoting or expansion.
 * This predicate examines a path value, independent of any command text.
 * @internal
 */
export function _needsInvocationPathQuoting(path: string): boolean {
  return path.length === 0 || /[^A-Za-z0-9._/+-]/.test(path);
}

/**
 * Format one path argument for a POSIX shell, preserving literal single quotes.
 * This is for arguments only; a quoted executable path still cannot be pin-checked.
 * @internal
 */
export function _formatPathArgument(path: string): string {
  return _needsInvocationPathQuoting(path) ? "'" + path.replaceAll("'", "'\\''") + "'" : path;
}

/** Mark a project-root artifact as a path so it cannot be read as a tool name or option. @internal */
export function _formatLifecyclePathArgument(path: string): string {
  return _formatPathArgument(path.includes("/") ? path : `./${path}`);
}

/** Explain how to make a withheld path usable for the tool's registry scope. @internal */
export function _unsupportedInvocationPathNote(userScope: boolean): string {
  const instruction = userScope
    ? "Move your toolfab state directory (XDG_CONFIG_HOME/APPDATA) to a path without spaces or shell metacharacters."
    : "Use a project tool path without spaces or shell metacharacters.";
  return `Toolfab can't check this location in a command yet. ${instruction}`;
}
