/**
 * `toolfab list` — deterministic inventory of the registry across both
 * scopes, plus hash-drift status and pending staged drafts, emitted as
 * relay-markdown (docs/toolfab/cli-surface.md §Output model): the agent
 * copies this verbatim into chat; nothing here is composed per-run in prose.
 */
import { existsSync, lstatSync, opendirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { _registeredToolName, _TOOL_NAME } from "../lib/run-rule.js";
import { _readRegistry, _isPlainObject, _readStagedDraft, _metadataText, type _Registry, type _ToolEntry, type _StagedDraft } from "../lib/registry.js";
import {
  _isQuarantinedRegistryPath,
  _isLegacyUserRegistryPath,
  _USER_LIVE_DIR,
  _registryPathFor,
  _resolveHome,
  _resolveScope,
  _sameFile,
  _userRegistryPath,
  _userStateDir,
  type _Scope,
} from "../lib/scope.js";
import { _inspectionReason, _readRegularFile } from "../lib/read-regular.js";
import { _sha256OfBytes } from "../lib/fsutil.js";
import { _verifyTool, type _VerifyLine, type _VerifyStatus } from "./verify.js";
import { _createRunLookup, _hostNamesProject, _runRefusal, _selectRunTool, _sessionProjectDir, type _RegistrySnapshot } from "./run.js";
import { _formatPathArgument } from "../lib/invocation-path.js";
import { _inBoundSession, _runToolCommand, _suggestToolfabCommand } from "../lib/suggested-command.js";
import { _fencedCommand } from "../lib/command-markdown.js";
import { _validExample } from "../lib/example.js";

/** List distinguishes an unreadable approved file from a missing file. */
type ListVerifyStatus = _VerifyStatus | "UNINSPECTED";

/** Pending draft state compares staged bytes with the existing live artifact and its recorded pin. */
/** @internal */
export type _DriftState = "pending" | "live-drifted-too" | "staged-missing" | "new";

/** One scope's inventory distinguishes absent registries, malformed registries, live integrity and staged drift. @internal */
export interface _ScopeReport {
  label: string;
  regPath: string;
  parseError: boolean;
  malformed: boolean;
  absent: boolean;
  inventory: _Inventory;
  tools: {
    entry: _ToolEntry;
    identity: unknown;
    verify: _VerifyStatus | "UNINSPECTED";
    verifiedPath: string;
    name: string;
    path: string;
    status: string;
    integrity: _VerifyStatus | "UNINSPECTED";
    purpose: string;
    usage: string;
    run: string | null;
    shadowed: boolean;
    duplicate: boolean;
    malformed: boolean;
    identityUncertain: boolean;
    malformedMatch: boolean;
  }[];
  drafts: {
    entry: _ToolEntry;
    identity: unknown;
    staged: _StagedDraft;
    name: string;
    note: string;
    since: string;
    state: _DriftState;
  }[];
}

/** Files found and paths that could not be inspected, relative to the project or absolute for user state. */
/** @internal */
export interface _Inventory {
  files: string[];
  fileEncodings?: { index: number; pathBytesBase64: string }[];
  uninspected: { path: string; reason: string; pathBytesBase64?: string }[];
}

/** Limit work across all scopes, including repeated links and very large directories. */
const MAX_INVENTORY_ENTRIES = 10_000;

interface ScanBudget {
  examined: number;
  directories: Map<string, string>;
}

/** Identify filesystem bytes with equivalent Windows separators represented alike. @internal */
export function _inventoryPathKey(path: Buffer, platform: NodeJS.Platform = process.platform): string {
  if (platform !== "win32") return path.toString("hex");
  const normalized = Buffer.from(path);
  for (let i = 0; i < normalized.length; i++) if (normalized[i] === 0x2f) normalized[i] = 0x5c;
  return normalized.toString("hex");
}

/** Form a displayed inventory child path. @internal */
export function _inventoryDisplayChild(parent: string, name: string, joinPath: typeof join = join): string {
  return joinPath(parent, name);
}

/** Inspect each real directory once, retaining explicit notices for paths not fully inspected. */
function inspectDirectories(kind: "project" | "user", root: string, stateDir: string, scope: _Scope | null, registry: _Registry | null, budget: ScanBudget): _Inventory {
  const claimed = new Set<string>();
  if (scope) for (const entry of registry?.tools ?? []) {
    if (!entry) continue;
    const live = scope.normalizeRegistered(entry.path);
    if (live) claimed.add(_inventoryPathKey(Buffer.from(resolve(scope.scriptAbs(live)))));
    const stagedPath = scope.normalizeStaged(_readStagedDraft(entry.staged)?.path);
    if (stagedPath) claimed.add(_inventoryPathKey(Buffer.from(resolve(scope.stagedAbs(stagedPath)))));
  }
  const directories = kind === "project"
    ? [join(root, "scripts", _USER_LIVE_DIR), join(root, "scripts", "agent-tools"), join(stateDir, "staging")]
    : [join(stateDir, _USER_LIVE_DIR), join(stateDir, "staging")];
  const inventory: _Inventory = { files: [], uninspected: [] };
  const display = (path: string): string => kind === "project" ? relative(root, path) : path;
  const encodedFiles = new Map<number, string>();
  const rootPath = resolve(root);
  const rootPrefix = Buffer.from(rootPath.endsWith(sep) ? rootPath : rootPath + sep);
  const bytesForDisplay = (path: Buffer): Buffer => kind === "project" && path.subarray(0, rootPrefix.length).equals(rootPrefix) ? path.subarray(rootPrefix.length) : path;
  const identity = (path: Buffer, invalid: boolean): { pathBytesBase64?: string } => invalid ? { pathBytesBase64: bytesForDisplay(path).toString("base64") } : {};
  const failure = (shown: string, error: unknown, path: Buffer, invalid: boolean): void => {
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory.uninspected.push({ path: display(shown), reason, ...identity(path, invalid) });
  };
  const queue = directories.map((path) => ({ path: Buffer.from(resolve(path)), shown: resolve(path), top: true, invalid: false }));
  for (const { path, shown, top, invalid } of queue) {
    let info;
    try { info = statSync(path); } catch (error: unknown) {
      // A missing lifecycle directory is normal; a broken link is not.
      if (top && error instanceof Error && "code" in error && error.code === "ENOENT") {
        try { lstatSync(path); } catch (linkError: unknown) {
          if (linkError instanceof Error && "code" in linkError && linkError.code === "ENOENT") continue;
        }
      }
      failure(shown, error, path, invalid);
      continue;
    }
    if (!info.isDirectory()) {
      if (top) {
        inventory.uninspected.push({ path: display(shown), reason: "not a directory" });
      } else if (info.isFile() && !claimed.has(_inventoryPathKey(path))) {
        if (invalid) encodedFiles.set(inventory.files.length, bytesForDisplay(path).toString("base64"));
        inventory.files.push(display(shown));
      } else if (!info.isFile()) {
        inventory.uninspected.push({ path: display(shown), reason: "unsupported file type", ...identity(path, invalid) });
      }
      continue;
    }
    if (budget.examined >= MAX_INVENTORY_ENTRIES) {
      inventory.uninspected.push({ path: display(shown), reason: "not fully inspected: entry limit reached", ...identity(path, invalid) });
      continue;
    }
    const id = `${String(info.dev)}:${String(info.ino)}`;
    const previous = budget.directories.get(id);
    if (previous !== undefined) {
      inventory.uninspected.push({ path: display(shown), reason: `already inspected at ${displayPath(previous)}`, ...identity(path, invalid) });
      continue;
    }
    let dir;
    try {
      // Node accepts buffer names here, but its DirOptions type omits that supported encoding.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The returned name is checked before use.
      dir = opendirSync(path, { encoding: "buffer" as BufferEncoding });
    } catch (error: unknown) { failure(shown, error, path, invalid); continue; }
    budget.directories.set(id, shown);
    try {
      while (budget.examined < MAX_INVENTORY_ENTRIES) {
        const entry = dir.readSync();
        if (!entry) break;
        const name: unknown = entry.name;
        if (!Buffer.isBuffer(name)) throw new Error("directory entry is not bytes");
        budget.examined++;
        const text = name.toString("utf8");
        queue.push({
          path: Buffer.concat([path, Buffer.from(sep), name]),
          shown: _inventoryDisplayChild(shown, text),
          top: false,
          invalid: invalid || !Buffer.from(text).equals(name),
        });
      }
      if (budget.examined >= MAX_INVENTORY_ENTRIES) {
        inventory.uninspected.push({ path: display(shown), reason: "not fully inspected: entry limit reached", ...identity(path, invalid) });
      }
    } catch (error: unknown) { failure(shown, error, path, invalid); }
    finally { dir.closeSync(); }
  }
  const sorted = inventory.files.map((path, index) => ({ path, bytes: encodedFiles.get(index) })).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  inventory.files = sorted.map((item) => item.path);
  const fileEncodings = sorted.flatMap((item, index) => item.bytes === undefined ? [] : [{ index, pathBytesBase64: item.bytes }]);
  if (fileEncodings.length) inventory.fileEncodings = fileEncodings;
  inventory.uninspected.sort((a, b) => a.path.localeCompare(b.path));
  return inventory;
}

/** Encode a path without terminal controls or ambiguous escape sequences. */
function displayPath(path: string): string {
  return JSON.stringify(path).slice(1, -1).replace(/[\u007f-\u009f\u2028\u2029`|]/g, (char) =>
    `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** Optional descriptive fields are text only; malformed values carry no display metadata. */
function optionalText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Parse the registry envelope after the list-specific nonblocking read. */
function parseRegistry(parsed: unknown): _Registry | null {
  if (!_isPlainObject(parsed) || !Array.isArray(parsed["tools"])) return null;
  const tools: unknown[] = parsed["tools"];
  if (!tools.every((tool): tool is _ToolEntry | null => tool === null || _isPlainObject(tool))) return null;
  return { ...parsed, tools };
}

/** Inspect approved bytes without allowing a special file to block the inventory. */
function verifyForList(entry: _ToolEntry, scope: _Scope): Omit<_VerifyLine, "status"> & { status: ListVerifyStatus; reason?: string } {
  const path = scope.normalizeRegistered(entry.path);
  const identity = _registeredToolName(entry);
  if (entry.status !== "approved" || !path || (typeof entry.name === "string" && entry.name !== identity)) return _verifyTool(entry, scope);
  const name = _metadataText(identity ?? "(unnamed)");
  try {
    const sha = _sha256OfBytes(_readRegularFile(scope.scriptAbs(path)));
    return { status: sha === entry.approvedSha256 ? "OK" : "DRIFTED", name, path };
  } catch (error: unknown) {
    const reason = _inspectionReason(error);
    return reason === "ENOENT" ? { status: "MISSING", name, path } : { status: "UNINSPECTED", name, path, reason };
  }
}

/** A successful lookup establishes a unique registered name within its scope. */
function sameRegistryEntry(left: _ToolEntry, right: _ToolEntry): boolean {
  return _registeredToolName(left) === _registeredToolName(right) && left.path === right.path;
}

/** Observe a scope without repairing or changing it; unreadable data becomes a reportable condition. */
function buildScopeReport(label: string, scope: _Scope, budget: ScanBudget, followRegistryLink: boolean, snapshots: Map<string, _RegistrySnapshot>): _ScopeReport {
  const regPath = scope.regPath;
  const snapshotKey = resolve(regPath);
  snapshots.set(snapshotKey, { status: "absent" });
  try {
    lstatSync(regPath);
  } catch (error: unknown) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { label, regPath, parseError: false, malformed: false, absent: true, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
    }
    const inventory = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory.uninspected.push({ path: regPath, reason });
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory, tools: [], drafts: [] };
  }
  try {
    if (!statSync(regPath).isFile()) {
      snapshots.set(snapshotKey, { status: "invalid" });
      const inventory = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
      inventory.uninspected.push({ path: regPath, reason: "not a regular file" });
      return { label, regPath, parseError: true, malformed: false, absent: false, inventory, tools: [], drafts: [] };
    }
  } catch (error: unknown) {
    const inventory = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory.uninspected.push({ path: regPath, reason });
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory, tools: [], drafts: [] };
  }
  let registry: _Registry | null;
  try {
    const bytes = _readRegularFile(regPath);
    let parsed: unknown;
    try { parsed = JSON.parse(bytes.toString("utf8")); } catch { parsed = null; }
    registry = parseRegistry(parsed);
  } catch (error: unknown) {
    snapshots.set(snapshotKey, { status: "invalid" });
    const inventory = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget);
    inventory.uninspected.push({ path: regPath, reason: _inspectionReason(error) });
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory, tools: [], drafts: [] };
  }
  if (!registry) {
    snapshots.set(snapshotKey, { status: "invalid" });
    // Distinguish "file exists but won't parse" — the hook fails open on a
    // malformed registry, so the redirect and tamper block are silently
    // disarmed for this scope until the JSON is fixed. Surface prominently.
    return { label, regPath, parseError: true, malformed: false, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }

  snapshots.set(snapshotKey, { status: "present", registry });
  const entries = followRegistryLink
    ? registry.tools.filter((tool) => !_isQuarantinedRegistryPath(tool?.path, scope.kind, scope.homeProject))
    : scope.homeProject ? registry.tools.filter((tool) => !_isLegacyUserRegistryPath(tool?.path)) : registry.tools;
  const tools = entries
    .filter((t): t is _ToolEntry => Boolean(t))
    .map((entry) => {
      const line = verifyForList(entry, scope);
      const identity = _registeredToolName(entry);
      return {
        entry, identity, verify: line.status, verifiedPath: line.path, inspectionReason: line.reason,
        name: _metadataText(identity ?? ""), path: scope.kind === "user" && typeof entry.path === "string" ? entry.path.trim() : _metadataText(entry.path ?? ""), status: _metadataText(entry.status ?? ""),
        integrity: line.status, purpose: optionalText(entry.purpose), usage: optionalText(entry.args),
        run: typeof entry.name === "string" && typeof entry.path === "string" && typeof entry.status === "string" && entry.status === "approved" && scope.normalizeRegistered(entry.path) !== null ? runLine(identity, null) : null,
        shadowed: false, duplicate: false, identityUncertain: false, malformedMatch: false,
        malformed: typeof entry.name !== "string" || typeof entry.path !== "string" || typeof entry.status !== "string",
      };
    });

  const draftEntries = entries.flatMap((entry) => {
    if (entry === null) return [];
    const staged = _readStagedDraft(entry.staged);
    return staged ? [{ entry, staged }] : [];
  });
  const drafts = draftEntries.map(({ entry, staged }) => {
      // Three-way drift state (commands/list.md step 5): the pinned hash vs.
      // the live file's on-disk hash vs. the staged file's on-disk hash. The
      // staged hash is computed from disk — staged.sha256 is advisory
      // bookkeeping and never trusted.
      const stagedRel = scope.normalizeStaged(staged.path);
      const stagedAbs = stagedRel ? scope.stagedAbs(stagedRel) : null;
      let state: _DriftState;
      if (!stagedAbs || !existsSync(stagedAbs)) {
        state = "staged-missing";
      } else if (entry.status !== "approved") {
        state = "new";
      } else {
        const line = verifyForList(entry, scope);
        state = line.status === "OK" ? "pending" : "live-drifted-too";
      }
      const identity = _registeredToolName(entry);
      return { entry, identity, staged, name: _metadataText(identity ?? ""), note: optionalText(staged.note), since: optionalText(staged.since), state };
    });

  const inventory = inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, registry, budget);
  for (const tool of tools) {
    if (tool.status !== "approved") continue;
    const normalized = scope.normalizeRegistered(tool.entry.path);
    if (!normalized) continue;
    const absolute = scope.scriptAbs(normalized);
    const path = scope.kind === "project" ? relative(scope.root, absolute) : absolute;
    if (tool.inspectionReason && !inventory.uninspected.some((item) => item.path === path)) inventory.uninspected.push({ path, reason: tool.inspectionReason });
    try {
      if (!statSync(absolute).isFile() && !inventory.uninspected.some((item) => item.path === path)) {
        inventory.uninspected.push({ path, reason: "unsupported file type" });
      }
    } catch (error: unknown) {
      const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
      if (reason !== "ENOENT" && !inventory.uninspected.some((item) => item.path === path)) inventory.uninspected.push({ path, reason });
    }
  }
  inventory.uninspected.sort((a, b) => a.path.localeCompare(b.path));
  return { label, regPath, parseError: false, malformed: tools.some((tool) => tool.malformed), absent: false, inventory, tools, drafts };
}

