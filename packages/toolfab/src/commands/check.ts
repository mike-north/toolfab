/**
 * `toolfab check "<command>"` — explain what the PreToolUse hook's redirect
 * step would do with a command, including the matching registry prefix and
 * any pending draft that would match after approval. It is read-only.
 */
import { _registeredToolName, _runRuleFor, _TOOL_NAME } from "../lib/run-rule.js";
import { existsSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { _needsInvocationPathQuoting, _unsupportedInvocationPathNote } from "../lib/invocation-path.js";
import { _isPlainObject, _metadataText, _pendingReplaces, _readJsonOrNull, _readStagedDraft, type _ToolEntry } from "../lib/registry.js";
import { _replacementMigrationProblem } from "../lib/replacement-migration.js";
import { _isLegacyUserRegistryPath, _legacyUserStateDir, _normalizeUserRegistryPath, _projectRoot, _registryPathFor, _resolveHome, _sameFile, _USER_LIVE_DIR, _userStateDir } from "../lib/scope.js";
import { _invokesApprovedTool, _matchReplacement, _readReplaces, _replacementArgv, type _ReplacementPrefix } from "../lib/replaces.js";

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
 * the command matches the rule instead of prompting.
 */
function hookProjectDisplayPath(path: string): string {
  // Like the hook, keep `./` when dropping it would leave a bare name (looked
  // up on PATH) or an absolute path.
  if (!path.startsWith("./")) return path;
  const rest = path.slice(2);
  return rest.includes("/") && !rest.startsWith("/") ? rest : path;
}

/** One matching registration, even when its path cannot be offered as an invocation. */
interface ReplacementHit {
  name: string;
  purpose: string;
  scopeLabel: "project" | "user";
  status: string;
  call: string | null;
  prefix: string;
}

/** Scope and prefixes are resolved before matching any command, including exclusions for approved tools. */
interface ReplacementRegistration {
  tool: _ToolEntry;
  identity: unknown;
  path: string;
  root: string;
  scopeLabel: "project" | "user";
  status: string;
  ready: readonly _ReplacementPrefix[] | null;
  pending: readonly _ReplacementPrefix[] | null;
}

/** Report the redirect decision for one command; returns the process exit code. @internal */
export function _runCheck(command: string): number {
  const root = _projectRoot();
  const home = _resolveHome();
  const userStateDir = home ? _userStateDir(home, process.env, process.platform) : null;
  const legacyStateDir = home ? _legacyUserStateDir(home) : null;
  // The notice explains how files left at home are interpreted without changing project lookup.
  if (legacyStateDir && userStateDir && existsSync(join(legacyStateDir, "registry.json"))) {
    process.stderr.write(
      `Toolfab now reads user state from ${userStateDir}. Files left in ~/.claude/toolfab act as the home directory's project files. ` +
      "Move personal files out of that directory, then re-draft and approve personal tools with --user.\n",
    );
  }
  const projectRegistryPath = _registryPathFor(root);
  const userRegistryPath = userStateDir ? join(userStateDir, "registry.json") : null;
  const homeProject = home !== null && _sameFile(root, home);
  // A configured or symlinked registry shared by both scopes uses user-relative paths.
  const projectIsUser = userRegistryPath !== null && _sameFile(projectRegistryPath, userRegistryPath);
  const scopes: { label: "project" | "user"; regPath: string; userScope: boolean }[] = [];
  if (!projectIsUser) scopes.push({ label: "project", regPath: projectRegistryPath, userScope: false });
  if (userRegistryPath) scopes.push({ label: "user", regPath: userRegistryPath, userScope: true });

  const registrations: ReplacementRegistration[] = [];
  const stagedDeclarations: string[] = [];
  const invalid: string[] = [];
  const migrations: string[] = [];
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
      const name = _metadataText(identity);
      if (typeof tool.path !== "string") {
        invalid.push(`${name}: path is not a string, so the hook ignores this tool.`);
        continue;
      }
      const shadowed = s.userScope && projectNames.has(identity);
      if (s.label === "user") {
        // The hook ignores a user tool whose path is outside the live namespace, and one
        // that a project tool of the same name shadows.
        if (!_normalizeUserRegistryPath(tool.path)) {
          invalid.push(
            `${name}: personal tool path "${_metadataText(tool.path)}" is not ${_USER_LIVE_DIR}/<name>, ` +
              `so the hook ignores this tool.`,
          );
          continue;
        }
      } else {
        if (homeProject && _isLegacyUserRegistryPath(tool.path)) continue;
        projectNames.add(identity);
      }
      const status = typeof tool.status === "string" ? tool.status : "unknown";
      const staged = _readStagedDraft(tool.staged);
      const awaitingApproval = status !== "approved" && staged !== null;
      const declaration = awaitingApproval ? _pendingReplaces(tool, staged) : tool.replaces;
      const replacements = _readReplaces(declaration);
      const migration = _replacementMigrationProblem(tool, s.userScope);
      if (migration) {
        migrations.push(`${name} (${s.label}): ${migration}`);
      } else if (tool.status === "approved" && tool.replaces === undefined) {
        invalid.push(`${name} (${s.label}): no replaces declaration. Add replaces by re-drafting and approving this tool.`);
      } else if (declaration !== undefined && replacements === null) {
        invalid.push(`${name}: replaces must be a non-empty list of one-line prefixes.`);
      }
      const pending = status === "approved" && staged?.replaces !== undefined ? _readReplaces(staged.replaces) : null;
      const stagedPrefixes = awaitingApproval ? replacements : pending;
      // Name shadowing controls redirect selection. Both scopes can have staged work.
      if (stagedPrefixes) {
        stagedDeclarations.push(`${name} (${s.label}): ${stagedPrefixes.map(({ text }) => `\`${text}\``).join(", ")}`);
      }
      if (shadowed) continue;
      registrations.push({
        tool, identity, path: s.userScope ? _normalizeUserRegistryPath(tool.path) ?? tool.path : tool.path,
        root: s.userScope ? userStateDir ?? root : root,
        scopeLabel: s.label,
        status: awaitingApproval ? "draft" : status,
        ready: replacements,
        pending,
      });
    }
  }

  const targets = registrations.filter(({ status }) => status === "approved");
  const cwd = process.cwd();
  const fromRoot = relative(root, cwd);
  const nestedRoot = fromRoot && fromRoot !== ".." && !fromRoot.startsWith("../") && !isAbsolute(fromRoot) ? root : null;
  const invocations = _replacementArgv(command, (argv, directory) => _invokesApprovedTool(argv, targets, directory), cwd);
  const hits: ReplacementHit[] = [];
  for (const { tool, identity, scopeLabel, status, ready, pending } of registrations) {
    for (const [prefixes, state] of [[ready, status], [pending, "pending revision"]] as const) {
      const match = _matchReplacement(prefixes, invocations);
      if (!match) continue;
      hits.push({
        name: _metadataText(identity),
        purpose: _metadataText(tool.purpose || "see the registry"),
        scopeLabel,
        status: state,
        call: callFor(tool, identity, scopeLabel === "user" ? userStateDir : null, state === "draft" || state === "pending revision", nestedRoot),
        prefix: match.text,
      });
    }
  }

  const lines: string[] = [
    `Command: ${command}`,
    "(This checks the hook's redirect step only. A command that runs a registered tool's own path is decided by that tool's status and pin; see toolfab verify.)",
    "",
  ];
  if (hits.length === 0) {
    lines.push("No replaces prefix matches this command.");
  } else {
    lines.push("Matching replaces prefixes:");
    for (const h of hits) {
      const guidance = h.call === null
        ? `${h.purpose}. ${_unsupportedInvocationPathNote(h.scopeLabel === "user")}`
        : `runs as \`${h.call}\``;
      lines.push(`  - ${h.name} (${h.scopeLabel}, ${h.status}) via \`${h.prefix}\`; ${guidance}`);
    }
  }
  if (stagedDeclarations.length > 0) lines.push("Staged replaces declarations:", ...stagedDeclarations.map((text) => `  - ${text}`));
  for (const note of invalid) lines.push(`Warning: ${note}`);
  for (const migration of migrations) lines.push(`Error: ${migration}`);
  lines.push("");

  const approved = hits.find((h) => h.status === "approved");
  const draft = hits.find((h) => h.status === "draft" || h.status === "pending revision");
  if (approved) {
    lines.push(approved.call === null
      ? `Result: the hook would deny this command because the approved ${approved.name} tool replaces it.`
      : `Result: the hook would redirect this command to \`${approved.call}\` (the approved ${approved.name} tool).`);
  } else if (draft) {
    const afterApproval = draft.call === null
      ? "The hook will deny this command once the matching draft is approved."
      : `It will redirect to \`${draft.call}\` once approved (the ${draft.name} tool has a ${draft.status}).`;
    lines.push(`Result: passes through to the normal permission flow today. ${afterApproval}`);
  } else {
    lines.push("Result: passes through to the normal permission flow.");
  }
  process.stdout.write(lines.join("\n") + "\n");
  return migrations.length > 0 ? 1 : 0;
}

