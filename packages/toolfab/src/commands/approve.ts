import { _isRecord, _isArray } from '../lib/validation.js';
import { _errorMessage } from '../lib/validation.js';
import { _required } from '../lib/validation.js';
/**
 * `toolfab approve` — the one trust boundary (docs/toolfab/cli-surface.md
 * §Verbs): promotes an agent-authored staging draft into the tool's live path
 * as a deterministic apply manifest. The registry publishes the script pin,
 * replacement prefixes and cleared draft together after placement and the
 * grant write succeed. See docs/toolfab/staged-live-split.md §Promotion.
 *
 * The commit run is a HUMAN act, run in the human's own terminal — the
 * toolfab PreToolUse hook denies agent-run commit invocations, and this
 * command's help is written for that human. Agents preview with --dry-run.
 *
 * Errors before publication leave the previous pin and prefixes in force
 * and restore completed writes. An interrupted process can leave unpinned
 * bytes, which the run path rejects until a retry completes the approval.
 */
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  _atomicWrite,
  _chflagsAvailable,
  _readSettingsStrict,
  _sha256OfBytes,
  _toJsonFile,
  _tryChflags,
} from "../lib/fsutil.js";
import { _unifiedLineDiff } from "../lib/diff.js";
import { _formatPathArgument } from "../lib/invocation-path.js";
import { _hasOtherGrantOwner } from "../lib/grant-ownership.js";
import { _resolveLifecycleTarget } from "../lib/lifecycle-target.js";
import { _nameReservationError } from "../lib/name-reservation.js";
import { _findToolEntry, _readRegistry, _readStagedDraft, _metadataText, _pendingReplaces, type _Registry, type _ToolEntry } from "../lib/registry.js";
import { _resolveScope, type _Scope } from "../lib/scope.js";
import { _lintGate, _renderLintReport } from "./lint.js";
import { _readShebang } from "../lib/interpreter.js";
import { _registeredToolName, _runRuleFor, _TOOL_NAME } from "../lib/run-rule.js";
import { _revokeCommandFor } from "./revoke.js";
import { _readReplaces } from "../lib/replaces.js";
import {
  _ADMISSION_SUITE_NAME,
  _checkCleanTree,
  _isAdmissionConfigured,
  _loadAdmissionState,
  _verifyAdmissionSeal,
} from "../lib/attestation.js";
import { spawnSync } from "node:child_process";

/**
 * Test-only fault injection: exits immediately after the named apply step,
 * simulating a promotion killed mid-manifest so the regression suite can
 * assert the apply is idempotent (staged-live-split.md AC4). Never engages
 * unless TOOLFAB_APPROVE_KILL_AFTER is set to that exact step name.
 */
/** Synchronous sleep for the poll loop's between-attempts wait — no event
 * loop, no subprocess; a shared `SharedArrayBuffer` with `Atomics.wait` on a
 * value that never changes always times out after exactly `ms`. */
function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Fault injection terminates at named durable-write boundaries so tests can verify recovery ordering. */
function killAfter(step: string): void {
  if (process.env["TOOLFAB_APPROVE_KILL_AFTER"] === step) {
    process.stderr.write(`[toolfab-approve test fault injection] killed after step "${step}"\n`);
    process.exit(9);
  }
}

/** Simulate registry corruption just before the final publication read. */
function maybeCorruptRegistryForTest(regPath: string): void {
  if (process.env["TOOLFAB_APPROVE_CORRUPT_REGISTRY_STEP6"] === "1") {
    writeFileSync(regPath, "not valid json {{{ this simulates corruption", "utf8");
  }
}

/** A completed write remains reversible until the single registry publication commits the approval. */
interface ApprovalRollback {
  path: string;
  undo: () => void;
}

/** Restore independent writes in reverse order, even if one restore fails. */
function restoreApproval(rollback: ApprovalRollback[]): void {
  for (const { path, undo } of rollback.reverse()) {
    try {
      undo();
    } catch (error) {
      process.stderr.write(`Error: could not restore ${path}: ${_errorMessage(error)}.\n`);
    }
  }
}

/** The earlier byte and mode state may belong to a live approval or to an interrupted promotion. */
interface LiveSnapshot {
  bytes: Buffer;
  mode: number;
}