/** Neutralize characters that would break a markdown table cell or escape an
 * inline-code span: controls and pipes are escaped; backticks are replaced with a
 * straight quote because several cells are rendered inside `…` spans, where a
 * backtick cannot be backslash-escaped and would terminate the span (letting
 * registry-controlled text inject into the relay-markdown). */
function mdEscape(value: unknown): string {
  return _metadataText(value ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`)
    .replace(/`/g, "'")
    .replace(/\|/g, "\\|")
    .replace(/\n/g, " ");
}

/** A path with control characters would not survive being copied from a displayed command. */
function pathUnprintable(path: string): boolean {
  return /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(path.replaceAll("\n", ""));
}

/** Name the project when run cannot find it by itself, as in a plain terminal. */
function runCommand(name: string, explicitProject: string | null): string {
  return explicitProject === null ? _runToolCommand(name) : _suggestToolfabCommand(`run --project ${_formatPathArgument(explicitProject)} ${name}`);
}

/** Form an invocation only from a shell-safe registered identity; usage is descriptive metadata. */
function runLine(identity: unknown, explicitProject: string | null): string | null {
  if (typeof identity !== "string" || !/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(identity)) return null;
  if (explicitProject !== null && pathUnprintable(explicitProject)) return null;
  return runCommand(identity, explicitProject);
}