/**
 * Mirror the redirect's invocation: use a name when the host sets up the CLI
 * and a run rule applies or the user path needs quoting. A pending match
 * previews the run rule that approval will grant.
 */
function callFor(tool: _ToolEntry, identity: unknown, userToolsDir: string | null, pendingApproval: boolean, nestedRoot: string | null): string | null {
  const raw = typeof tool.path === "string" ? tool.path : "";
  const path = userToolsDir ? join(userToolsDir, raw.trim()) : nestedRoot ? resolve(nestedRoot, raw) : hookProjectDisplayPath(raw);
  // CODEX_HOME selects a config directory. The hook identifies a Codex
  // invocation by its event payload, so this variable does not override a Claude session binding.
  const hostUsesRunRule =
    !!(process.env["CLAUDE_PROJECT_DIR"] || process.env["TOOLFAB_PROJECT_DIR"]) &&
    !process.env["CURSOR_PROJECT_DIR"] &&
    !process.env["CURSOR_PLUGIN_ROOT"];
  const needsQuoting = _needsInvocationPathQuoting(path);
  const name = typeof identity === "string" && _TOOL_NAME.test(identity) ? identity : null;
  const byName = hostUsesRunRule && name !== null && (
    pendingApproval || tool.permissionRule === _runRuleFor(name) || (userToolsDir !== null && needsQuoting)
  );
  if (!byName && needsQuoting) return null;
  const shown = byName ? `toolfab run ${name}` : path;
  const args = typeof tool.args === "string" && tool.args ? ` ${tool.args}` : "";
  return `${shown}${args}`;
}
