/**
 * Promotion projects reviewed replacement declarations into host configuration.
 * Each tool owns one Codex file and its own Claude prose entries so revision and
 * retirement can remove obsolete policy without rewriting unrelated rules.
 */
import { rmSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { _atomicWrite, _isMissingPath } from "./fsutil.js";
import { _formatPathArgument } from "./invocation-path.js";
import { _isPlainObject, type _ToolEntry } from "./registry.js";
import type { _ReplacementPrefix } from "./replaces.js";
import { _TOOL_NAME } from "./run-rule.js";
import { _sameFile, type _Scope } from "./scope.js";

/** Project paths travel with the registry across checkouts. */
function projectRulesRecord(name: string): string {
  return `.codex/rules/toolfab-project-${name}.rules`;
}

/** Personal rules follow the Codex configuration selected at approval time. */
function userRulesPath(home: string, name: string): string {
  const codexHome = process.env["CODEX_HOME"];
  const config = codexHome && isAbsolute(codexHome) ? codexHome : join(home, ".codex");
  return join(config, "rules", `toolfab-user-${name}.rules`);
}

/** Approval records where its rule belongs. A project rooted at home uses the hook because its .codex directory is personal. @internal */
export function _replacementRulesRecord(scope: _Scope, name: string): string | null {
  if (scope.homeProject) {
    return null;
  }
  return scope.kind === "project" ? projectRulesRecord(name) : userRulesPath(scope.root, name);
}

/** Recover the name used in the Claude policy label when the Codex file was issued. @internal */
export function _replacementRulesName(scope: _Scope["kind"], path: string): string | null {
  const filename = basename(path);
  const prefix = `toolfab-${scope}-`;
  if (!filename.startsWith(prefix) || !filename.endsWith(".rules")) return null;
  const name = filename.slice(prefix.length, -".rules".length);
  return _TOOL_NAME.test(name) ? name : null;
}

/** Locate the approval's recorded destination within its scope's generated policy namespace. @internal */
export function _replacementRulesPath(scope: _Scope, recorded: unknown): string | null {
  if (recorded === null || recorded === undefined) {
    // A matching filename alone does not establish ownership of an existing file.
    return null;
  }
  if (typeof recorded === "string" && _replacementRulesName(scope.kind, recorded) !== null) {
    // The recorded name can predate a rename. Validate the directory and
    // preserve the original filename, even when CODEX_HOME has changed.
    if (scope.kind === "project" && recorded === `.codex/rules/${basename(recorded)}`) {
      return join(scope.root, recorded);
    }
    if (scope.kind === "user" && isAbsolute(recorded) && basename(dirname(recorded)) === "rules") {
      return recorded;
    }
  }
  throw new Error('"codexRulesPath" does not name a generated Codex rules file in this scope');
}

/** An approved peer owns an old-name rule only if its recorded destination reaches the same file. @internal */
export function _replacementRulesOwnedByPeer(
  scope: _Scope,
  path: string | null,
  approvedPeers: readonly (_ToolEntry | null)[],
): boolean {
  if (path === null) return false;
  const issuedName = _replacementRulesName(scope.kind, path);
  return approvedPeers.some((peer) => {
    if (peer?.name !== issuedName) return false;
    const peerPath = _replacementRulesPath(scope, peer.codexRulesPath);
    return peerPath !== null && _sameFile(path, peerPath);
  });
}

/** The tool name marks generated prose so it can be replaced independently. */
function softDenyLabel(scope: _Scope["kind"], name: string): string {
  return `Toolfab (${scope} tool ${name}): `;
}

/** Merge the classifier's prose rules while retaining existing choices and built-in defaults. @internal */
export function _withReplacementSoftDenies(
  settings: Record<string, unknown>,
  scope: _Scope["kind"],
  name: string,
  entries: readonly string[],
): Record<string, unknown> {
  const autoMode = settings["autoMode"];
  if (autoMode === undefined && entries.length === 0) return settings;
  if (autoMode !== undefined && !_isPlainObject(autoMode)) {
    throw new Error('"autoMode" must be a JSON object');
  }
  const before = autoMode?.["soft_deny"];
  if (before !== undefined && (!Array.isArray(before) || !before.every((entry) => typeof entry === "string"))) {
    throw new Error('"autoMode.soft_deny" must be an array of strings');
  }
  const kept = before?.filter((entry) => !entry.startsWith(softDenyLabel(scope, name))) ?? ["$defaults"];
  if (entries.length === 0 && (before === undefined || before.length === kept.length)) return settings;
  return { ...settings, autoMode: { ...autoMode, soft_deny: [...kept, ...entries] } };
}

/** Render the two native formats from the same prefixes and the appropriate host invocations. @internal */
export function _renderReplacementPolicy(
  scope: _Scope["kind"],
  name: string,
  prefixes: readonly _ReplacementPrefix[],
  path: string,
  args: unknown,
): { readonly codex: string; readonly claude: readonly string[] } {
  const suffix = typeof args === "string" && args ? ` ${args}` : "";
  const codexReason = `Use ${_formatPathArgument(path)}${suffix} for the approved ${name} tool.`;
  const codex = prefixes.map(({ words }) =>
    // Codex accepts literal positions only. Preserve all positions literally
    // so the approximation can never broaden the forbidden prefix.
    `prefix_rule(pattern = ${JSON.stringify(words)}, decision = "forbidden", justification = ${JSON.stringify(codexReason)})\n`,
  ).join("");
  const claude = prefixes.map(({ text, words }) =>
    softDenyLabel(scope, name) + `Block shell commands whose leading argument words match ${JSON.stringify(text)}. ` +
    (words.some((word) => word.includes("*")) ? "Asterisks match within one nonempty, whitespace-free word only. " : "") +
    `Use toolfab run ${name}${suffix} instead.`,
  );
  return { codex, claude };
}

/** Install or withdraw only the selected tool's Codex policy. @internal */
export function _writeReplacementRules(path: string, content: string): void {
  if (content) {
    _atomicWrite(path, content);
    return;
  }
  try {
    rmSync(path, { force: true });
  } catch (error) {
    if (!_isMissingPath(error)) throw error;
  }
}
