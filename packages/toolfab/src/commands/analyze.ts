/** Source-module exports are inputs to reviewed internal analysis; the package exposes only its CLI. */
/**
 * `toolfab analyze` — the deterministic half of the mining split
 * (docs/toolfab/cli-surface.md §Verbs): inventories this project's
 * `.claude/toolfab/history.jsonl`, clusters commands, counts frequency,
 * identifies invocations with an approved replacement or a watchlist signal,
 * and emits the facts as relay-markdown. The AGENT adds the rubric judgment
 * on top (authoring-checklist.md's Compound/Missing/Guarded/Permission-
 * scopable bar, plus script sketches) — reasoning only where it adds value.
 *
 * Command-shape normalization and stage counts are inherited text heuristics,
 * not shell syntax or resolved command facts. Syntax belongs to sh-ast and
 * observations to sh-analysis. Replacement matching uses the same facts as
 * the hook, independently of how history is grouped or rendered. The
 * watchlist is a separate text heuristic for surfacing authoring candidates.
 *
 * Sensitivity: the history log stores full command strings verbatim, which
 * can include inline secrets (registry-schema.md §history.jsonl). This
 * report never reproduces raw commands — every emitted example is normalized
 * (values masked) and additionally secret-redacted.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { _readRegistry, _isPlainObject } from "../lib/registry.js";
import { _hookRegistryPath, _projectRoot, _registryPathFor, _resolveHome, _sameFile, _userRegistryPath, _userStateDir } from "../lib/scope.js";
import { _invokesApprovedTool, _matchReplacement, _readReplaces, _replacementArgv, type _ReplacementPrefix } from "../lib/replaces.js";
import { _registeredToolName } from "../lib/run-rule.js";
import { _miningWatchlist } from "../lib/mining-watchlist.js";

/** A history observation carries the original cwd for relative invocation paths. */
interface HistoryEntry {
  ts: string | null;
  cwd: string | null;
  command: string;
  exitCode: number | null;
}

/** A recurrence group combines inherited normalized signatures with frequency, failures and coverage hints. */
interface Cluster {
  signature: string;
  count: number;
  failures: number;
  firstTs: string | null;
  lastTs: string | null;
  stages: number;
  /** Whether at least one occurrence matched a discovery pattern. */
  watched: boolean;
  replacedBy: string[];
}

/** Redact obvious secret material before anything is emitted. Belt-and-
 * suspenders on top of normalization (which already masks values).
 * @internal
 */
export function _redactSecrets(text: string): string {
  return text
    .replace(
      // Environment-style assignments whose variable name smells like a
      // credential (`AWS_SECRET_ACCESS_KEY=… aws s3 ls`): the unquoted value
      // survives normalization (it is neither a quoted string nor a --flag
      // value), so it must be masked by name here.
      /\b([A-Za-z_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY|PRIVATE_KEY|CREDENTIALS?|AUTH)[A-Za-z_]*=)[^\s|;&]+/gi,
      "$1<redacted>",
    )
    .replace(/\b(Bearer|token|Token)\s+[A-Za-z0-9._~+/=-]{8,}/g, "$1 <redacted>")
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{8,})/g, "<redacted>")
    .replace(/\b(xox[a-z]-[A-Za-z0-9-]{8,})/g, "<redacted>")
    .replace(/\b(sk-[A-Za-z0-9-]{16,})/g, "<redacted>")
    .replace(/\b(AKIA[A-Z0-9]{12,})/g, "<redacted>")
    .replace(/(--?(?:token|password|secret|api-key|apikey)[= ])\S+/gi, "$1<redacted>");
}

/**
 * Normalize a command into a cluster signature: keep the command's shape
 * (executables, subcommands, flag names, pipeline structure) and mask the
 * volatile values (numbers, hashes, quoted strings, flag values, long
 * paths/URLs) so "the same broad operation repeated with only small argument
 * changes" lands in one cluster.
 * @internal
 */
export function _normalizeCommand(command: string): string {
  let s = command.replace(/\s+/g, " ").trim();
  // Quoted strings first, so their contents can't leak into later masks.
  s = s.replace(/"(?:[^"\\]|\\.)*"/g, '"…"').replace(/'[^']*'/g, "'…'");
  // Flag values: --flag=value -> --flag=…
  s = s.replace(/(--[A-Za-z0-9-]+=)[^\s]+/g, "$1…");
  // Heredoc bodies collapse to their operator.
  s = s.replace(/<<-?\s*'?([A-Za-z_][A-Za-z0-9_]*)'?[\s\S]*$/g, "<<$1 …");
  // URLs: keep scheme+host, mask the rest.
  s = s.replace(/\b(https?:\/\/[^\s/]+)\/[^\s]*/g, "$1/…");
  // Hex hashes / ids, then bare numbers.
  s = s.replace(/\b[0-9a-f]{7,64}\b/g, "HEX");
  s = s.replace(/\b\d{2,}\b/g, "N");
  return s;
}

