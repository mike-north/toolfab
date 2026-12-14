/**
 * `toolfab draft <name>` — scaffold a staged draft and its registry entry.
 *
 * Writing registry JSON by hand was the most common place a first tool went
 * wrong, so this verb does the bookkeeping: it creates the registry when it
 * is missing, adds or updates the tool's draft entry (name, live path,
 * purpose, args, scope, replacement prefixes, staged path and time), and writes a skeleton
 * script to staging when none exists yet. It never writes a live path or a
 * permission rule, so nothing it produces is executable or granted: the
 * trust boundary stays `toolfab approve`, run by a human.
 */
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { _atomicWrite, _toJsonFile } from "../lib/fsutil.js";
import { _formatLifecyclePathArgument, _formatPathArgument } from "../lib/invocation-path.js";
import { _suggestToolfabCommand } from "../lib/suggested-command.js";
import { _validExample } from "../lib/example.js";
import { _revokeCommandFor } from "./revoke.js";
import { _ambiguousEntryMessage, _findToolEntry, _isPlainObject, _metadataText, _readJsonOrNull, _readRegistry, type _Registry, type _ToolEntry } from "../lib/registry.js";
import { _nameReservationError } from "../lib/name-reservation.js";
import { _readReplaces } from "../lib/replaces.js";
import { _registeredToolName, _wasRetiredAs } from "../lib/run-rule.js";
import { _isQuarantinedRegistryPath, _resolveHome, _resolveScope, _USER_LIVE_DIR, _userRegistryPath, type _Scope } from "../lib/scope.js";
import { _toRegExp } from "../lib/watchlist.js";

/** Fields the caller may set; an omitted field keeps whatever the entry already has. @internal */
export interface _DraftOptions {
  name: string;
  userScope: boolean;
  purpose?: string | undefined;
  args?: string | undefined;
  example?: string | undefined;
  scope?: string | undefined;
  covers?: string[] | undefined;
  /** Patterns added to the scope's active watchlist. */
  watch?: string[] | undefined;
  /** Commands the proposed version replaces, published only by approval. */
  replaces?: readonly string[] | undefined;
  note?: string | undefined;
}

/** A tool name becomes a file name and a bare command, so keep it to a safe, portable shape. */
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/** The starting script states the tool's purpose and the authoring rules it must still meet. */
function skeleton(name: string, purpose: string | undefined, args: string | undefined): string {
  return (
    `#!/usr/bin/env bash\n` +
    `# ${name}: ${purpose ?? "describe the one operation this tool performs"}\n` +
    `# Draft written by \`toolfab draft\`. Replace the body below: one operation,\n` +
    `# fixed scope, validated arguments, --help, and fail closed on anything else.\n` +
    `set -euo pipefail\n` +
    `\n` +
    `usage() { echo '${`usage: ${name}${args ? ` ${args}` : ""}`.replaceAll("'", "'\\''")}' >&2; }\n` +
    `if [[ "\${1:-}" == "--help" ]]; then usage; exit 0; fi\n` +
    `\n` +
    `echo "${name}: not implemented yet" >&2\n` +
    `exit 1\n`
  );
}

/** True when anything, even a dangling symlink, already sits at the path. */
function lstatExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** A draft either selects the unique entry at a usable live path or may create one at the default path. */
type DraftTarget =
  | { ok: true; index: number; existing: _ToolEntry | null; livePath: string }
  | { ok: false; error: string };

/** Keep the artifact at its registered path when a retired tool is re-drafted under either name. */
function draftTarget(registry: _Registry, scope: _Scope, name: string, defaultPath: string): DraftTarget {
  const { tools } = registry;
  let index = tools.findIndex((tool) => tool !== null && _registeredToolName(tool) === name &&
    !_isQuarantinedRegistryPath(tool.path, scope.kind, scope.homeProject));
  if (index === -1) {
    const defaultEntry = _findToolEntry(tools, defaultPath);
    if (defaultEntry.ambiguous) return { ok: false, error: _ambiguousEntryMessage(defaultPath) };
    // An approved entry at this path still needs its rename safety check;
    // an unrelated draft must remain a separate record with its own purpose.
    if (tools[defaultEntry.index]?.status === "approved") index = defaultEntry.index;
  }
  if (index === -1) {
    // The old approval name is useful after revocation when neither the
    // edited name nor a custom path can be inferred from the draft argument.
    const retired = tools.flatMap((tool, i) =>
      tool !== null && _wasRetiredAs(tool, name) &&
      !_isQuarantinedRegistryPath(tool.path, scope.kind, scope.homeProject) ? [i] : []);
    if (retired.length > 1) {
      return { ok: false, error: `Error: more than one retired tool was approved as "${name}". Draft using its current name. Nothing written.\n` };
    }
    index = retired[0] ?? -1;
  }

  const existing = tools[index] ?? null;
  if (existing === null) return { ok: true, index, existing, livePath: defaultPath };
  const livePath = scope.normalizeRegistered(existing.path);
  if (livePath === null) {
    return { ok: false, error: `Error: the registry path for "${name}" is invalid. Nothing written.\n` };
  }
  const found = _findToolEntry(tools, livePath);
  if (found.ambiguous) return { ok: false, error: _ambiguousEntryMessage(livePath) };
  if (found.index !== index) {
    return { ok: false, error: `Error: approve cannot resolve the recorded path "${_metadataText(existing.path)}". Nothing written.\n` };
  }
  return { ok: true, index, existing, livePath };
}