/** Render already-observed scope facts as escaped relay markdown for the author and reviewer. */
function renderScope(report: _ScopeReport): string[] {
  const lines: string[] = [];
  const addHint = (): void => {
    lines.push("Create one:", "", _fencedCommand(_suggestToolfabCommand("draft my-tool --example 'npx toolfab run my-tool --help'")));
  };
  lines.push(`## ${report.label} tools`);
  lines.push("");
  if (report.parseError) {
    const unreadable = report.inventory.uninspected.find((item) => item.path === report.regPath);
    if (unreadable) {
      lines.push(`**UNINSPECTED:** registry at \`${displayPath(report.regPath)}\` could not be read (${unreadable.reason}).`, "");
      return lines;
    }
    lines.push(
      `**PARSE ERROR:** \`${displayPath(report.regPath)}\` exists but does not parse as a registry ` +
        `(malformed JSON or missing \`tools\` array). The hook fails open on a malformed ` +
        `registry, so the redirect and tamper block for this scope are silently disarmed ` +
        `until the JSON is fixed.`,
    );
    lines.push("");
    return lines;
  }
  if (report.absent) {
    lines.push(`No registry at \`${displayPath(report.regPath)}\` — no ${report.label.toLowerCase()} tools registered.`);
    if (report.label === "Project") addHint();
    lines.push("");
    return lines;
  }
  if (report.malformed) {
    lines.push(`**Warning:** registry at \`${displayPath(report.regPath)}\` has malformed required tool fields.`, "");
  }
  if (report.tools.length === 0) {
    lines.push(`Registry present at \`${displayPath(report.regPath)}\` but it lists no tools.`);
    if (report.label === "Project") addHint();
    lines.push("");
    return lines;
  }
  lines.push(`| name | path | status | integrity | purpose | args | run |`);
  lines.push(`|---|---|---|---|---|---|---|`);
  const commandsBelow: { name: string; command: string }[] = [];
  for (const t of report.tools) {
    const shadowNote = (t.shadowed ? " (shadowed by project tool)" : "") + (t.duplicate ? " (duplicate name)" : "") + (t.malformed ? " (malformed)" : "") + (t.identityUncertain ? " (identity uncertain)" : "") + (t.malformedMatch ? " (malformed matching entry)" : "");
    const command = t.run ?? "";
    if (command) commandsBelow.push({ name: t.name, command });
    const runCell = command ? "see below" : "``";
    lines.push(
      `| ${mdEscape(t.name)}${shadowNote} | \`${displayPath(t.path)}\` | ${mdEscape(t.status)} | ` +
        `${t.integrity} | ${mdEscape(t.purpose)} | \`${mdEscape(t.usage)}\` | ${runCell} |`,
    );
  }
  lines.push("");
  for (const { name, command } of commandsBelow) {
    lines.push(`Run ${mdEscape(name)}:`, "", _fencedCommand(command), "");
  }
  if (report.drafts.length > 0) {
    lines.push(`### Pending drafts (${report.label.toLowerCase()} scope)`);
    lines.push("");
    lines.push(`| name | note | since | state |`);
    lines.push(`|---|---|---|---|`);
    for (const d of report.drafts) {
      lines.push(
        `| ${mdEscape(d.name)} | ${mdEscape(d.note)} | ${mdEscape(d.since)} | ${d.state} |`,
      );
    }
    lines.push("");
    if (d3(report.drafts, "live-drifted-too")) {
      lines.push(
        `**Warning:** at least one entry is \`live-drifted-too\` — live itself no longer matches its pin, ` +
          `so promoting now would be reviewing a stale diff. Re-verify live first.`,
      );
      lines.push("");
    }
    if (d3(report.drafts, "staged-missing")) {
      lines.push(
        `**Warning:** at least one entry is \`staged-missing\` — the registry claims a pending draft ` +
          `whose staged file does not exist on disk.`,
      );
      lines.push("");
    }
  }
  return lines;
}