/** Read usable JSONL observations while skipping malformed or non-command records. */
function parseHistory(historyPath: string): HistoryEntry[] {
  let raw: string;
  try {
    raw = readFileSync(historyPath, "utf8");
  } catch {
    return [];
  }
  const entries: HistoryEntry[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue; // tolerate torn/corrupt lines — the log is best-effort
    }
    if (!_isPlainObject(parsed)) continue;
    const command = parsed["command"];
    if (typeof command !== "string" || !command.trim()) continue;
    const ts = typeof parsed["ts"] === "string" ? parsed["ts"] : null;
    const cwd = typeof parsed["cwd"] === "string" && isAbsolute(parsed["cwd"]) ? parsed["cwd"] : null;
    const exitCode = typeof parsed["exitCode"] === "number" ? parsed["exitCode"] : null;
    entries.push({ ts, cwd, command, exitCode });
  }
  return entries;
}

/** Approved artifacts still qualify for the invocation exemption without a replacement declaration. */
interface ApprovedTool {
  name: string;
  identity: unknown;
  root: string;
  path: string;
  prefixes: readonly _ReplacementPrefix[] | null;
}

/** Collect approved artifacts with the project-first name resolution used at invocation. */
function approvedTools(root: string, home: string | null): ApprovedTool[] {
  const projectRegPath = _registryPathFor(root);
  const userRegPath = home ? _userRegistryPath(home) : null;
  const conflated = userRegPath !== null && _sameFile(projectRegPath, userRegPath);
  const homeProject = home !== null && _sameFile(root, home);
  const registries: { kind: "project" | "user"; regPath: string; root: string }[] = [];
  if (!conflated) registries.push({ kind: "project", regPath: projectRegPath, root });
  if (userRegPath) registries.push({ kind: "user", regPath: userRegPath, root: dirname(userRegPath) });
  const tools: ApprovedTool[] = [];
  const projectNames = new Set<unknown>();
  for (const registry of registries) {
    for (const tool of _readRegistry(registry.regPath)?.tools ?? []) {
      if (!tool) continue;
      const path = _hookRegistryPath(tool.path, registry.kind, homeProject);
      const identity = _registeredToolName(tool);
      if (path === null || (registry.kind === "user" && projectNames.has(identity))) continue;
      if (registry.kind === "project") projectNames.add(identity);
      if (tool.status !== "approved") continue;
      tools.push({ name: typeof identity === "string" ? identity : "(unnamed)", identity, root: registry.root, path, prefixes: _readReplaces(tool.replaces) });
    }
  }
  return tools;
}

/** Cap each ranked list independently so watched candidates survive a table full of other clusters. */
const TOP_CLUSTERS = 20;