/** Create or update a draft; returns the process exit code. @internal */
export function _runDraft(opts: _DraftOptions): number {
  const { name } = opts;
  if (!NAME_RE.test(name)) {
    process.stderr.write(
      `Error: invalid tool name "${name}". Use lowercase letters, digits, ".", "_" or "-", ` +
        `starting with a letter or digit (at most 64 characters). Nothing written.\n`,
    );
    return 1;
  }
  if (opts.replaces !== undefined && !_readReplaces(opts.replaces)) {
    process.stderr.write('Error: each --replaces value must be a non-empty command prefix on one line. Nothing written.\n');
    return 1;
  }
  for (const [flag, patterns] of [["--covers", opts.covers], ["--watch", opts.watch]] as const) {
    for (const pattern of patterns ?? []) {
      if (!_toRegExp(pattern)) {
        process.stderr.write(`Error: ${flag} "${pattern}" is not a valid JavaScript regular expression. Nothing written.\n`);
        return 1;
      }
    }
  }

  const resolution = _resolveScope(opts.userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const scope = resolution.scope;
  const userFlag = scope.kind === "user" ? " --user" : "";
  // A project tool's folder tells an agent that lists it how its tools run.
  // A registered tool keeps its live path when it is re-drafted.
  const defaultPath = scope.kind === "user" ? `${_USER_LIVE_DIR}/${name}` : `scripts/use-only-toolfab-to-run/${name}`;
  const stagedPath = scope.kind === "user" ? `staging/${name}` : `.claude/toolfab/staging/${name}`;
  const stagedAbs = scope.stagedAbs(stagedPath);

  let registry: _Registry;
  if (existsSync(scope.regPath)) {
    const parsed = _readRegistry(scope.regPath);
    if (!parsed) {
      process.stderr.write(
        `Error: ${scope.regPath} exists but does not parse as a toolfab registry ` +
          `(expected {"version": 1, "tools": [...]}). Fix it first; nothing written.\n`,
      );
      return 1;
    }
    registry = parsed;
  } else {
    registry = { version: 1, tools: [] };
  }

  const configPath = join(scope.stateDir, "config.json");
  let config: Record<string, unknown> | null = null;
  if (opts.watch && opts.watch.length > 0) {
    const raw = existsSync(configPath) ? _readJsonOrNull(configPath) : {};
    if (!_isPlainObject(raw)) {
      process.stderr.write(`Error: ${configPath} exists but does not parse as a JSON object. Fix it first; nothing written.\n`);
      return 1;
    }
    if (existsSync(configPath) && lstatSync(configPath).isSymbolicLink()) {
      process.stderr.write(`Error: ${configPath} is a symlink; edit the file it points to by hand. Nothing written.\n`);
      return 1;
    }
    if (raw["watchlist"] !== undefined && !_isPlainObject(raw["watchlist"])) {
      process.stderr.write(`Error: "watchlist" in ${configPath} is not an object. Fix it first; nothing written.\n`);
      return 1;
    }
    const watchlist = _isPlainObject(raw["watchlist"]) ? raw["watchlist"] : {};
    if (watchlist["add"] !== undefined && !Array.isArray(watchlist["add"])) {
      process.stderr.write(`Error: "watchlist.add" in ${configPath} is not an array. Fix it first; nothing written.\n`);
      return 1;
    }
    const add: unknown[] = Array.isArray(watchlist["add"]) ? watchlist["add"] : [];
    config = { ...raw, watchlist: { ...watchlist, add: [...add, ...opts.watch.filter((p) => !add.includes(p))] } };
  }

  const target = draftTarget(registry, scope, name, defaultPath);
  if (!target.ok) {
    process.stderr.write(target.error);
    return 1;
  }
  const { index, existing, livePath } = target;
  const examplePrefix = _suggestToolfabCommand(`run ${name}`);
  if ((!existing && !opts.example) || (opts.example !== undefined && (
    !_validExample(name, opts.example)
  ))) {
    process.stderr.write(`Error: --example must use the form npx toolfab run <name> [args], starting with "${examplePrefix}", followed by literal plain, single-quoted, or double-quoted arguments without exclamation marks, expansions, or operators. Nothing written.\n`);
    return 1;
  }
  if (existing?.status === "approved") {
    const identity = _registeredToolName(existing);
    // Read the edited field only to catch a proposed rename of this approval.
    const proposedName = existing.name;
    if (proposedName !== identity || name !== identity) {
      process.stderr.write(
        `Error: "${_metadataText(proposedName)}" was approved as "${_metadataText(identity ?? "(unnamed)")}". ` +
        `Run \`${_revokeCommandFor(scope, registry, index, livePath)}\` and re-draft. Nothing written.\n`,
      );
      return 1;
    }
  }
  const reservation = _nameReservationError(scope, registry, index, name);
  if (reservation) {
    process.stderr.write(reservation);
    return 1;
  }
  const liveAbs = scope.scriptAbs(livePath);

  const metadataFlags = (
    [
      ["--purpose", opts.purpose],
      ["--args", opts.args],
      ["--example", opts.example],
      ["--scope", opts.scope],
      ["--covers", opts.covers],
    ] as const
  ).filter(([, value]) => value !== undefined);
  if (existing?.status === "approved" && metadataFlags.length > 0) {
    // These fields are live metadata. Replacement prefixes have a separate
    // pending field, so their edits can wait for approval.
    process.stderr.write(
      `Error: "${name}" is approved, and its ${metadataFlags.map(([flag]) => flag.slice(2)).join(", ")} ` +
        `take effect as soon as they change, without approval. toolfab draft only stages a new script for an ` +
        `approved tool: run it without ${metadataFlags.map(([flag]) => flag).join(", ")}. Propose metadata ` +
        `changes to your operator, who edits ${scope.regPath} and reviews the change. Nothing written.\n`,
    );
    return 1;
  }

  const since = new Date().toISOString();
  const previousStaged = existing && _isPlainObject(existing.staged) ? existing.staged : {};
  const isRevision = existing?.status === "approved";
  const isDraft = !existing || existing.status === "draft";
  const { replaces: registeredReplaces, ...existingFields } = existing ?? {};
  // Every CLI-authored proposal uses the staged field. Move forward the list
  // in a legacy draft when no new prefixes were supplied. An approved or
  // retired entry keeps its last published list as part of its record.
  const previousReplaces = previousStaged["replaces"];
  const pendingReplaces = opts.replaces ?? (
    previousReplaces === undefined && isDraft ? registeredReplaces : previousReplaces
  );
  const entry: _ToolEntry = {
    ...existingFields,
    name,
    path: existing?.path ?? livePath,
    ...(opts.purpose !== undefined ? { purpose: opts.purpose } : existing?.purpose !== undefined ? {} : { purpose: "" }),
    ...(opts.args !== undefined ? { args: opts.args } : existing?.args !== undefined ? {} : { args: "" }),
    ...(opts.example !== undefined ? { example: opts.example } : {}),
    ...(opts.scope !== undefined ? { scope: opts.scope } : {}),
    ...(opts.covers !== undefined ? { covers: opts.covers } : existing?.covers !== undefined ? {} : { covers: [] }),
    ...(!isDraft && registeredReplaces !== undefined ? { replaces: registeredReplaces } : {}),
    status: existing?.status ?? "draft",
    // The staged hash is advisory bookkeeping that approve never trusts; a stale one is dropped.
    staged: {
      ...Object.fromEntries(Object.entries(previousStaged).filter(([key]) => key !== "sha256")),
      ...(pendingReplaces !== undefined ? { replaces: pendingReplaces } : {}),
      path: stagedPath,
      note: opts.note ?? (typeof previousStaged["note"] === "string" ? previousStaged["note"] : isRevision ? "proposed revision" : "new tool"),
      since,
    },
  };

  const tools = [...registry.tools];
  if (index >= 0) tools[index] = entry;
  else tools.push(entry);

  // The project entry takes precedence as soon as it exists. Its staged
  // executable and replacement prefixes still require approval.
  let shadowNote = "";
  if (scope.kind === "project" && !existing) {
    const home = _resolveHome();
    const personal = home ? _readRegistry(_userRegistryPath(home)) : null;
    if (personal?.tools.some((tool) => tool !== null && _registeredToolName(tool) === name)) {
      shadowNote = `Note: you have a personal tool named "${name}"; in this project the new tool hides it.\n`;
    }
  }

  // Write the staged script first: a registry entry pointing at a missing file is the worse half-state.
  let scriptNote: string;
  if (existsSync(stagedAbs) || lstatExists(stagedAbs)) {
    scriptNote = `kept the existing staged script at ${stagedPath}`;
  } else {
    mkdirSync(dirname(stagedAbs), { recursive: true });
    // The configured base may be an alias. Inside it, toolfab's state and
    // staging directories must be plain directories so drafts stay out of live paths.
    const expectedState = scope.kind === "user"
      ? join(realpathSync(dirname(scope.stateDir)), basename(scope.stateDir))
      : join(realpathSync(scope.root), relative(scope.root, scope.stateDir));
    const expectedStaging = join(expectedState, "staging");
    if (realpathSync(dirname(stagedAbs)) !== expectedStaging) {
      process.stderr.write(
        `Error: ${dirname(stagedAbs)} is not a plain staging directory under ${scope.stateDir} (is it a symlink?). Nothing written.\n`,
      );
      return 1;
    }
    const startFrom = isRevision && existsSync(liveAbs) ? readFileSync(liveAbs) : skeleton(name, opts.purpose, opts.args);
    writeFileSync(stagedAbs, startFrom, { flag: "wx", mode: 0o644 });
    scriptNote = isRevision
      ? `copied the live script to ${stagedPath} so you can edit it`
      : `wrote a skeleton script to ${stagedPath}`;
  }
  _atomicWrite(scope.regPath, _toJsonFile({ ...registry, tools }));
  if (config) _atomicWrite(configPath, _toJsonFile(config));

  const approveTarget = scope.kind === "user" && livePath === defaultPath ? name : _formatLifecyclePathArgument(livePath);
  const outsideProject = scope.kind === "project" && resolve(scope.root) !== process.cwd();
  const lintTarget = scope.kind === "user" || outsideProject ? scope.stagedAbs(stagedPath) : stagedPath;
  const projectPrefix = outsideProject ? `CLAUDE_PROJECT_DIR=${_formatPathArgument(scope.root)} ` : "";
  const pathUnprintable = /[\p{Cc}\p{Cf}\u2028\u2029]/u.test((lintTarget + projectPrefix).replaceAll("\n", ""));
  const fenceCommand = (command: string): string => {
    const longest = Math.max(2, ...Array.from(command.matchAll(/`+/g), (match) => match[0].length));
    const fence = "`".repeat(longest + 1);
    return `${fence}sh\n${command}\n${fence}`;
  };
  const special = (command: string): boolean => /[`|\n\r]/.test(command);
  const step = (number: number, command: string): string => pathUnprintable
    ? `  ${String(number)}. Path cannot be shown as a command.\n`
    : special(command) ? `  ${String(number)}. See below.\n\n${fenceCommand(command)}\n\n`
      : `  ${String(number)}. ${command}\n`;
  const hint = (command: string): string => pathUnprintable ? "(path cannot be shown as a command)"
    : special(command) ? `\n\n${fenceCommand(command)}\n\n` : `\`${command}\``;
  const entryCovers = Array.isArray(entry.covers) ? entry.covers : [];
  process.stdout.write(
    `${existing ? "Updated" : "Added"} the ${isRevision ? "revision" : "draft"} entry for "${name}" in ${scope.regPath}; ${scriptNote}.\n` +
      shadowNote +
      (config ? `Added ${String(opts.watch?.length ?? 0)} pattern(s) to watchlist.add in ${configPath}.\n` : "") +
      (isRevision
        ? `The approved version remains live; staged changes take effect on approval.\n\n`
        : `Nothing is live or granted until the draft is approved.\n\n`) +
      `Next:\n` +
      `  1. Write the script in ${lintTarget}.\n` +
      step(2, _suggestToolfabCommand(`lint ${_formatPathArgument(lintTarget)}`)) +
      (entryCovers.length > 0
        ? `     Use the check command (${hint(`${projectPrefix}${_suggestToolfabCommand('check "<a command this tool replaces>"')}`)}); it must say "Watched: yes".\n` +
          `     If not, re-run ${hint(`${projectPrefix}${_suggestToolfabCommand(`draft ${name}${userFlag} --watch '<regex>'`)}`)} to add a watchlist pattern.\n`
        : `     If the tool replaces a broad command, re-run ${hint(`${projectPrefix}${_suggestToolfabCommand(`draft ${name}${userFlag} --covers '<regex>'`)}`)}\n` +
          `     and use the check command (${hint(`${projectPrefix}${_suggestToolfabCommand('check "<that command>"')}`)}); add --watch '<regex>' if it says "Watched: no".\n`) +
      step(3, `${projectPrefix}${_suggestToolfabCommand(`approve ${approveTarget}${userFlag} --dry-run`)}`),
  );
  return 0;
}
