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
import { _runRuleFor, _TOOL_NAME } from "../lib/run-rule.js";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { _isPlainObject, _metadataText, _readJsonOrNull, type _ToolEntry } from "../lib/registry.js";
import { _projectRoot, _registryPathFor, _resolveHome, _sameFile, _userRegistryPath } from "../lib/scope.js";
import { _effectiveWatchlist, _safeTest, _toRegExp } from "../lib/watchlist.js";

/** A covers entry is a bare pattern string or a `{pattern}` record, as the hook reads it. */
function coverPattern(entry: unknown): string | null {
  if (typeof entry === "string") return entry;
  if (_isPlainObject(entry) && typeof entry["pattern"] === "string") return entry["pattern"];
  return null;
}

/** Characters the hook accepts in a personal tool's path. */
const SAFE_PATH_CHARS = /^[A-Za-z0-9._/-]+$/;

/**
 * Whether the hook reads a personal (user registry) tool at all: its path
 * must be `tools/<name>` relative to ~/.claude/toolfab/, optionally with a
 * leading `./`, and the hook drops every other form without a word. This is
 * deliberately the hook's own rule (isUserToolPath in toolfab-check), not the
 * CLI's more forgiving path normalization, because check reports what the
 * hook does; the parity tests in check.test.ts hold the two together.
 */
function hookReadsUserToolPath(rawPath: unknown): boolean {
  if (typeof rawPath !== "string") return false;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes("\\") || trimmed.startsWith("/")) return false;
  if (/^[A-Za-z]:/.test(trimmed)) return false;
  const stripped = trimmed.startsWith("./") ? trimmed.slice(2) : trimmed;
  if (!stripped || stripped.startsWith("/") || !SAFE_PATH_CHARS.test(stripped)) return false;
  const segments = stripped.split("/");
  if (segments.some((seg) => seg === ".." || seg === "." || seg === "")) return false;
  return segments[0] === "tools";
}

/**
 * The registry's entries as the hook reads them: each entry on its own, so
 * one malformed entry never hides the others. Null when the file is missing
 * a `tools` list or does not parse, in which case the hook reads no tools.
 */
function hookRegistryEntries(regPath: string): unknown[] | null {
  const parsed = _readJsonOrNull(regPath);
  if (!_isPlainObject(parsed)) return null;
  const tools = parsed["tools"];
  return Array.isArray(tools) ? tools : null;
}

/**
 * A project tool's path as its allowlist rule names it. approve writes the
 * rule for the path without a leading `./`, and the hook prints that form so
 * the agent's command matches the rule instead of prompting.
 */
function hookProjectDisplayPath(path: string): string {
  // Like the hook, keep `./` when dropping it would leave a bare name (looked
  // up on PATH) or an absolute path.
  if (!path.startsWith("./")) return path;
  const rest = path.slice(2);
  return rest.includes("/") && !rest.startsWith("/") ? rest : path;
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
  // IS the user one, so it is read once, as the user layer.
  const projectIsUser = home !== null && _sameFile(_registryPathFor(root), _userRegistryPath(home));
  // The hook decides this for the config files on their own, so a project
  // that shares only its registry file with the user scope keeps its config.
  const projectConfigIsUser = userConfigPath !== null && _sameFile(projectConfigPath, userConfigPath);
  const watchlist = _effectiveWatchlist(userConfigPath, projectConfigIsUser ? null : projectConfigPath);
  const watchedBy = watchlist.find((p) => _safeTest(_toRegExp(p.pattern, "m"), command));

  const scopes: { label: "project" | "user"; regPath: string; userScope: boolean }[] = [];
  if (!projectIsUser) scopes.push({ label: "project", regPath: _registryPathFor(root), userScope: false });
  if (home) scopes.push({ label: "user", regPath: _userRegistryPath(home), userScope: true });

  const hits: CoverHit[] = [];
  const invalid: string[] = [];
  const projectNames = new Set<unknown>();
  for (const s of scopes) {
    if (!existsSync(s.regPath)) continue;
    const entries = hookRegistryEntries(s.regPath);
    if (!entries) {
      invalid.push(`${s.regPath} does not parse or has no "tools" list, so the hook ignores every tool in it.`);
      continue;
    }
    for (const [index, entry] of entries.entries()) {
      // The hook reads only records with a string path; it skips anything
      // else and still reads the rest of the registry.
      if (!_isPlainObject(entry)) {
        if (entry !== null) invalid.push(`${s.regPath}: tools[${String(index)}] is not a tool record, so the hook skips it.`);
        continue;
      }
      const tool: _ToolEntry = entry;
      if (typeof tool.path !== "string") {
        invalid.push(`${_metadataText(tool.name)}: path is not a string, so the hook ignores this tool.`);
        continue;
      }
      if (s.label === "user") {
        // The hook ignores a user tool whose path is not under tools/, and one
        // that a project tool of the same name shadows.
        if (!hookReadsUserToolPath(tool.path)) {
          invalid.push(
            `${_metadataText(tool.name)}: personal tool path "${_metadataText(tool.path)}" is not tools/<name>, ` +
              `so the hook ignores this tool.`,
          );
          continue;
        }
        if (projectNames.has(tool.name)) continue;
      } else {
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
          call: callFor(tool, s.userScope && home ? join(home, ".claude", "toolfab") : null),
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

/**
 * The runnable form the hook prints, built the way the hook builds it:
 * `toolfab run <name>` in a Claude Code session for a tool approve granted
 * that rule, otherwise a
 * project tool's registry path or a personal tool's path joined onto
 * ~/.claude/toolfab/, followed by its documented args when they are a
 * string (the hook prints no other args).
 */
function callFor(tool: _ToolEntry, userToolsDir: string | null): string {
  const raw = typeof tool.path === "string" ? tool.path : "";
  const shown =
    typeof tool.name === "string" &&
    _TOOL_NAME.test(tool.name) &&
    tool.permissionRule === _runRuleFor(tool.name) &&
    !!(process.env["CLAUDE_PROJECT_DIR"] || process.env["TOOLFAB_PROJECT_DIR"]) &&
    !process.env["CURSOR_PROJECT_DIR"]
      ? `toolfab run ${tool.name}`
      : userToolsDir
        ? join(userToolsDir, raw)
        : hookProjectDisplayPath(raw);
  const args = typeof tool.args === "string" && tool.args ? ` ${tool.args}` : "";
  return `${shown}${args}`;
}
