/**
 * `toolfab check "<command>"` — explain what the PreToolUse hook's redirect
 * step would do with a command: which effective watchlist pattern (if any)
 * watches it, which registered tools' `covers` match it, and the outcome.
 *
 * Inherited matching debt: command-steering owns invocation matching. This
 * mirrors the hook's redirect semantics (watched AND covered by an approved
 * tool → redirect; otherwise the normal permission flow) so an author can
 * test a covers pattern before asking for approval. It is read-only.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { _isPlainObject, _metadataText, _readRegistry, type _ToolEntry } from "../lib/registry.js";
import {
  _projectRoot,
  _registryPathFor,
  _resolveHome,
  _resolveScope,
  _sameFile,
  _userRegistryPath,
  type _Scope,
} from "../lib/scope.js";
import { _effectiveWatchlist, _safeTest, _toRegExp } from "../lib/watchlist.js";

/** A covers entry is a bare pattern string or a `{pattern}` record, as the hook reads it. */
function coverPattern(entry: unknown): string | null {
  if (typeof entry === "string") return entry;
  if (_isPlainObject(entry) && typeof entry["pattern"] === "string") return entry["pattern"];
  return null;
}

/** One registered tool whose covers match the command. */
interface CoverHit {
  name: string;
  scopeLabel: "project" | "user";
  status: string;
  call: string;
  pattern: string;
}

/** Report the redirect decision for one command; returns the process exit code. @internal */
export function _runCheck(command: string): number {
  const root = _projectRoot();
  const home = _resolveHome();
  const projectConfigPath = join(root, ".claude", "toolfab", "config.json");
  const userConfigPath = home ? join(home, ".claude", "toolfab", "config.json") : null;
  // Same rule as the hook: in a session rooted at $HOME the project registry
  // and config ARE the user ones, so they are read once, as the user layer.
  const projectIsUser = home !== null && _sameFile(_registryPathFor(root), _userRegistryPath(home));
  const watchlist = _effectiveWatchlist(userConfigPath, projectIsUser ? null : projectConfigPath);
  const watchedBy = watchlist.find((p) => _safeTest(_toRegExp(p.pattern, "m"), command));

  const scopes: { label: "project" | "user"; regPath: string; userScope: boolean }[] = [];
  if (!projectIsUser) scopes.push({ label: "project", regPath: _registryPathFor(root), userScope: false });
  if (home) scopes.push({ label: "user", regPath: _userRegistryPath(home), userScope: true });

  // eslint-disable-next-line @api-extractor-tools/forgotten-export -- a local variable's type is not part of the exported signature
  const hits: CoverHit[] = [];
  const invalid: string[] = [];
  const projectNames = new Set<unknown>();
  for (const s of scopes) {
    if (!existsSync(s.regPath)) continue;
    const registry = _readRegistry(s.regPath);
    if (!registry) {
      invalid.push(`${s.regPath} does not parse, so the hook ignores every tool in it.`);
      continue;
    }
    const resolution = _resolveScope(s.userScope);
    for (const tool of registry.tools) {
      if (!tool) continue;
      if (s.label === "user") {
        // The hook ignores a user tool whose path is not under tools/, and one
        // that a project tool of the same name shadows.
        if (!resolution.ok || resolution.scope.normalize(tool.path) === null) continue;
        if (projectNames.has(tool.name)) continue;
      } else if (typeof tool.path === "string") {
        projectNames.add(tool.name);
      }
      const covers: unknown[] = Array.isArray(tool.covers) ? tool.covers : [];
      for (const entry of covers) {
        const pattern = coverPattern(entry);
        if (pattern === null) continue;
        const re = _toRegExp(pattern);
        if (!re) {
          invalid.push(`${_metadataText(tool.name)}: covers "${pattern}" is not a valid regular expression, so it never matches.`);
          continue;
        }
        if (!_safeTest(re, command)) continue;
        hits.push({
          name: _metadataText(tool.name),
          scopeLabel: s.label,
          status: typeof tool.status === "string" ? tool.status : "unknown",
          call: callFor(tool, resolution.ok ? resolution.scope : null),
          pattern,
        });
        break;
      }
    }
  }

  const lines: string[] = [
    `Command: ${command}`,
    "(This checks the hook's redirect step only. A command that runs a registered tool's own path is decided by that tool's status and pin; see toolfab verify.)",
    "",
  ];
  lines.push(
    watchedBy
      ? `Watched: yes, by \`${watchedBy.pattern}\` (${watchedBy.source}).`
      : `Watched: no. No effective watchlist pattern matches, so the hook never redirects it.`,
  );
  if (hits.length === 0) {
    lines.push("Covered: No tool's covers match this command.");
  } else {
    lines.push("Covered by:");
    for (const h of hits) {
      lines.push(`  - ${h.name} (${h.scopeLabel}, ${h.status}) via \`${h.pattern}\`; runs as \`${h.call}\``);
    }
  }
  for (const note of invalid) lines.push(`Warning: ${note}`);
  lines.push("");

  const approved = hits.find((h) => h.status === "approved");
  if (watchedBy && approved) {
    lines.push(`Result: the hook would redirect this command to \`${approved.call}\` (the approved ${approved.name} tool).`);
  } else if (watchedBy && hits.length > 0) {
    const h = hits[0];
    lines.push(
      `Result: passes through to the normal permission flow today. It will redirect to \`${h?.call ?? ""}\` once approved ` +
        `(the ${h?.name ?? ""} tool is ${h?.status ?? ""}).`,
    );
  } else if (watchedBy) {
    lines.push("Result: passes through to the normal permission flow (watched, but no tool covers it).");
  } else if (hits.length > 0) {
    lines.push(
      `Result: passes through to the normal permission flow. Covers only take effect for watched commands. ` +
        `To make the hook redirect it, add a watchlist pattern, for example:\n` +
        `  toolfab draft ${hits[0]?.name ?? "<name>"}${hits[0]?.scopeLabel === "user" ? " --user" : ""} --watch '${hits[0]?.pattern ?? "<regex>"}'`,
    );
  } else {
    lines.push("Result: passes through to the normal permission flow.");
  }
  process.stdout.write(lines.join("\n") + "\n");
  return 0;
}

/** The runnable form the hook prints: the path (absolute for a user tool) plus documented args. */
function callFor(tool: _ToolEntry, scope: _Scope | null): string {
  const raw = typeof tool.path === "string" ? tool.path : "";
  const normalized = scope ? scope.normalize(raw) : null;
  const shown = scope && normalized ? scope.displayPath(normalized, scope.scriptAbs(normalized)) : raw;
  const args = typeof tool.args === "string" && tool.args ? ` ${tool.args}` : "";
  return `${shown}${args}`;
}