/** Restore the earlier script only while this approval's bytes are still in place. */
function restoreLive(path: string, placed: Buffer, previous: LiveSnapshot | null): void {
  if (!readFileSync(path).equals(placed)) return;
  if (_chflagsAvailable()) {
    const cleared = _tryChflags("nouchg", path);
    if (!cleared.ok) throw new Error(cleared.reason);
  }
  if (previous === null) {
    unlinkSync(path);
    return;
  }
  _atomicWrite(path, previous.bytes);
  chmodSync(path, previous.mode);
  if (previous.mode === 0o555) _tryChflags("uchg", path);
}

/** Preserve the original directory entry, including a dangling link, until publication succeeds. */
function preserveSettings(path: string): { backup: string | null; discard: () => void } {
  mkdirSync(dirname(path), { recursive: true });
  const dir = mkdtempSync(join(dirname(path), `.toolfab-settings-p${String(process.pid)}-`));
  const backup = lstatSync(path, { throwIfNoEntry: false }) === undefined ? null : join(dir, "original");
  try {
    if (backup !== null) renameSync(path, backup);
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  return { backup, discard: () => { rmSync(dir, { recursive: true, force: true }); } };
}

/** Keep backups belonging to live approvals; remove abandoned private snapshots after the transaction ends. */
function cleanSettingsBackups(path: string): void {
  const parent = dirname(path);
  if (!existsSync(parent)) return;
  try {
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const match = /^\.toolfab-settings-(?:p([1-9][0-9]*)-)?[a-zA-Z0-9]{6}$/.exec(entry.name);
      if (!match) continue;
      if (match[1] !== undefined) {
        const pid = Number(match[1]);
        if (!Number.isSafeInteger(pid) || pid === process.pid) continue;
        try {
          process.kill(pid, 0);
          continue;
        } catch (error) {
          if (!(error instanceof Error) || !("code" in error) || error.code !== "ESRCH") continue;
        }
      }
      const dir = join(parent, entry.name);
      const contents = readdirSync(dir);
      if (contents.some((name) => name !== "original")) continue;
      rmSync(dir, { recursive: true, force: true });
    }
  } catch (error) {
    process.stderr.write(`Warning: could not remove saved settings in ${parent}: ${_errorMessage(error)}\n`);
  }
}

/** Restore the original entry unless shared settings were edited after our write. */
function restoreGrant(
  path: string, backup: string | null, written: string, added: string | null, removed: string | null,
): void {
  const currentEntry = lstatSync(path, { throwIfNoEntry: false });
  if (currentEntry === undefined || (currentEntry.isFile() && readFileSync(path, "utf8") === written)) {
    if (backup !== null) renameSync(backup, path);
    else if (currentEntry !== undefined) unlinkSync(path);
    return;
  }
  if (added === null && removed === null) return;
  const current = _readSettingsStrict(path);
  if (!current.ok) throw new Error(current.reason);
  const permissions = _isRecord(current.value["permissions"]) ? current.value["permissions"] : {};
  const allow = _isArray(permissions["allow"]) ? permissions["allow"] : [];
  const restored = added === null ? [...allow] : allow.filter((grant) => grant !== added);
  if (removed !== null && !restored.includes(removed)) restored.push(removed);
  if (!isDeepStrictEqual(restored, allow)) {
    _atomicWrite(path, _toJsonFile({ ...current.value, permissions: { ...permissions, allow: restored } }));
  }
}

/**
 * Rollout migration (docs/toolfab/staged-live-split.md §Rollout): apply
 * write-denial layer 1 (0555 + uchg) to every already-approved live tool in
 * this scope that predates the staged/live split. Idempotent and best-effort
 * per file — a single unreadable/missing tool is reported, never aborts the
 * promotion the caller actually asked for.
 */
