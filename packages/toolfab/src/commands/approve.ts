import { _isRecord, _isArray } from '../lib/validation.js';
import { _errorMessage } from '../lib/validation.js';
import { _required } from '../lib/validation.js';
/**
 * `toolfab approve` — the one trust boundary (docs/toolfab/cli-surface.md
 * §Verbs): promotes an agent-authored staging draft into the tool's live path
 * as a deterministic apply manifest (nouchg -> atomic place -> chmod 0555 +
 * uchg -> compute pin -> apply host policy -> publish approval -> remove the staging
 * file), per docs/toolfab/staged-live-split.md §Promotion.
 *
 * The commit run is a HUMAN act, run in the human's own terminal — the
 * toolfab PreToolUse hook denies agent-run commit invocations, and this
 * command's help is written for that human. Agents preview with --dry-run.
 *
 * Fail-closed: any validation failure before the apply begins exits non-zero
 * and writes nothing; a failure mid-apply leaves live refused-closed (its pin
 * won't match) until a re-run, and the apply is idempotent so a re-run
 * converges rather than double-applying. A failed first approval withdraws its
 * host policy additions before the approval is published.
 */
import { chmodSync, existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import {
  _atomicWrite,
  _chflagsAvailable,
  _isMissingPath,
  _readSettingsStrict,
  _sha256OfBytes,
  _toJsonFile,
  _tryChflags,
} from "../lib/fsutil.js";
import { _unifiedLineDiff } from "../lib/diff.js";
import { _formatPathArgument } from "../lib/invocation-path.js";
import { _ambiguousEntryMessage, _findToolEntry, _readRegistry, _readStagedDraft, _metadataText, type _Registry, type _ToolEntry } from "../lib/registry.js";
import { _resolveScope, _sameFile, type _Scope } from "../lib/scope.js";
import { _lintGate, _renderLintReport } from "./lint.js";
import { _readShebang } from "../lib/interpreter.js";
import { _runRuleFor, _TOOL_NAME } from "../lib/run-rule.js";
import { _readReplaces } from "../lib/replaces.js";
import { _approvedToolName, _recordedReplacementSoftDenies, _renderReplacementPolicy, _replacementRulesOwnedByPeer, _replacementRulesPath, _replacementRulesRecord, _replacementSoftDenyLabel, _withReplacementSoftDenies, _writeReplacementRules } from "../lib/replacement-policy.js";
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

/**
 * Test-only fault injection: clobbers the on-disk registry with invalid JSON
 * immediately before step 6 re-reads it, simulating a concurrent edit or
 * corruption between step 4's pin-write and step 6's read. Never engages
 * unless TOOLFAB_APPROVE_CORRUPT_REGISTRY_STEP6 is set.
 */
function maybeCorruptRegistryForTest(regPath: string): void {
  if (process.env["TOOLFAB_APPROVE_CORRUPT_REGISTRY_STEP6"] === "1") {
    writeFileSync(regPath, "not valid json {{{ this simulates corruption", "utf8");
  }
}

/** An inverse for one completed promotion write before approval publication. */
interface HostPolicyRollback {
  readonly path: string;
  readonly undo: () => void;
}

/** A missing dedicated rules file has no prior contents to restore. */
function readRulesFile(path: string): Buffer | null {
  try {
    return readFileSync(path);
  } catch (error) {
    if (!_isMissingPath(error)) throw error;
    return null;
  }
}

/** Restore a dedicated Codex file only while it still reflects this approval's change. */
function writeCodexPolicy(path: string, content: string, rollback: HostPolicyRollback[]): void {
  const before = readRulesFile(path);
  const written = content ? Buffer.from(content) : null;
  _writeReplacementRules(path, content);
  rollback.push({ path, undo: () => {
    const current = readRulesFile(path);
    if (written === null ? current !== null : !current?.equals(written)) return;
    if (before === null) _writeReplacementRules(path, "");
    else _atomicWrite(path, before);
  } });
}

/** Undo this approval's own changes in fresh shared settings. */
function undoClaudePolicy(
  path: string,
  addedGrant: string | null,
  addedDenials: readonly string[],
  createdSettings: Record<string, unknown> | null,
  removedGrant: string | null,
  removedDenials: readonly string[],
): void {
  if (addedGrant === null && addedDenials.length === 0 && removedGrant === null && removedDenials.length === 0) return;
  const current = _readSettingsStrict(path);
  if (!current.ok) throw new Error(current.reason);
  // Only remove a file created by this approval if it still contains
  // exactly that initial policy, including the generated defaults.
  if (createdSettings !== null && isDeepStrictEqual(current.value, createdSettings)) {
    try {
      unlinkSync(path);
    } catch (error) {
      if (!_isMissingPath(error)) throw error;
    }
    return;
  }
  let settings = current.value;
  // A surviving approval can inherit the explicit Claude defaults. Only the
  // generated per-tool prose and the execution grant belong to this approval.
  const changes = [
    { section: "permissions", key: "allow", added: addedGrant === null ? [] : [addedGrant], removed: removedGrant === null ? [] : [removedGrant] },
    { section: "autoMode", key: "soft_deny", added: addedDenials, removed: removedDenials },
  ];
  for (const { section, key, added, removed } of changes) {
    const fields = settings[section];
    if (!_isRecord(fields) || !_isArray(fields[key]) || (added.length === 0 && removed.length === 0)) continue;
    const before = fields[key];
    const kept = before.filter((entry) => typeof entry !== "string" || !added.includes(entry));
    const restored = removed.filter((entry) => !kept.includes(entry));
    if (before.length !== kept.length || restored.length) {
      const after = [...kept, ...restored];
      settings = { ...settings, [section]: { ...fields, [key]: after } };
    }
  }
  if (settings !== current.value) _atomicWrite(path, _toJsonFile(settings));
}

/** Restore all completed writes independently so one unavailable host cannot strand the other. */
function restoreHostPolicy(rollback: HostPolicyRollback[]): void {
  for (const { path, undo } of rollback.reverse()) {
    try {
      undo();
    } catch (error) {
      process.stderr.write(`Error: could not restore host policy at ${path}: ${_errorMessage(error)}.\n`);
    }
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
  commit: boolean;
  userScope: boolean;
}

/** Preview or apply the inherited staged-to-live promotion, retaining pin-before-grant ordering and admission checks. @internal */
export function _runApprove({ rawPath, commit, userScope }: _ApproveOptions): number {
  const resolution = _resolveScope(userScope);
  if (!resolution.ok) {
    process.stderr.write(resolution.error);
    return 1;
  }
  const scope = resolution.scope;

  const path = scope.normalize(rawPath);
  if (!path) {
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

  const found = _findToolEntry(registry.tools, path);
  if (found.ambiguous) {
    process.stderr.write(_ambiguousEntryMessage(path));
    return 1;
  }
  const idx = found.index;
  if (idx === -1) {
    process.stderr.write(
      `Error: no registry entry found with path "${path}". This tool only pins the hash and ` +
        `grants the permission — it does not invent name/purpose/args/scope/replaces. Author a ` +
        `draft entry first (see skills/toolfab/references/registry-schema.md). Nothing written.\n`,
    );
    return 1;
  }
  const entry = _required(registry.tools[idx]);
  const wasApproved = entry.status === "approved";
  const approvedName = wasApproved ? _approvedToolName(scope.kind, entry) : null;
  if (approvedName !== null && entry.name !== approvedName) {
    process.stderr.write(
      `Error: "${_metadataText(entry.name)}" was approved as "${approvedName}". ` +
        `Revoke it under its approved name "${approvedName}" and re-draft. Nothing written.\n`,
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
  const toolName = entry.name;
  if (typeof toolName !== "string" || !_TOOL_NAME.test(toolName)) {
    process.stderr.write(
      `Error: registry entry "${path}" needs a "name" of letters, digits, ".", "_" or "-" (not starting ` +
        `with "." or "-"): it is the name \`toolfab run\` runs the tool by. Nothing written.\n`,
    );
    return 1;
  }
  const rule = _runRuleFor(toolName);
  const declaration = staged.replaces === undefined ? entry.replaces : staged.replaces;
  if (declaration === undefined && entry.status !== "approved") {
    process.stderr.write('Error: first approval requires a non-empty "replaces" list. Add a prefix with toolfab draft --replaces before approving. Nothing written.\n');
    return 1;
  }
  const replacements = _readReplaces(declaration);
  if (declaration !== undefined && replacements === null) {
    process.stderr.write('Error: "replaces" must be a non-empty list of one-line command prefixes. Nothing written.\n');
    return 1;
  }
  const policy = _renderReplacementPolicy(scope.kind, toolName, replacements ?? [], scope.displayPath(path, liveAbs), entry.args);
  const codexRulesRecord = replacements ? _replacementRulesRecord(scope, toolName) : null;
  const codexRulesPath = _replacementRulesPath(scope, codexRulesRecord);
  let previousCodexRulesPath: string | null;
  try {
    previousCodexRulesPath = _replacementRulesPath(scope, entry.codexRulesPath);
  } catch (error) {
    process.stderr.write(`Error: ${_errorMessage(error)}. Nothing written.\n`);
    return 1;
  }
  const otherApproved = registry.tools.filter((tool, i) => i !== idx && tool?.status === "approved");
  const settingsFile = scope.settingsFile;
  const claudePolicy = scope.homeProject ? [] : policy.claude;
  const claudeLabel = _replacementSoftDenyLabel(scope.kind, toolName);
  const previousDenials = wasApproved ? _recordedReplacementSoftDenies(scope, entry) : [];

  /** The requested name can issue host policy only after its prior owners release their recorded artifacts. */
  const assertPolicyAvailable = (current: _Registry, toolIndex: number): void => {
    for (const [index, peer] of current.tools.entries()) {
      if (index === toolIndex || peer?.status !== "approved") continue;
      const owned = [];
      if (_replacementRulesOwnedByPeer(scope, codexRulesPath, [peer])) owned.push("Codex rules");
      if (_recordedReplacementSoftDenies(scope, peer).some((denial) => denial.startsWith(claudeLabel))) {
        owned.push("Claude Code soft denials");
      }
      if (peer.permissionRule === rule) owned.push("run grant");
      if (owned.length === 0) continue;
      const owner = _metadataText(peer.name ?? "(unnamed)");
      const ownerPath = typeof peer.path === "string" ? ` (${_metadataText(peer.path)})` : "";
      throw new Error(`approved tool "${owner}"${ownerPath} owns host policy for "${toolName}" ` +
        `(${owned.join(", ")}). Reapprove or revoke it first`);
    }
    if (current.tools.some((tool, index) => index !== toolIndex && tool?.name === toolName)) {
      throw new Error(`another entry in ${regPath} is also named "${toolName}". \`toolfab run\` finds a tool by name, ` +
        "so each name must be unique. Rename one");
    }
  };

  try {
    assertPolicyAvailable(registry, idx);
  } catch (error) {
    process.stderr.write(`Error: ${_errorMessage(error)}. Nothing written.\n`);
    return 1;
  }

  /** Withdraw exact old entries unless a peer still owns them. */
  function claudeCleanup(current: _Registry, toolIndex: number): { grant: string | null; denials: Set<string> } {
    const peers = current.tools.filter((tool, i): tool is _ToolEntry => i !== toolIndex && tool?.status === "approved");
    const peerDenials = new Set(peers.flatMap((tool) => _recordedReplacementSoftDenies(scope, tool)));
    const previousGrantShared = peers.some((tool) => tool.permissionRule === entry.permissionRule);
    const grant = typeof entry.permissionRule === "string" && entry.permissionRule !== rule && !previousGrantShared
      ? entry.permissionRule
      : null;
    const denials = new Set([...previousDenials.filter((denial) => !peerDenials.has(denial)), ...claudePolicy]);
    return { grant, denials };
  }

  /** Take a fresh registry view before a write so publishing this tool preserves other approvals. */
  const readCurrentEntry = (): { registry: _Registry; index: number } => {
    const current = _readRegistry(regPath);
    if (!current) throw new Error(`could not read a valid registry at ${regPath}`);
    const foundCurrent = _findToolEntry(current.tools, path);
    if (foundCurrent.ambiguous) throw new Error(_ambiguousEntryMessage(path).trim());
    if (foundCurrent.index === -1) throw new Error(`registry entry "${path}" disappeared`);
    assertPolicyAvailable(current, foundCurrent.index);
    return { registry: current, index: foundCurrent.index };
  };

  const initialCleanup = claudeCleanup(registry, idx);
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

  if (!commit) {
    const reviewSurface = isRevision
      ? _unifiedLineDiff(liveTextBefore, stagedBytes.toString("utf8"))
      : stagedBytes.toString("utf8");
    process.stdout.write(
      [
        `Tool: ${_metadataText(entry.name ?? "(unnamed)")}`,
        `Kind: ${isRevision ? "revision (diff against current live)" : "new tool (full text)"}`,
        `Live path: ${scope.displayPath(path, liveAbs)}`,
        `Staged draft: ${staged.path}${staged.note ? ` — ${_metadataText(staged.note)}` : ""}`,
        `Computed sha256 (staged): ${stagedSha}`,
        `Interpreter: ${interpreter}`,
        `Permission rule: ${rule}`,
        ...(replacements ? [
          "Replacement prefixes:",
          ...replacements.map(({ text }) => `  ${text}`),
          codexRulesPath
            ? `Codex rules: ${codexRulesPath} (native forbidden prefixes)`
            : "Codex rules: skipped because the project root is the home directory. The hook enforces these prefixes.",
          ...(codexRulesPath && replacements.some(({ text }) => text.includes("*"))
            ? ["Codex native rules match literal asterisks. The hook enforces wildcard matching."]
            : []),
          scope.homeProject
            ? "Claude Code soft denials: skipped because the project root is the home directory. The hook enforces these prefixes."
            : scope.kind === "project"
              ? `Claude Code soft denials: ${settingsFile} (project settings are ignored in auto mode. The hook enforces these prefixes.)`
              : `Claude Code soft denials: ${settingsFile} (user settings for the native auto mode classifier. Soft denials can be overridden.)`,
        ] : []),
        ...(initialCleanup.grant !== null && allowList?.includes(initialCleanup.grant)
          ? [`Previous rule to remove: ${_metadataText(initialCleanup.grant)}`]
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
  try {
    _withReplacementSoftDenies(settingsCheck.value, (denial) => initialCleanup.denials.has(denial), claudePolicy);
  } catch (error) {
    process.stderr.write(`Error: ${settingsFile}: ${_errorMessage(error)}. Nothing written.\n`);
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

  // Rollout migration (§Rollout): protect any pre-existing approved live
  // tools in this scope that predate the split. Never aborts this promotion
  // on a per-file failure.
  const rollback: HostPolicyRollback[] = [];
  let oldLive: { bytes: Buffer; mode: number } | undefined;
  if (wasApproved && isRevision) {
    try {
      oldLive = { bytes: readFileSync(liveAbs), mode: statSync(liveAbs).mode & 0o777 };
    } catch (error) {
      process.stderr.write(`Error: could not preserve the approved script at ${liveAbs}: ${_errorMessage(error)}. Nothing written.\n`);
      return 1;
    }
  }
  const migrationNotes = migrateProtection(registry, scope);

  // Step 1: nouchg the live path, if it exists and carries the flag from a
  // prior promotion. A genuine `chflags nouchg` failure on a platform that
  // HAS the binary aborts BEFORE any write with a legible, actionable error;
  // chflags being absent entirely is a known graceful degradation.
  if (isRevision && _chflagsAvailable()) {
    const nouchgResult = _tryChflags("nouchg", liveAbs);
    if (!nouchgResult.ok) {
      process.stderr.write(
        [
          `Error: could not clear the immutable flag before promotion.`,
          `  path: ${liveAbs}`,
          `  flag: uchg (chflags nouchg failed: ${nouchgResult.reason})`,
          `  Live is untouched — nothing was written.`,
          `  Remedy: run \`chflags nouchg ${_formatPathArgument(liveAbs)}\` by hand to diagnose (permissions, ownership), then re-run approve.`,
        ].join("\n") + "\n",
      );
      return 1;
    }
  }
  killAfter("nouchg");

  // Step 2: atomic place — the rename itself is atomic, so a thrown error
  // here means it did NOT happen: live is exactly as it was before.
  try {
    _atomicWrite(liveAbs, stagedBytes);
  } catch (err) {
    process.stderr.write(
      `Error: could not place the staged bytes at ${liveAbs}: ${_errorMessage(err)}. ` +
        `The place step is atomic (write to a temp file, then rename) — it either fully happens or not at all, ` +
        `and it did not: live is unchanged. Fix the underlying issue (disk space, parent directory permissions) and re-run approve.\n`,
    );
    return 1;
  }
  if (oldLive) {
    const { bytes, mode } = oldLive;
    rollback.push({ path: liveAbs, undo() {
      if (!readFileSync(liveAbs).equals(stagedBytes)) return;
      if (_chflagsAvailable()) {
        const result = _tryChflags("nouchg", liveAbs);
        if (!result.ok) throw new Error(result.reason);
      }
      _atomicWrite(liveAbs, bytes);
      chmodSync(liveAbs, mode);
      _tryChflags("uchg", liveAbs);
    } });
  }
  killAfter("place");

  // Step 3: chmod 0555 (r-x, no write bit) + uchg (best-effort BSD immutable
  // flag) — write-denial layer 1. By this point the new bytes are placed but
  // the registry pin has not been updated, so invocation already fails closed
  // (layer 3) on its own; state that honestly rather than crashing.
  try {
    chmodSync(liveAbs, 0o555);
  } catch (err) {
    process.stderr.write(
      `Error: staged bytes were placed at ${liveAbs} but chmod 0555 failed: ${_errorMessage(err)}. ` +
        `Live now holds the new bytes but is neither mode-protected nor re-pinned; its hash no longer matches ` +
        `the registered pin, so invocation already fails closed. Re-run approve to converge.\n`,
    );
    return 1;
  }
  const uchgResult = _tryChflags("uchg", liveAbs);
  killAfter("mode");

  // Step 4: recompute the pin from the bytes actually PLACED on disk — never
  // trust the staged.sha256 bookkeeping field or the sha computed before the
  // write (time-of-check != time-of-use guard).
  let placedBytes: Buffer;
  try {
    placedBytes = readFileSync(liveAbs);
  } catch (err) {
    process.stderr.write(
      `Error: promotion placed ${liveAbs} but it could not be re-read to pin the hash: ${_errorMessage(err)}. ` +
        `Live is now in an unpinned state — re-run approve to converge.\n`,
    );
    return 1;
  }
  const placedSha = _sha256OfBytes(placedBytes);
  // Pin the interpreter from the placed bytes too, so the pin and the name
  // describe the same file even if staging changed after the gate read it.
  const placedInterpreter = _readShebang(placedBytes.toString("utf8")).interpreter;
  if (!placedInterpreter) {
    process.stderr.write(
      `Error: the bytes placed at ${liveAbs} do not name an interpreter toolfab can run, so they were not pinned. ` +
        `Live is refused closed until approve is re-run.\n`,
    );
    return 1;
  }

  const pinnedEntry: _ToolEntry = {
    ...entry,
    ...(replacements ? { replaces: replacements.map(({ text }) => text) } : {}),
    codexRulesPath: codexRulesRecord,
    softDenyRules: claudePolicy,
    path,
    status: "approved",
    approvedName: toolName,
    approvedSha256: placedSha,
    interpreter: placedInterpreter,
    permissionRule: rule,
  };
  // Step 5: apply native policies before publishing the new approval.
  // A failed reapproval restores its live bytes and host policy under the
  // existing pin. A first approval has no earlier live version to restore.
  let action = "apply host policy";
  let addedGrant: string | null;
  let removedGrant: string | null;
  let publishedRegistry: _Registry;
  try {
    // A first approval records its intended destination for interruption
    // recovery. A revision keeps its published destination until commit.
    if (!wasApproved && entry.codexRulesPath !== codexRulesRecord) {
      const pending = readCurrentEntry();
      const pendingTools = pending.registry.tools.slice();
      pendingTools[pending.index] = { ...pendingTools[pending.index], codexRulesPath: codexRulesRecord };
      _atomicWrite(regPath, _toJsonFile({ ...pending.registry, tools: pendingTools }));
    }
    if (codexRulesPath !== null) {
      readCurrentEntry();
      writeCodexPolicy(codexRulesPath, policy.codex, rollback);
    }
    const current = readCurrentEntry();
    const cleanup = claudeCleanup(current.registry, current.index);
    // Codex installation can overlap another approval. Only the settings
    // read at this write boundary may supply the permissions and labels.
    const freshSettings = _readSettingsStrict(settingsFile);
    if (!freshSettings.ok) throw new Error(freshSettings.reason);
    const withSoftDenials = _withReplacementSoftDenies(freshSettings.value, (denial) => cleanup.denials.has(denial), claudePolicy);
    const permissions = _isRecord(withSoftDenials["permissions"]) ? withSoftDenials["permissions"] : {};
    const allowBefore = _isArray(permissions["allow"]) ? permissions["allow"] : [];
    removedGrant = cleanup.grant !== null && allowBefore.includes(cleanup.grant) ? cleanup.grant : null;
    const allowKept = removedGrant === null ? allowBefore : allowBefore.filter((existing) => existing !== removedGrant);
    addedGrant = allowKept.includes(rule) ? null : rule;
    const allowAfter = addedGrant === null ? allowKept : [...allowKept, addedGrant];
    const settingsAfter = { ...withSoftDenials, permissions: { ...permissions, allow: allowAfter } };
    _atomicWrite(settingsFile, _toJsonFile(settingsAfter));
    const autoMode = freshSettings.value["autoMode"];
    const beforeSoftDenials = _isRecord(autoMode) && _isArray(autoMode["soft_deny"]) ? autoMode["soft_deny"] : [];
    const addedSoftDenials = claudePolicy.filter((denial) => !beforeSoftDenials.includes(denial));
    const removedSoftDenials = wasApproved ? beforeSoftDenials.filter((denial): denial is string =>
      typeof denial === "string" && cleanup.denials.has(denial) && !claudePolicy.includes(denial)) : [];
    rollback.push({ path: settingsFile, undo() {
      undoClaudePolicy(settingsFile, addedGrant, addedSoftDenials, freshSettings.exists ? null : settingsAfter,
        wasApproved ? removedGrant : null, removedSoftDenials);
    } });
    // Only withdraw a separate old file once its successor is installed.
    // Compare after installation so a directory symlink cannot hide that
    // the two paths still point at the same file.
    if (previousCodexRulesPath !== null &&
      (codexRulesPath === null || !_sameFile(previousCodexRulesPath, codexRulesPath)) &&
      !_replacementRulesOwnedByPeer(scope, previousCodexRulesPath, otherApproved)) {
      writeCodexPolicy(previousCodexRulesPath, "", rollback);
    }
    killAfter("rule");
    action = "publish approval";
    const publication = readCurrentEntry();
    const toolsWithPin = publication.registry.tools.slice();
    toolsWithPin[publication.index] = pinnedEntry;
    publishedRegistry = { ...publication.registry, tools: toolsWithPin };
    _atomicWrite(regPath, _toJsonFile(publishedRegistry));
  } catch (error) {
    process.stderr.write(`Error: could not ${action}: ${_errorMessage(error)}. The draft is still staged; re-run approve.\n`);
    restoreHostPolicy(rollback);
    return 1;
  }
  killAfter("pin");

  // Step 6: clear "staged" from the registry entry (a second registry write)
  // and remove the staging file. Re-read the registry from disk in case a
  // concurrent process touched other entries; if the re-read comes back
  // corrupted, fall back to the in-memory approved state rather than
  // throwing — the tool is already placed, pinned, and granted, so step 6
  // must degrade gracefully, not crash.
  maybeCorruptRegistryForTest(regPath);
  let registryAfterRule = _readRegistry(regPath);
  let staleRegistryNote: string | null = null;
  if (!registryAfterRule) {
    staleRegistryNote =
      `Warning: ${regPath} could not be re-read as a valid registry after the rule was granted ` +
      `(missing "tools" array — concurrent edit or corruption?); falling back to this promotion's ` +
      `in-memory state to clear "staged". Re-run approve if the registry looks wrong afterward.`;
    registryAfterRule = publishedRegistry;
  }
  const idxAfterRule = registryAfterRule.tools.findIndex((t) => t?.path === path);
  const finalTools = registryAfterRule.tools.slice();
  if (idxAfterRule !== -1) {
    const { staged: _staged, ...withoutStaged } = _required(registryAfterRule.tools[idxAfterRule]);
    finalTools[idxAfterRule] = withoutStaged;
  }
  _atomicWrite(regPath, _toJsonFile({ ...registryAfterRule, tools: finalTools }));

  try {
    if (existsSync(stagedAbs)) unlinkSync(stagedAbs);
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
      addedGrant === null
        ? `Rule already present in ${settingsFile} (no-op).`
        : `Added rule to ${settingsFile} permissions.allow.`,
      ...(removedGrant === null ? [] : [`Removed the previous rule ${removedGrant}.`]),
      `Live file mode: 0555${uchgResult.ok ? " + uchg" : ` (uchg unavailable: ${uchgResult.reason})`}.`,
      `Staging draft removed.`,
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
