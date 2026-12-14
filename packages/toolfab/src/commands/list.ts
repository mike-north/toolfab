/**
 * `toolfab list` — deterministic inventory of the registry across both
 * scopes, plus hash-drift status and pending staged drafts, emitted as
 * relay-markdown (docs/toolfab/cli-surface.md §Output model): the agent
 * copies this verbatim into chat; nothing here is composed per-run in prose.
 */
import { closeSync, constants, existsSync, lstatSync, openSync, opendirSync, readSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { _readRegistry, _readStagedDraft, _metadataText, type _Registry, type _ToolEntry, type _StagedDraft } from "../lib/registry.js";
import {
  _isLegacyUserRegistryPath,
  _USER_LIVE_DIR,
  _projectRoot,
  _registryPathFor,
  _resolveHome,
  _resolveScope,
  _sameFile,
  _userRegistryPath,
  type _Scope,
} from "../lib/scope.js";
import { _verifyTool, type _VerifyStatus } from "./verify.js";
import { _suggestToolfabCommand } from "../lib/suggested-command.js";

/** Pending draft state compares staged bytes with the existing live artifact and its recorded pin. */
type DriftState = "pending" | "live-drifted-too" | "staged-missing" | "new";

/** One scope's inventory distinguishes absent registries, malformed registries, live integrity and staged drift. */
interface ScopeReport {
  label: string;
  regPath: string;
  parseError: boolean;
  absent: boolean;
  inventory: Inventory;
  tools: {
    entry: _ToolEntry;
    verify: _VerifyStatus;
    verifiedPath: string;
  }[];
  drafts: {
    entry: _ToolEntry;
    staged: _StagedDraft;
    state: DriftState;
  }[];
}

/** Files found and paths that could not be inspected, relative to the project or absolute for user state. */
interface Inventory {
  files: string[];
  uninspected: { path: string; reason: string }[];
}

/** Limit work across all scopes, including repeated links and very large directories. */
const MAX_INVENTORY_ENTRIES = 10_000;

interface ScanBudget {
  examined: number;
  directories: Map<string, string>;
}

/** Inspect each real directory once, retaining explicit notices for paths not fully inspected. */
function inspectDirectories(kind: "project" | "user", root: string, stateDir: string, scope: _Scope | null, registry: _Registry | null, budget: ScanBudget): Inventory {
  const claimed = new Set<string>();
  if (scope) for (const entry of registry?.tools ?? []) {
    if (!entry) continue;
    const live = scope.normalizeRegistered(entry.path);
    if (live) claimed.add(resolve(scope.scriptAbs(live)));
    const stagedPath = scope.normalizeStaged(_readStagedDraft(entry.staged)?.path);
    if (stagedPath) claimed.add(resolve(scope.stagedAbs(stagedPath)));
  }
  const directories = kind === "project"
    ? [join(root, "scripts", _USER_LIVE_DIR), join(root, "scripts", "agent-tools"), join(stateDir, "staging")]
    : [join(stateDir, _USER_LIVE_DIR), join(stateDir, "staging")];
  const inventory: Inventory = { files: [], uninspected: [] };
  const display = (path: string): string => kind === "project" ? relative(root, path) : path;
  const failure = (path: string, error: unknown): void => {
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unreadable";
    inventory.uninspected.push({ path: display(path), reason });
  };
  const queue = directories.map((path) => ({ path, top: true, housekeeping: false }));
  for (const { path, top, housekeeping } of queue) {
    let info;
    try { info = statSync(path); } catch (error: unknown) {
      // A missing lifecycle directory is normal; a broken link is not.
      if (top && error instanceof Error && "code" in error && error.code === "ENOENT") {
        try { lstatSync(path); } catch (linkError: unknown) {
          if (linkError instanceof Error && "code" in linkError && linkError.code === "ENOENT") continue;
        }
      }
      failure(path, error);
      continue;
    }
    if (!info.isDirectory()) {
      if (top) {
        inventory.uninspected.push({ path: display(path), reason: "not a directory" });
      } else if (info.isFile() && !claimed.has(resolve(path))) {
        if (housekeeping) {
          try {
            if (lstatSync(path).isFile()) {
              const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
              let shebang: boolean;
              try {
                const prefix = Buffer.alloc(2);
                shebang = readSync(fd, prefix, 0, 2, 0) === 2 && prefix[0] === 35 && prefix[1] === 33;
              } finally { closeSync(fd); }
              if (!shebang) continue;
            }
          } catch (error: unknown) { failure(path, error); continue; }
        }
        inventory.files.push(display(path));
      } else if (!info.isFile()) {
        inventory.uninspected.push({ path: display(path), reason: "unsupported file type" });
      }
      continue;
    }
    if (budget.examined >= MAX_INVENTORY_ENTRIES) {
      inventory.uninspected.push({ path: display(path), reason: "not fully inspected: entry limit reached" });
      continue;
    }
    const id = `${String(info.dev)}:${String(info.ino)}`;
    const previous = budget.directories.get(id);
    if (previous !== undefined) {
      inventory.uninspected.push({ path: display(path), reason: `already inspected at ${displayPath(previous)}` });
      continue;
    }
    let dir;
    try { dir = opendirSync(path); } catch (error: unknown) { failure(path, error); continue; }
    budget.directories.set(id, path);
    try {
      while (budget.examined < MAX_INVENTORY_ENTRIES) {
        const entry = dir.readSync();
        if (!entry) break;
        budget.examined++;
        queue.push({
          path: join(path, entry.name),
          top: false,
          housekeeping: top && [".gitkeep", ".gitignore", "README.md"].includes(entry.name),
        });
      }
      if (budget.examined >= MAX_INVENTORY_ENTRIES) {
        inventory.uninspected.push({ path: display(path), reason: "not fully inspected: entry limit reached" });
      }
    } catch (error: unknown) { failure(path, error); }
    finally { dir.closeSync(); }
  }
  inventory.files.sort();
  inventory.uninspected.sort((a, b) => a.path.localeCompare(b.path));
  return inventory;
}

/** Encode a path without terminal controls or ambiguous escape sequences. */
function displayPath(path: string): string {
  return JSON.stringify(path).slice(1, -1).replace(/[\u007f-\u009f\u2028\u2029`|]/g, (char) =>
    `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** Observe a scope without repairing or changing it; unreadable data becomes a reportable condition. */
function buildScopeReport(label: string, scope: _Scope, budget: ScanBudget): ScopeReport {
  const regPath = scope.regPath;
  if (!existsSync(regPath)) {
    return { label, regPath, parseError: false, absent: true, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }
  const registry: _Registry | null = _readRegistry(regPath);
  if (!registry) {
    // Distinguish "file exists but won't parse" — the hook fails open on a
    // malformed registry, so the redirect and tamper block are silently
    // disarmed for this scope until the JSON is fixed. Surface prominently.
    return { label, regPath, parseError: true, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, null, budget), tools: [], drafts: [] };
  }

  const entries = scope.homeProject ? registry.tools.filter((tool) => !_isLegacyUserRegistryPath(tool?.path)) : registry.tools;
  const tools = entries
    .filter((t): t is _ToolEntry => Boolean(t))
    .map((entry) => {
      const line = _verifyTool(entry, scope);
      return { entry, verify: line.status, verifiedPath: line.path };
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
      let state: DriftState;
      if (!stagedAbs || !existsSync(stagedAbs)) {
        state = "staged-missing";
      } else if (entry.status !== "approved") {
        state = "new";
      } else {
        const line = _verifyTool(entry, scope);
        state = line.status === "OK" ? "pending" : "live-drifted-too";
      }
      return { entry, staged, state };
    });

  return { label, regPath, parseError: false, absent: false, inventory: inspectDirectories(scope.kind, scope.root, scope.stateDir, scope, registry, budget), tools, drafts };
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

/** Render already-observed scope facts as escaped relay markdown for the author and reviewer. */
function renderScope(report: ScopeReport, shadowedNames: Set<string>): string[] {
  const lines: string[] = [];
  lines.push(`## ${report.label} tools`);
  lines.push("");
  if (report.parseError) {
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
    if (report.label === "Project") lines.push(`Create one with \`${_suggestToolfabCommand("draft my-tool")}\`.`);
    lines.push("");
    return lines;
  }
  if (report.tools.length === 0) {
    lines.push(`Registry present at \`${displayPath(report.regPath)}\` but it lists no tools.`);
    if (report.label === "Project") lines.push(`Create one with \`${_suggestToolfabCommand("draft my-tool")}\`.`);
    lines.push("");
    return lines;
  }
  lines.push(`| name | path | status | integrity | purpose | args |`);
  lines.push(`|---|---|---|---|---|---|`);
  for (const t of report.tools) {
    const shadowNote =
      report.label === "User" && typeof t.entry.name === "string" && shadowedNames.has(t.entry.name)
        ? " (shadowed by project tool)"
        : "";
    lines.push(
      `| ${mdEscape(t.entry.name)}${shadowNote} | \`${displayPath(_metadataText(t.entry.path ?? ""))}\` | ${mdEscape(t.entry.status)} | ` +
        `${t.verify} | ${mdEscape(t.entry.purpose)} | \`${mdEscape(t.entry.args)}\` |`,
    );
  }
  lines.push("");
  if (report.drafts.length > 0) {
    lines.push(`### Pending drafts (${report.label.toLowerCase()} scope)`);
    lines.push("");
    lines.push(`| name | note | since | state |`);
    lines.push(`|---|---|---|---|`);
    for (const d of report.drafts) {
      lines.push(
        `| ${mdEscape(d.entry.name)} | ${mdEscape(d.staged.note)} | ${mdEscape(d.staged.since)} | ${d.state} |`,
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
function d3(drafts: ScopeReport["drafts"], state: DriftState): boolean {
  return drafts.some((d) => d.state === state);
}

/** Count each live entry once under its observed integrity state. */
function countByStatus(report: ScopeReport): Record<_VerifyStatus, number> {
  const counts: Record<_VerifyStatus, number> = { OK: 0, DRIFTED: 0, MISSING: 0, draft: 0, retired: 0 };
  for (const t of report.tools) counts[t.verify] += 1;
  return counts;
}

/** Summarize scope observations without treating pending drafts as approved live tools. */
function summaryLine(label: string, report: ScopeReport): string {
  const c = countByStatus(report);
  return (
    `- **${label}**: ${String(report.tools.length)} tool(s) — ` +
    `${String(c.OK)} OK, ${String(c.DRIFTED)} drifted, ${String(c.MISSING)} missing, ` +
    `${String(c.draft)} draft, ${String(c.retired)} retired; ${String(report.drafts.length)} pending draft(s).`
  );
}

/** Report registries and drift, with one user report for a registry shared by both scopes. @internal */
export function _runList(): number {
  const root = _projectRoot();
  const home = _resolveHome();

  // A shared registry stores user-relative paths and belongs in the user report.
  const userRegistry = home ? _userRegistryPath(home) : null;
  const conflated = userRegistry !== null && _sameFile(_registryPathFor(root), userRegistry);

  const budget: ScanBudget = { examined: 0, directories: new Map() };
  const reports: ScopeReport[] = [];
  if (!conflated) {
    const projectScope = _resolveScope(false);
    if (projectScope.ok) reports.push(buildScopeReport("Project", projectScope.scope, budget));
  }
  const userScope = _resolveScope(true);
  if (userScope.ok) reports.push(buildScopeReport("User", userScope.scope, budget));

  const projectReport = reports.find((r) => r.label === "Project");
  const shadowedNames = new Set<string>(
    (projectReport?.tools ?? [])
      .map((t) => t.entry.name)
      .filter((n): n is string => typeof n === "string"),
  );

  const lines: string[] = ["# Toolfab registry", ""];
  if (conflated) {
    lines.push(
      `_The project and user registry paths resolve to the same file. It is reported once as user scope._`,
      "",
    );
  }
  const renderInventory = (inventory: Inventory, label: string, unknown: boolean): void => {
    if (inventory.files.length > 0) {
      lines.push(unknown ? `### Files (registration could not be determined; ${label} scope)` : `### Not registered (${label} scope)`, "");
      for (const path of inventory.files) lines.push(`- \`${displayPath(path)}\``);
      lines.push("");
    }
    if (inventory.uninspected.length > 0) {
      lines.push(`### Paths not inspected (${label} scope)`, "");
      for (const item of inventory.uninspected) lines.push(`- \`${displayPath(item.path)}\` (${item.reason})`);
      lines.push("");
    }
  };
  if (conflated) {
    renderInventory(inspectDirectories("project", root, join(root, ".claude", "toolfab"), null, null, budget), "project", true);
  }
  for (const report of reports) {
    lines.push(...renderScope(report, shadowedNames));
    renderInventory(report.inventory, report.label.toLowerCase(), report.parseError);
  }

  const userReport = reports.find((r) => r.label === "User");
  const shadowed = (userReport?.tools ?? []).filter(
    (t) => typeof t.entry.name === "string" && shadowedNames.has(t.entry.name),
  );
  if (shadowed.length > 0) {
    lines.push(
      `_A project tool shadows a same-named user tool: ${shadowed
        .map((t) => `\`${mdEscape(t.entry.name)}\``)
        .join(", ")} — the project entry governs while this project is active._`,
      "",
    );
  }

  lines.push("## Summary", "");
  for (const report of reports) lines.push(summaryLine(report.label, report));
  lines.push("");

  process.stdout.write(lines.join("\n"));

  const anyBad = reports.some(
    (r) => r.parseError || r.tools.some((t) => t.verify === "DRIFTED" || t.verify === "MISSING"),
  );
  return anyBad ? 1 : 0;
}