function migrateProtection(registry: _Registry, scope: _Scope): string[] {
  const notes: string[] = [];
  for (const tool of registry.tools) {
    if (tool?.status !== "approved" || typeof tool.path !== "string") continue;
    const normalized = scope.normalizeRegistered(tool.path);
    if (!normalized) continue;
    const abs = scope.scriptAbs(normalized);
    if (!existsSync(abs)) continue;
    let mode: number;
    try {
      mode = statSync(abs).mode & 0o777;
    } catch {
      continue;
    }
    if (mode === 0o555) continue; // already protected — nothing to do
    try {
      chmodSync(abs, 0o555);
    } catch (err) {
      notes.push(`Warning: could not protect pre-existing live tool ${abs}: ${_errorMessage(err)}`);
      continue;
    }
    const flagResult = _tryChflags("uchg", abs);
    notes.push(
      flagResult.ok
        ? `Migrated pre-existing live tool ${abs} to 0555 + uchg.`
        : `Migrated pre-existing live tool ${abs} to 0555 (uchg unavailable: ${flagResult.reason}).`,
    );
  }
  return notes;
}

/** Promotion options separate explicit read-only review from the inherited human-run mutation path. @internal */
export interface _ApproveOptions {
  rawPath: string;
  nameOnly?: boolean;
  commit: boolean;
  userScope: boolean;
}