/** Detect whether a draft state needs its explanatory warning in a scope report. */
function d3(drafts: _ScopeReport["drafts"], state: _DriftState): boolean {
  return drafts.some((d) => d.state === state);
}

/** Count each live entry once under its observed integrity state. */
function countByStatus(report: _ScopeReport): Record<ListVerifyStatus, number> {
  const counts: Record<ListVerifyStatus, number> = { OK: 0, DRIFTED: 0, MISSING: 0, UNINSPECTED: 0, RENAMED: 0, draft: 0, retired: 0 };
  for (const t of report.tools) counts[t.verify] += 1;
  return counts;
}

/** Summarize scope observations without treating pending drafts as approved live tools. */
function summaryLine(label: string, report: _ScopeReport): string {
  const c = countByStatus(report);
  return (
    `- **${label}**: ${String(report.tools.length)} tool(s) — ` +
    `${String(c.OK)} OK, ${String(c.DRIFTED)} drifted, ${String(c.MISSING)} missing, ` +
    (c.RENAMED ? `${String(c.RENAMED)} renamed, ` : "") +
    (c.UNINSPECTED ? `${String(c.UNINSPECTED)} uninspected, ` : "") +
    `${String(c.draft)} draft, ${String(c.retired)} retired; ${String(report.drafts.length)} pending draft(s).`
  );
}

