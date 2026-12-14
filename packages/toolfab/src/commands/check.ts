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
import { _registeredToolName, _runRuleFor, _TOOL_NAME } from "../lib/run-rule.js";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { _formatPathArgument, _needsInvocationPathQuoting, _unsupportedInvocationPathNote } from "../lib/invocation-path.js";
import { _suggestToolfabCommand } from "../lib/suggested-command.js";
import { _isPlainObject, _metadataText, _pendingReplaces, _readJsonOrNull, _readStagedDraft, type _ToolEntry } from "../lib/registry.js";
import { _replacementMigrationProblem } from "../lib/replacement-migration.js";
import { _readReplaces } from "../lib/replaces.js";
import { _isLegacyUserRegistryPath, _legacyUserStateDir, _normalizeUserRegistryPath, _projectRoot, _registryPathFor, _resolveHome, _sameFile, _USER_LIVE_DIR, _userStateDir } from "../lib/scope.js";
import { _effectiveWatchlist, _safeTest, _toRegExp } from "../lib/watchlist.js";

/** A covers entry is a bare pattern string or a `{pattern}` record, as the hook reads it. */
function coverPattern(entry: unknown): string | null {
  if (typeof entry === "string") return entry;
  if (_isPlainObject(entry) && typeof entry["pattern"] === "string") return entry["pattern"];
  return null;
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

/** One covering tool, even when its path cannot be offered as an invocation. */
interface CoverHit {
  name: string;
  purpose: string;
  scopeLabel: "project" | "user";
  status: string;
  call: string | null;
  pattern: string;
}

/** Report the redirect decision for one command; returns the process exit code. @internal */
export function _runCheck(command: string): number {
  const root = _projectRoot();
  const home = _resolveHome();
  const userStateDir = home ? _userStateDir(home, process.env, process.platform) : null;
  const legacyStateDir = home ? _legacyUserStateDir(home) : null;
  // The notice explains how files left at home are interpreted without changing project lookup.
  if (legacyStateDir && userStateDir && (
    existsSync(join(legacyStateDir, "registry.json")) || existsSync(join(legacyStateDir, "config.json"))
  )) {
    process.stderr.write(
      `Toolfab now reads user state from ${userStateDir}. Files left in ~/.claude/toolfab act as the home directory's project files. ` +
      "Move personal files out of that directory, then re-draft and approve personal tools with --user.\n",
    );
  }
  const projectRegistryPath = _registryPathFor(root);
  const userRegistryPath = userStateDir ? join(userStateDir, "registry.json") : null;
  const projectStateDir = join(root, ".claude", "toolfab");
  const homeProject = home !== null && _sameFile(root, home);
  const projectConfigPath = join(projectStateDir, "config.json");
  const userConfigPath = userStateDir ? join(userStateDir, "config.json") : null;
  // A configured or symlinked registry shared by both scopes uses user-relative paths.
  const projectIsUser = userRegistryPath !== null && _sameFile(projectRegistryPath, userRegistryPath);
  // The hook decides this for the config files on their own, so a project
  // that shares only its registry file with the user scope keeps its config.
  const projectConfigIsUser = userConfigPath !== null && _sameFile(projectConfigPath, userConfigPath);
  const watchlist = _effectiveWatchlist(projectConfigIsUser ? null : userConfigPath, projectConfigPath);
  const watchedBy = watchlist.find((p) => _safeTest(_toRegExp(p.pattern, "m"), command));

  const scopes: { label: "project" | "user"; regPath: string; userScope: boolean }[] = [];
  if (!projectIsUser) scopes.push({ label: "project", regPath: projectRegistryPath, userScope: false });
  if (userRegistryPath) scopes.push({ label: "user", regPath: userRegistryPath, userScope: true });

  const hits: CoverHit[] = [];
  const invalid: string[] = [];
  const migrations: string[] = [];
  const pending: string[] = [];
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
      const identity = _registeredToolName(tool);
      if (typeof tool.path !== "string") {
        invalid.push(`${_metadataText(identity)}: path is not a string, so the hook ignores this tool.`);
        continue;
      }
      if (s.label === "user") {
        // The hook ignores a user tool whose path is outside the live namespace, and one
        // that a project tool of the same name shadows.
        if (!_normalizeUserRegistryPath(tool.path)) {
          invalid.push(
            `${_metadataText(identity)}: personal tool path "${_metadataText(tool.path)}" is not ${_USER_LIVE_DIR}/<name>, ` +
              `so the hook ignores this tool.`,
          );
          continue;
        }
      } else {
        if (homeProject && _isLegacyUserRegistryPath(tool.path)) continue;
        projectNames.add(identity);
      }
      const migration = _replacementMigrationProblem(tool, s.userScope);
      if (migration) migrations.push(`${_metadataText(identity)} (${s.label}): ${migration}`);
      const staged = _readStagedDraft(tool.staged);
      if (staged) {
        const declaration = _pendingReplaces(tool, staged);
        const prefixes = _readReplaces(declaration);
        if (prefixes) pending.push(`${_metadataText(identity)} (${s.label}): ${prefixes.map(({ text }) => `\`${text}\``).join(", ")}`);
        else if (declaration !== undefined) invalid.push(`${_metadataText(identity)}: replaces must be a non-empty list of one-line prefixes.`);
      }
      // Shadowing affects redirect selection, not declarations awaiting approval.
      if (s.label === "user" && projectNames.has(identity)) continue;
      const covers: unknown[] = Array.isArray(tool.covers) ? tool.covers : [];
      for (const entry of covers) {
        const pattern = coverPattern(entry);
        if (pattern === null) continue;
        const re = _toRegExp(pattern);
        if (!re) {
          invalid.push(`${_metadataText(identity)}: covers "${pattern}" is not a valid regular expression, so it never matches.`);
          continue;
        }
        if (!_safeTest(re, command)) continue;
        hits.push({
          name: _metadataText(identity),
          purpose: _metadataText(tool.purpose || "see the registry"),
          scopeLabel: s.label,
          status: typeof tool.status === "string" ? tool.status : "unknown",
          call: callFor(tool, s.userScope ? userStateDir : null),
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
      const guidance = h.call === null
        ? `${h.purpose}. ${_unsupportedInvocationPathNote(h.scopeLabel === "user")}`
        : `runs as \`${h.call}\``;
      lines.push(`  - ${h.name} (${h.scopeLabel}, ${h.status}) via \`${h.pattern}\`; ${guidance}`);
    }
  }
  for (const note of invalid) lines.push(`Warning: ${note}`);
  if (pending.length) {
    lines.push("Pending replaces (recorded for approval; the hook currently uses covers):");
    for (const declaration of pending) lines.push(`  - ${declaration}`);
  }
  lines.push("");

  const approved = hits.find((h) => h.status === "approved");
  const firstHit = hits[0];
  if (watchedBy && approved) {
    lines.push(approved.call === null
      ? `Result: the hook would deny this command because the approved ${approved.name} tool covers it.`
      : `Result: the hook would redirect this command to \`${approved.call}\` (the approved ${approved.name} tool).`);
  } else if (watchedBy && firstHit) {
    const afterApproval = firstHit.call === null
      ? "The hook will deny this command once the covering tool is approved."
      : `It will redirect to \`${firstHit.call}\` once approved (the ${firstHit.name} tool is ${firstHit.status}).`;
    lines.push(`Result: passes through to the normal permission flow today. ${afterApproval}`);
  } else if (watchedBy) {
    lines.push("Result: passes through to the normal permission flow (watched, but no tool covers it).");
  } else if (hits.length > 0) {
    lines.push(
      `Result: passes through to the normal permission flow. Covers only take effect for watched commands. ` +
        `To make the hook redirect it, add a watchlist pattern, for example:\n` +
        `  ${_suggestToolfabCommand(`draft ${_formatPathArgument(hits[0]?.name ?? "<name>")}${hits[0]?.scopeLabel === "user" ? " --user" : ""} --watch ${_formatPathArgument(hits[0]?.pattern ?? "<regex>")}`)}`,
    );
  } else {
    lines.push("Result: passes through to the normal permission flow.");
  }
  for (const note of migrations) process.stderr.write(`Warning: ${note}\n`);
  process.stdout.write(lines.join("\n") + "\n");
  return 0;
}