/** Preview a draft or publish its pin and replacements after admission and placement succeed. @internal */
export function _runApprove({ rawPath, nameOnly, commit, userScope }: _ApproveOptions): number {
  const resolution = _resolveScope(userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const scope = resolution.scope;

  const requestedPath = scope.normalize(rawPath);
  if (!requestedPath) {
    process.stderr.write(scope.invalidPathMessage(rawPath));
    return 1;
  }

  const regPath = scope.regPath;
  if (!existsSync(regPath)) {
    process.stderr.write(
      `Error: no registry found at ${regPath}. Create a draft entry first — see ` +
        `skills/toolfab/references/registry-schema.md. Nothing written.\n`,
    );
    return 1;
  }

  const registry = _readRegistry(regPath);
  if (!registry) {
    process.stderr.write(
      `Error: ${regPath} is not a valid registry (malformed JSON or missing "tools" array). Nothing written.\n`,
    );
    return 1;
  }

  const target = _resolveLifecycleTarget(scope, registry.tools, "approve", rawPath, requestedPath, nameOnly);
  if (!target.ok) {
    process.stderr.write(target.error);
    return 1;
  }
  const { path, index: idx } = target;
  if (idx === -1) {
    process.stderr.write(
      `Error: no registry entry found with path "${path}". This tool only pins the hash and ` +
        `grants the permission — it does not invent name/purpose/args/scope/replaces. Author a ` +
        `draft entry first (see skills/toolfab/references/registry-schema.md). Nothing written.\n`,
    );
    return 1;
  }
  const entry = _required(registry.tools[idx]);
  const toolName = _registeredToolName(entry);
  // Read the editable proposal field only to detect an attempted rename.
  const proposedName = entry.name;
  if (entry.status === "approved" && typeof toolName === "string" && proposedName !== toolName) {
    const revoke = _revokeCommandFor(scope, registry, idx, path);
    process.stderr.write(
      `Error: "${_metadataText(proposedName)}" was approved as "${toolName}". ` +
        `Run \`${revoke}\` and re-draft. Nothing written.\n`,
    );
    return 1;
  }

  // The entry MUST carry a staged draft — promotion always moves bytes FROM
  // staging TO live; nothing is ever authored directly at the live path.
  const staged = _readStagedDraft(entry.staged);
  if (!staged) {
    process.stderr.write(
      `Error: registry entry "${path}" has no "staged" draft to promote. Author the draft under ` +
        `the staging namespace and add a "staged" field to the entry first — see ` +
        `skills/toolfab/references/registry-schema.md. Nothing written.\n`,
    );
    return 1;
  }
  const stagedRelPath = scope.normalizeStaged(staged.path);
  if (!stagedRelPath) {
    process.stderr.write(scope.invalidStagedPathMessage(staged.path));
    return 1;
  }
  const stagedAbs = scope.stagedAbs(stagedRelPath);
  if (!existsSync(stagedAbs)) {
    process.stderr.write(`Error: staged draft not found at ${stagedAbs}. Nothing written.\n`);
    return 1;
  }

  let stagedBytes: Buffer;
  try {
    stagedBytes = readFileSync(stagedAbs);
  } catch (err) {
    process.stderr.write(`Error: could not read ${stagedAbs}: ${_errorMessage(err)}. Nothing written.\n`);
    return 1;
  }
  const stagedSha = _sha256OfBytes(stagedBytes);

  // Promotion gate (staged-live-split.md §Promotion step 1): lint the staged
  // draft with the SAME gate `toolfab lint` runs — never a second, looser
  // check (cli-surface.md §Verbs). Errors refuse the promotion (and the
  // preview: a draft that cannot be promoted should say so at --dry-run
  // time, before a human ever reads the review surface); warnings surface in
  // the review output but do not block.
  const lint = _lintGate(stagedBytes, stagedAbs);
  if (lint.errors.length > 0) {
    process.stderr.write(
      `Error: the staged draft fails the proposal gate (toolfab lint). Fix it in staging and re-run.\n` +
        _renderLintReport(lint) +
        `Nothing written.\n`,
    );
    return 1;
  }
  const lintNotes = lint.warnings.map((w) => `Lint warning: ${w.rule}: ${w.message}`);
  // The gate above refuses an unsupported shebang, so the reviewed first
  // line names the interpreter `toolfab run` will hand these bytes to.
  const interpreter = _readShebang(stagedBytes.toString("utf8")).interpreter;
  if (!interpreter) {
    process.stderr.write(`Error: the staged draft does not name an interpreter toolfab can run. Nothing written.\n`);
    return 1;
  }

  const liveAbs = scope.scriptAbs(path);
  const isRevision = existsSync(liveAbs);
  let liveTextBefore = "";
  if (isRevision) {
    try {
      liveTextBefore = readFileSync(liveAbs, "utf8");
    } catch {
      liveTextBefore = "";
    }
  }

  // The rule runs the tool through the CLI by name, so the name must be one
  // `toolfab run` accepts.
  if (typeof toolName !== "string" || !_TOOL_NAME.test(toolName)) {
    process.stderr.write(
      `Error: registry entry "${path}" needs a "name" of letters, digits, ".", "_" or "-" (not starting ` +
        `with "." or "-"): it is the name \`toolfab run\` runs the tool by. Nothing written.\n`,
    );
    return 1;
  }
  const reservation = _nameReservationError(scope, registry, idx, toolName);
  if (reservation) {
    process.stderr.write(reservation);
    return 1;
  }
  const rule = _runRuleFor(toolName);
  const declaration = _pendingReplaces(entry, staged);
  const replacements = _readReplaces(declaration);
  if (declaration !== undefined && replacements === null) {
    process.stderr.write('Error: "replaces" must be a non-empty list of one-line command prefixes. Nothing written.\n');
    return 1;
  }
  const settingsFile = scope.settingsFile;
  // Tri-state for the preview: "yes"/"no" when settings.json is readable (or
  // absent), "unknown" when it exists but is malformed — the commit run will
  // refuse fail-closed on a malformed settings.json, so the preview must not
  // present it as a clean "no".
  const settingsExists = existsSync(settingsFile);
  const rawSettings = settingsExists ? readRegistrylike(settingsFile) : {};
  const existingSettings = _isRecord(rawSettings) ? rawSettings : null;
  const settingsMalformed = settingsExists && existingSettings === null;
  const allowList =
    existingSettings && _isRecord(existingSettings["permissions"]) && _isArray(existingSettings["permissions"]["allow"])
      ? existingSettings["permissions"]["allow"]
      : null;
  const alreadyGranted = allowList?.includes(rule) ?? false;
  const previousRule = typeof entry.permissionRule === "string" && entry.permissionRule !== rule
    ? entry.permissionRule
    : null;

  if (!commit) {
    const reviewSurface = isRevision
      ? _unifiedLineDiff(liveTextBefore, stagedBytes.toString("utf8"))
      : stagedBytes.toString("utf8");
    process.stdout.write(
      [
        `Tool: ${toolName}`,
        `Kind: ${isRevision ? "revision (diff against current live)" : "new tool (full text)"}`,
        `Live path: ${scope.displayPath(path, liveAbs)}`,
        `Staged draft: ${staged.path}${staged.note ? ` — ${_metadataText(staged.note)}` : ""}`,
        `Computed sha256 (staged): ${stagedSha}`,
        `Interpreter: ${interpreter}`,
        `Permission rule: ${rule}`,
        ...(replacements ? ["Replacement prefixes:", ...replacements.map(({ text }) => `  ${text}`)] : []),
        ...(previousRule !== null && allowList?.includes(previousRule) &&
        !_hasOtherGrantOwner(scope, path, previousRule)
          ? [`Previous rule to remove: ${_metadataText(previousRule)}`]
          : []),
        `Already in settings.json: ${
          settingsMalformed
            ? "unknown (settings.json is not valid JSON — the commit run will refuse until it is fixed)"
            : alreadyGranted
              ? "yes"
              : "no"
        }`,
        ...lintNotes,
        "",
        "--- review surface ---",
        reviewSurface,
        "--- end review surface ---",
        "",
        "DRY RUN — nothing written; re-run without --dry-run to apply.",
      ].join("\n") + "\n",
    );
    return 0;
  }

  // --- commit: the apply manifest, executed deterministically -------------
  // Validate settings.json BEFORE any write, so a malformed/non-object
  // settings.json aborts the *entire* apply rather than placing live and then
  // clobbering settings.json.
  const settingsCheck = _readSettingsStrict(settingsFile);
  if (!settingsCheck.ok) {
    process.stderr.write(`Error: ${settingsCheck.reason} Nothing written.\n`);
    return 1;
  }

  // SEAL + VERIFY (docs/toolfab/attest-it-admission.md §Promotion
  // integration, steps 3-4) — project scope only (D-018); runs BEFORE any
  // write. Lazy migration: a project that has never run `approve --setup`
  // is not opted in, and promotion behaves exactly as it did before this
  // feature (today's pin-only ceremony) — see docs/toolfab/
  // attest-it-admission.md §Migration and rollout.
  const admissionNotes: string[] = [];
  if (scope.kind === "project" && _isAdmissionConfigured(scope.root)) {
    const dirty = _checkCleanTree(scope.root);
    if (!dirty.ok) {
      process.stderr.write(`Error: admission refused — ${dirty.reason}. Nothing written.\n`);
      return 1;
    }

    const admission = _loadAdmissionState(scope.root);
    if (!admission.ok) {
      process.stderr.write(`Error: admission refused — ${admission.reason}. Nothing written.\n`);
      return 1;
    }

    // Human-driven vs agent-driven hosting (canon's crux distinction): the
    // attest-it prompt may ONLY ever run in a human's own TTY. When this
    // process itself has an interactive terminal, that IS the human's own
    // terminal (the toolfab PreToolUse hook already denies the agent-run
    // commit invocation entirely, so a commit-mode `approve` reaching this
    // line is, today, always human-driven) — seal inline. Otherwise, this
    // process facilitates only: it prints the exact seal command and polls
    // for the seal a human produced in a separate terminal; it never hosts
    // the prompt (AC3b).
    const interactive = process.stdin.isTTY && process.stdout.isTTY;
    const sealCommand = `attest-it run --suite ${_ADMISSION_SUITE_NAME}`;
    if (interactive && process.env["TOOLFAB_ATTEST_IT_SKIP_RUN"] !== "1") {
      process.stdout.write(`\nSealing admission — running \`${sealCommand}\` in this terminal:\n\n`);
      const sealResult = spawnSync("attest-it", ["run", "--suite", _ADMISSION_SUITE_NAME], {
        cwd: scope.root,
        stdio: "inherit",
      });
      if (sealResult.error || sealResult.status !== 0) {
        process.stderr.write(
          `\nError: admission sealing did not complete successfully. Nothing written.\n`,
        );
        return 1;
      }
    } else {
      const pollMs = Number(process.env["TOOLFAB_ATTEST_IT_POLL_MS"] ?? "2000");
      const pollAttempts = Number(process.env["TOOLFAB_ATTEST_IT_POLL_ATTEMPTS"] ?? "3");
      process.stdout.write(
        [
          "",
          "This tool is not the human sealing this admission (no interactive terminal here).",
          `Run this yourself, in your OWN terminal, then re-run approve:`,
          "",
          `  ${sealCommand}`,
          "",
          `Polling for the resulting seal (${String(pollAttempts)} attempt(s), ` +
            `${String(pollMs)}ms apart)...`,
        ].join("\n") + "\n",
      );
      let found = false;
      let lastReason = "no seal check ran";
      for (let attempt = 0; attempt < pollAttempts; attempt++) {
        const check = _verifyAdmissionSeal(scope.root, admission.pin);
        if (check.ok) {
          found = true;
          break;
        }
        lastReason = check.reason;
        if (attempt < pollAttempts - 1) {
          sleepSync(pollMs);
        }
      }
      if (!found) {
        process.stderr.write(
          `\nError: no valid admission seal appeared (${lastReason}). Run \`${sealCommand}\` in your ` +
            `own terminal, then re-run approve. Nothing written.\n`,
        );
        return 1;
      }
    }

    const verifyResult = _verifyAdmissionSeal(scope.root, admission.pin);
    if (!verifyResult.ok) {
      process.stderr.write(`Error: admission refused — ${verifyResult.reason}. Nothing written.\n`);
      return 1;
    }
    admissionNotes.push(
      `Admission sealed and verified (attest-it gate "${_ADMISSION_SUITE_NAME}", fingerprint ${verifyResult.fingerprint}).`,
    );
  }

  const rollback: ApprovalRollback[] = [];
  let action = "preserve the current live script";
  let grantNotes: string[];
  let placedSha: string;
  let placedInterpreter: ReturnType<typeof _readShebang>["interpreter"];
  let uchgResult: ReturnType<typeof _tryChflags>;
  let staleRegistryNote: string | null = null;
  let savedSettings: ReturnType<typeof preserveSettings> | null = null;
  try {
    const previousLive = isRevision
      ? { bytes: readFileSync(liveAbs), mode: statSync(liveAbs).mode & 0o7777 }
      : null;
    if (isRevision && _chflagsAvailable()) {
      const cleared = _tryChflags("nouchg", liveAbs);
      if (!cleared.ok) {
        process.stderr.write(
          [
            `Error: could not clear the immutable flag before promotion.`,
            `  path: ${liveAbs}`,
            `  flag: uchg (chflags nouchg failed: ${cleared.reason})`,
            `  Live is untouched.`,
            `  Remedy: run \`chflags nouchg ${_formatPathArgument(liveAbs)}\` by hand to diagnose (permissions, ownership), then re-run approve.`,
          ].join("\n") + "\n",
        );
        return 1;
      }
    }
    killAfter("nouchg");

    // Keep the old pin and replacement list visible while preparing the
    // new script. Until publication the old pin rejects different bytes.
    let placed = false;
    rollback.push({ path: liveAbs, undo() {
      if (placed) restoreLive(liveAbs, stagedBytes, previousLive);
      else if (previousLive?.mode === 0o555) _tryChflags("uchg", liveAbs);
    } });
    action = `place the staged script at ${liveAbs}`;
    _atomicWrite(liveAbs, stagedBytes);
    placed = true;
    killAfter("place");

    action = `protect the staged script at ${liveAbs}`;
    chmodSync(liveAbs, 0o555);
    uchgResult = _tryChflags("uchg", liveAbs);
    killAfter("mode");

    // The pin comes from the file in place and must identify the staged bytes.
    action = `pin the staged script at ${liveAbs}`;
    const placedBytes = readFileSync(liveAbs);
    if (!placedBytes.equals(stagedBytes)) throw new Error("the placed script differs from the staged bytes");
    placedSha = _sha256OfBytes(placedBytes);
    placedInterpreter = _readShebang(placedBytes.toString("utf8")).interpreter;
    if (!placedInterpreter) throw new Error("the placed script does not name a supported interpreter");

    // Merge into current shared settings after the script is ready. The
    // new grant still depends on a matching approved pin to run the tool.
    action = `write the grant in ${settingsFile}`;
    const freshSettings = _readSettingsStrict(settingsFile);
    if (!freshSettings.ok) throw new Error(freshSettings.reason);
    const { value: settingsBefore } = freshSettings;
    const permissions = _isRecord(settingsBefore["permissions"]) ? settingsBefore["permissions"] : {};
    const allowBefore = _isArray(permissions["allow"]) ? permissions["allow"] : [];
    const previousGrant = previousRule !== null && allowBefore.includes(previousRule) ? previousRule : null;
    const removed = previousGrant !== null && !_hasOtherGrantOwner(scope, path, previousGrant) ? previousGrant : null;
    const allowKept = removed === null ? allowBefore : allowBefore.filter((grant) => grant !== removed);
    const added = allowKept.includes(rule) ? null : rule;
    const allowAfter = added === null ? allowKept : [...allowKept, added];
    const settingsWritten = _toJsonFile({ ...settingsBefore, permissions: { ...permissions, allow: allowAfter } });
    if (added !== null || removed !== null) {
      const saved = preserveSettings(settingsFile);
      savedSettings = saved;
      rollback.push({
        path: settingsFile,
        undo() {
          restoreGrant(settingsFile, saved.backup, settingsWritten, added, removed);
          saved.discard();
          savedSettings = null;
        },
      });
      _atomicWrite(settingsFile, settingsWritten);
    }
    grantNotes = [added === null
      ? `Rule already present in ${settingsFile} (no-op).`
      : `Added rule to ${settingsFile} permissions.allow.`];
    if (removed !== null) {
      grantNotes.push(`Removed the previous rule ${removed}.`);
    } else if (previousGrant !== null) {
      grantNotes.push(`Kept the previous rule ${previousGrant} because another approved tool uses it.`);
    }
    killAfter("rule");

    // Commit the pin and replacement list together. If a peer edited the
    // registry, keep their changes and require the selected entry to match.
    action = `publish the approval in ${regPath}`;
    maybeCorruptRegistryForTest(regPath);
    const current = _readRegistry(regPath);
    if (current === null) {
      staleRegistryNote = `Warning: ${regPath} could not be re-read as a valid registry after the grant write. ` +
        "Falling back to the registry read at the start of approval.";
    }
    const publication = current ?? registry;
    const selected = _findToolEntry(publication.tools, path);
    if (selected.ambiguous || !isDeepStrictEqual(publication.tools[selected.index], entry)) {
      throw new Error("the registry entry changed during approval");
    }
    if (_nameReservationError(scope, publication, selected.index, toolName)) {
      throw new Error("another registry entry reserved the tool name during approval");
    }
    const { staged: _staged, ...withoutStaged } = entry;
    const approvedEntry: _ToolEntry = {
      ...withoutStaged,
      ...(replacements ? { replaces: replacements.map(({ text }) => text) } : {}),
      path,
      status: "approved",
      approvedName: toolName,
      approvedSha256: placedSha,
      interpreter: placedInterpreter,
      permissionRule: rule,
    };
    const finalTools = publication.tools.slice();
    finalTools[selected.index] = approvedEntry;
    _atomicWrite(regPath, _toJsonFile({ ...publication, tools: finalTools }));
  } catch (error) {
    process.stderr.write(`Error: could not ${action}: ${_errorMessage(error)}. The draft is still staged. Re-run approve after fixing the issue.\n`);
    restoreApproval(rollback);
    cleanSettingsBackups(settingsFile);
    return 1;
  }

  if (savedSettings !== null) {
    try {
      savedSettings.discard();
    } catch (error) {
      process.stderr.write(`Warning: could not remove saved settings: ${_errorMessage(error)}\n`);
    }
  }
  cleanSettingsBackups(settingsFile);

  // The successful approval can now migrate other approved artifacts.
  const migrationNotes = migrateProtection(registry, scope);

  let stagingRemoved = false;
  try {
    if (existsSync(stagedAbs)) unlinkSync(stagedAbs);
    stagingRemoved = true;
  } catch (err) {
    process.stderr.write(`Warning: could not remove staged draft ${stagedAbs}: ${_errorMessage(err)}\n`);
  }

  process.stdout.write(
    [
      ...admissionNotes,
      ...migrationNotes,
      ...(staleRegistryNote ? [staleRegistryNote] : []),
      ...lintNotes,
      `Promoted ${staged.path} -> ${scope.displayPath(path, liveAbs)}`,
      `Pinned: status=approved, approvedSha256=${placedSha}, interpreter=${placedInterpreter}`,
      `permissionRule set to: ${rule}`,
      ...grantNotes,
      `Live file mode: 0555${uchgResult.ok ? " + uchg" : ` (uchg unavailable: ${uchgResult.reason})`}.`,
      ...(stagingRemoved ? ["Staging draft removed."] : []),
    ].join("\n") + "\n",
  );
  return 0;
}

/** Lenient JSON read used only for the dry-run "already granted?" display. */
function readRegistrylike(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}