/** Collect observations once, including a registry shared by both scopes. @internal */
export function _collectList(root = _sessionProjectDir() ?? process.cwd(), resolveForRun = true): { reports: _ScopeReport[]; conflated: boolean; extraInventory: _Inventory | null } {
  const home = _resolveHome();
  const userStateDir = home ? _userStateDir(home, process.env, process.platform) : null;
  const sessionProject = _sessionProjectDir();
  const snapshots = new Map<string, _RegistrySnapshot>();

  // A shared registry stores user-relative paths and belongs in the user report.
  const userRegistry = home ? _userRegistryPath(home) : null;
  const projectAvailable = !resolveForRun || _sessionProjectDir() !== null || !_hostNamesProject();
  const conflated = projectAvailable && userRegistry !== null && _sameFile(_registryPathFor(root), userRegistry);

  const budget: ScanBudget = { examined: 0, directories: new Map() };
  const reports: _ScopeReport[] = [];
  if (!conflated && projectAvailable) {
    const projectScope = _resolveScope(false, root);
    if (projectScope.ok) reports.push(buildScopeReport("Project", projectScope.scope, budget, resolveForRun, snapshots));
  }
  const userScope = _resolveScope(true);
  if (userScope.ok) reports.push(buildScopeReport("User", userScope.scope, budget, resolveForRun, snapshots));

  const readSnapshot = (path: string): _RegistrySnapshot => {
    const key = resolve(path);
    const observed = snapshots.get(key);
    if (observed) return observed;
    let snapshot: _RegistrySnapshot;
    try {
      statSync(path);
    } catch {
      snapshot = { status: "absent" };
      snapshots.set(key, snapshot);
      return snapshot;
    }
    try {
      const parsed: unknown = JSON.parse(_readRegularFile(path).toString("utf8"));
      const registry = parseRegistry(parsed);
      snapshot = registry ? { status: "present", registry } : { status: "invalid" };
    } catch {
      snapshot = { status: "invalid" };
    }
    snapshots.set(key, snapshot);
    return snapshot;
  };
  const sessionLookup = resolveForRun && home && userStateDir ? _createRunLookup(sessionProject, home, userStateDir, readSnapshot) : null;
  const projectLookup = resolveForRun && home && userStateDir
    ? sessionProject === root && sessionLookup ? sessionLookup : _createRunLookup(root, home, userStateDir, readSnapshot) : null;

  for (const report of reports) {
    const counts = new Map<string, number>();
    for (const tool of report.tools) if (typeof tool.identity === "string") counts.set(tool.identity, (counts.get(tool.identity) ?? 0) + 1);
    for (const tool of report.tools) {
      tool.duplicate = typeof tool.identity === "string" && (counts.get(tool.identity) ?? 0) > 1;
      if (tool.duplicate) tool.run = null;
    }
  }
  const unknown = reports.some((report) => report.tools.some((tool) => typeof tool.identity !== "string"));
  const projectParseError = reports.some((report) => report.label === "Project" && report.parseError);
  const malformedNames = new Set(reports.flatMap((report) => report.tools.filter((tool) => tool.malformed && typeof tool.identity === "string").map((tool) => tool.identity)));
  for (const report of reports) for (const tool of report.tools) {
    tool.identityUncertain = unknown || (report.label === "User" && projectParseError);
    tool.malformedMatch = !tool.malformed && typeof tool.identity === "string" && malformedNames.has(tool.identity);
    if (tool.identityUncertain || tool.malformedMatch) tool.run = null;
  }
  const projectNames = new Set((reports.find((report) => report.label === "Project")?.tools ?? []).map((tool) => tool.identity));
  for (const tool of reports.find((report) => report.label === "User")?.tools ?? []) {
    tool.shadowed = typeof tool.identity === "string" && projectNames.has(tool.identity);
    if (tool.shadowed) tool.run = null;
  }
  const projectScope = _resolveScope(false, root);
  if (resolveForRun && home && userStateDir) for (const report of reports) for (const tool of report.tools) {
    if (typeof tool.identity !== "string" || !_TOOL_NAME.test(tool.identity)) continue;
    if (!sessionLookup) { tool.run = null; continue; }
    let explicitProject: string | null = null;
    let selected = _selectRunTool(tool.identity, sessionProject, home, userStateDir, sessionLookup);
    if (!selected.ok && selected.notFound && !_hostNamesProject()) {
      if (!projectLookup) { tool.run = null; continue; }
      explicitProject = root;
      selected = _selectRunTool(tool.identity, root, home, userStateDir, projectLookup);
    }
    if (!selected.ok) { tool.run = null; continue; }
    if (report.label === "User") tool.shadowed = selected.tool.scope === "project";
    if (selected.tool.scope !== report.label.toLowerCase() || !sameRegistryEntry(selected.tool.entry, tool.entry)) { tool.run = null; continue; }
    const scope = selected.tool.scope === "user" ? userScope : projectScope;
    tool.run = typeof tool.entry.name === "string" && typeof tool.entry.path === "string" && tool.entry.status === "approved" && scope.ok && scope.scope.normalizeRegistered(tool.entry.path) !== null ? runLine(tool.identity, explicitProject) : null;
  }
  const extraInventory = conflated ? inspectDirectories("project", root, join(root, ".claude", "toolfab"), null, null, budget) : null;
  return { reports, conflated, extraInventory };
}