/**
 * Mirror the redirect's invocation: use a name when the host sets up the CLI
 * and a run rule applies or the user path needs quoting. Withhold a direct
 * spelling that the hook cannot check.
 */
function callFor(tool: _ToolEntry, userToolsDir: string | null): string | null {
  const raw = typeof tool.path === "string" ? tool.path : "";
  const path = userToolsDir ? join(userToolsDir, raw.trim()) : hookProjectDisplayPath(raw);
  const hostUsesRunRule =
    !!(process.env["CLAUDE_PROJECT_DIR"] || process.env["TOOLFAB_PROJECT_DIR"]) &&
    !process.env["CURSOR_PROJECT_DIR"] &&
    !process.env["CURSOR_PLUGIN_ROOT"];
  const needsQuoting = _needsInvocationPathQuoting(path);
  const identity = _registeredToolName(tool);
  const name = typeof identity === "string" && _TOOL_NAME.test(identity) ? identity : null;
  const byName = hostUsesRunRule && name !== null && (
    tool.permissionRule === _runRuleFor(name) || (userToolsDir !== null && needsQuoting)
  );
  if (!byName && needsQuoting) return null;
  const shown = byName ? `toolfab run ${name}` : path;
  const args = typeof tool.args === "string" && tool.args ? ` ${tool.args}` : "";
  return `${shown}${args}`;
}