/** Render recurrence, approved replacements and watchlist candidates as facts for tool authoring. @internal */
export function _runAnalyze(): number {
  const root = _projectRoot();
  const projectStateDir = join(root, ".claude", "toolfab");
  const historyPath = join(projectStateDir, "history.jsonl");

  if (!existsSync(historyPath)) {
    process.stdout.write(
      `# Toolfab usage analysis\n\nNo history log at \`${historyPath}\` — not enough signal yet. ` +
        `The PostToolUse logger populates it as Bash commands run.\n`,
    );
    return 0;
  }
  const entries = parseHistory(historyPath);
  if (entries.length === 0) {
    process.stdout.write(
      `# Toolfab usage analysis\n\nHistory log at \`${historyPath}\` is empty or unparseable — not enough signal yet.\n`,
    );
    return 0;
  }

  const home = _resolveHome();
  const projectConfigPath = join(projectStateDir, "config.json");
  const userConfigPath = home ? join(_userStateDir(home, process.env, process.platform), "config.json") : null;
  const watchlist = _miningWatchlist(
    userConfigPath && !_sameFile(userConfigPath, projectConfigPath) ? userConfigPath : null,
    projectConfigPath,
  );
  const targets = approvedTools(root, home);
  const tools = targets.filter(({ prefixes }) => prefixes !== null);

  const clusters = new Map<string, Cluster>();
  let replacedTotal = 0;
  let watchedTotal = 0;
  for (const entry of entries) {
    const signature = _redactSecrets(_normalizeCommand(entry.command));
    const watched = watchlist.some((pattern) => pattern.test(entry.command));
    if (watched) watchedTotal++;
    const cwd = entry.cwd ?? root;
    const invocations = tools.length > 0
      ? _replacementArgv(entry.command, cwd, (argv, interpreter) =>
        _invokesApprovedTool(argv, targets, cwd, undefined, interpreter)) ?? []
      : [];
    const replacedBy = tools.filter(({ prefixes }) => _matchReplacement(prefixes, invocations)).map(({ name }) => name);
    if (replacedBy.length) replacedTotal++;
    const stages = entry.command.split(/\|\||&&|[|;&\n]/).length;
    const existing = clusters.get(signature);
    if (existing) {
      existing.count++;
      if (entry.exitCode !== null && entry.exitCode !== 0) existing.failures++;
      if (entry.ts && (!existing.lastTs || entry.ts > existing.lastTs)) existing.lastTs = entry.ts;
      if (entry.ts && (!existing.firstTs || entry.ts < existing.firstTs)) existing.firstTs = entry.ts;
      existing.watched ||= watched;
      for (const name of replacedBy) if (!existing.replacedBy.includes(name)) existing.replacedBy.push(name);
    } else {
      clusters.set(signature, {
        signature,
        count: 1,
        failures: entry.exitCode !== null && entry.exitCode !== 0 ? 1 : 0,
        firstTs: entry.ts,
        lastTs: entry.ts,
        stages,
        watched,
        replacedBy,
      });
    }
  }

  // Watchlist matches can warrant attention even at low frequency.
  // Deterministic order: count desc, then signature asc.
  const ranked = [...clusters.values()]
    .sort((a, b) => b.count - a.count || (a.signature < b.signature ? -1 : a.signature > b.signature ? 1 : 0));
  const candidates = ranked.filter((c) => c.watched && c.replacedBy.length === 0).slice(0, TOP_CLUSTERS);
  const interesting = ranked.filter((c) => c.count >= 3 || c.watched || c.replacedBy.length > 0 || c.stages >= 3)
    .slice(0, TOP_CLUSTERS);
  const lines: string[] = [
    `# Toolfab usage analysis`,
    ``,
    `Deterministic facts mined from \`.claude/toolfab/history.jsonl\` — ` +
      `${String(entries.length)} logged command(s), ${String(clusters.size)} distinct shape(s), ` +
      `${String(watchedTotal)} watched invocation(s), ${String(replacedTotal)} invocation(s) with an approved replacement. Examples below are normalized and ` +
      `secret-redacted; the raw log is local, gitignored, and sensitive — do not copy it elsewhere.`,
    ``,
    `## Command clusters (top ${String(interesting.length)}: repeated ≥3×, watched, replaced, or ≥3 pipeline stages)`,
    ``,
  ];

  if (interesting.length === 0) {
    lines.push(`No repeated, watched, replaced, or pipeline-heavy commands yet.`, ``);
  } else {
    lines.push(`| count | fails | watched | replaced by | stages | normalized command |`);
    lines.push(`|---|---|---|---|---|---|`);
    for (const c of interesting) {
      const sig = c.signature.length > 120 ? c.signature.slice(0, 117) + "…" : c.signature;
      lines.push(
        `| ${String(c.count)} | ${String(c.failures)} | ${c.watched ? "yes" : "no"} | ` +
          `${c.replacedBy.length ? c.replacedBy.map((n) => `\`${n}\``).join(", ") : "—"} | ` +
          `${String(c.stages)} | \`${sig.replace(/\|/g, "\\|").replace(/`/g, "'")}\` |`,
      );
    }
    lines.push(``);
  }

  lines.push(`## Watched but uncovered`, ``);
  if (candidates.length === 0) {
    lines.push(`No watched clusters lack an approved replacement.`, ``);
  } else {
    lines.push(`These watched clusters have no approved replacement and are candidates for forging.`, ``);
    for (const c of candidates) {
      const sig = c.signature.length > 120 ? c.signature.slice(0, 117) + "…" : c.signature;
      lines.push(`- ${String(c.count)}× \`${sig.replace(/\x60/g, "'")}\``);
    }
    lines.push(``);
  }

  lines.push(
    `---`,
    ``,
    `_Facts end here. Rubric judgment (Compound / Missing / Guarded / Permission-scopable, per ` +
      `\`skills/toolfab/references/authoring-checklist.md\`) and script sketches are the agent's layer on top._`,
    ``,
  );

  process.stdout.write(lines.join("\n"));
  return 0;
}