/** Describe the entry selected by the same lookup as run. @internal */
export function _runShow(name: string, json: boolean): number {
  if (!_TOOL_NAME.test(name)) {
    process.stderr.write(`Error: "${name}" is not a tool name.\n`);
    return 127;
  }
  const home = _resolveHome();
  if (!home) {
    process.stderr.write("Error: could not resolve the home directory.\n");
    return 1;
  }
  let project = _sessionProjectDir();
  const userStateDir = _userStateDir(home, process.env, process.platform);
  let selection = _selectRunTool(name, project, home, userStateDir);
  let explicitProject: string | null = null;
  if (!selection.ok && selection.notFound && !_hostNamesProject()) {
    explicitProject = process.cwd();
    project = explicitProject;
    selection = _selectRunTool(name, project, home, userStateDir);
  }
  if (!selection.ok) {
    process.stderr.write(`${selection.error}\nSee:\n\n${_fencedCommand(_suggestToolfabCommand("list"))}\n`);
    return selection.notFound ? 127 : 1;
  }
  const selected = selection.tool;
  const scope = _resolveScope(selected.scope === "user", project ?? undefined);
  if (!scope.ok) {
    process.stderr.write(scope.error);
    return 1;
  }
  const entry = selected.entry;
  const refusal = _runRefusal(selected, name);
  const valid = _validExample(name, entry.example);
  const projectUnprintable = explicitProject !== null && pathUnprintable(explicitProject);
  // Examples are stored in one form; only the prefix shown depends on where it will run.
  const stored = _suggestToolfabCommand(`run ${name}`);
  const prefix = runCommand(name, explicitProject);
  const example = !refusal && !projectUnprintable && valid && typeof entry.example === "string"
    ? prefix + entry.example.slice(stored.length) : undefined;
  const noExample = entry.example === undefined || entry.example === null || entry.example === "";
  const exampleIssue = [
    projectUnprintable ? "Project path cannot be shown as a command." : "",
    noExample ? "No example is recorded; arguments may be required."
      : valid ? "" : "Invalid example; no usable example is recorded; arguments may be required.",
  ].filter(Boolean).join(" ");
  const reports = _collectList().reports;
  const inventory = reports.flatMap((report) => report.tools.filter((t) => t.identity === name && !t.shadowed).map((t) => ({ report, t })));
  const listed = inventory.length === 1 ? inventory[0] : undefined;
  const selectionDiffers = listed !== undefined && (listed.report.label.toLowerCase() !== selected.scope || !sameRegistryEntry(listed.t.entry, entry));
  const selectedReport = reports.find((report) => report.label.toLowerCase() === selected.scope);
  const selectedEntry = selectedReport?.tools.find((item) => item.identity === name && sameRegistryEntry(item.entry, entry));
  const draft = selectedReport?.drafts.find((item) => item.entry === selectedEntry?.entry);
  const tool = {
    name, scope: selected.scope, path: _metadataText(entry.path ?? ""), status: _metadataText(entry.status ?? ""),
    integrity: _verifyTool(entry, scope.scope).status, purpose: optionalText(entry.purpose), usage: optionalText(entry.args),
    ...(example ? { example } : {}), ...(exampleIssue ? { exampleIssue } : {}),
    ...(draft ? { pendingDraft: { note: draft.note, since: draft.since, state: draft.state } } : {}),
    toolScope: optionalText(entry.scope), run: example ?? null,
    shadowed: false, duplicate: false, malformed: false, identityUncertain: false, malformedMatch: false,
    ...(selectionDiffers ? { selectionDiffers: true } : {}),
  };
  if (json) process.stdout.write(JSON.stringify({ schemaVersion: 1, tool }) + "\n");
  else {
    const rows: [string, string][] = [["name", tool.name], ["purpose", tool.purpose], ["usage", tool.usage], ["scope", tool.toolScope], ["registry scope", tool.scope], ["status", tool.status], ["integrity", tool.integrity]];
    if (draft) rows.push(["pending draft", draft.state]);
    process.stdout.write("| field | value |\n|---|---|\n" + rows.map(([key, value]) => `| ${key} | ${mdEscape(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")} |`).join("\n") + "\n\n");
    if (selectionDiffers) process.stdout.write("Run selects a different tool than list shows.\n\n");
    if (refusal) process.stdout.write(`Not runnable: ${refusal}\n`);
    if (exampleIssue) process.stdout.write(`${exampleIssue}\n`);
    if (example) process.stdout.write(`example:\n\n${_fencedCommand(example)}\n\n`);
    if (!refusal && _inBoundSession()) process.stdout.write(`Run \`${_runToolCommand(name)}\` as a command on its own, without \`npx\`.\n`);
  }
  return 0;
}

/** Render the same observations for human and machine consumers. @internal */
export function _runList(json = false): number {
  const { reports, conflated, extraInventory } = _collectList();
  const anyBad = reports.some((r) => r.parseError || r.tools.some((t) => t.verify === "DRIFTED" || t.verify === "MISSING" || t.verify === "UNINSPECTED" || t.verify === "RENAMED"));
  if (json) {
    const scopes = reports.map((report) => ({
      scope: report.label.toLowerCase(), malformed: report.malformed,
      registry: { path: report.regPath, status: report.parseError ? "error" : report.absent ? "absent" : "present" },
      tools: report.tools.map((t) => ({
        name: t.name, scope: report.label.toLowerCase(), path: t.path,
        status: t.status, integrity: t.integrity, purpose: t.purpose, usage: t.usage, toolScope: optionalText(t.entry.scope), run: t.run,
        shadowed: t.shadowed, duplicate: t.duplicate, malformed: t.malformed, identityUncertain: t.identityUncertain, malformedMatch: t.malformedMatch,
      })),
      drafts: report.drafts.map((d) => ({ name: d.name, note: d.note, since: d.since, state: d.state })),
      files: report.inventory.files, ...(report.inventory.fileEncodings ? { fileEncodings: report.inventory.fileEncodings } : {}), uninspected: report.inventory.uninspected, registrationKnown: !report.parseError,
    }));
    if (extraInventory) scopes.unshift({ scope: "project", malformed: false, registry: { path: _registryPathFor(_sessionProjectDir() ?? process.cwd()), status: "shared" }, tools: [], drafts: [], ...extraInventory, registrationKnown: false });
    process.stdout.write(JSON.stringify({ schemaVersion: 1, scopes }) + "\n");
    return anyBad ? 1 : 0;
  }
  const lines: string[] = ["# Toolfab registry", ""];
  if (conflated) {
    lines.push(
      `_The project and user registry paths resolve to the same file. It is reported once as user scope._`,
      "",
    );
  }
  const renderInventory = (inventory: _Inventory, label: string, unknown: boolean): void => {
    if (inventory.files.length > 0) {
      lines.push(unknown ? `### Files (registration could not be determined; ${label} scope)` : `### Not registered (${label} scope)`, "");
      for (const [index, path] of inventory.files.entries()) lines.push(`- \`${displayPath(path)}\`${inventory.fileEncodings?.some((item) => item.index === index) ? " (non-UTF-8 path; see --json)" : ""}`);
      lines.push("");
    }
    if (inventory.uninspected.length > 0) {
      lines.push(`### Paths not inspected (${label} scope)`, "");
      for (const item of inventory.uninspected) lines.push(`- \`${displayPath(item.path)}\`${item.pathBytesBase64 ? " (non-UTF-8 path; see --json)" : ""} (${item.reason})`);
      lines.push("");
    }
  };
  if (conflated) {
    if (extraInventory) renderInventory(extraInventory, "project", true);
  }
  for (const report of reports) {
    for (const line of renderScope(report)) lines.push(line);
    renderInventory(report.inventory, report.label.toLowerCase(), report.parseError);
  }

  const userReport = reports.find((r) => r.label === "User");
  const shadowed = (userReport?.tools ?? []).filter(
    (t) => t.shadowed,
  );
  if (shadowed.length > 0) {
    lines.push(
      `_A project tool shadows a same-named user tool: ${shadowed
        .map((t) => `\`${mdEscape(t.identity)}\``)
        .join(", ")} — the project entry governs while this project is active._`,
      "",
    );
  }

  lines.push("## Summary", "");
  for (const report of reports) lines.push(summaryLine(report.label, report));
  lines.push("");

  process.stdout.write(lines.join("\n"));

  return anyBad ? 1 : 0;
}
