import { _isRecord, _isArray } from '../lib/validation.js';
import { _errorMessage } from '../lib/validation.js';
import { _required } from '../lib/validation.js';
/**
 * `toolfab revoke` — the symmetric demotion/retirement counterpart to
 * `approve` (docs/toolfab/staged-live-split.md §Promotion, "Demotion/
 * retirement"; docs/toolfab/attest-it-admission.md §Promotion integration:
 * "Revocation stays human-gated through the same ceremony; a revoked tool's
 * seal is not deleted... the registry state and live placement are what
 * change."). It runs its own safety-ordered apply manifest, deliberately in
 * the OPPOSITE order from promotion, so the standing capability is always
 * gone before the artifact:
 *
 *   1. remove the permissionRule from the scope's settings.json FIRST — the
 *      capability disappears before anything else changes, so there is
 *      never a window where an allow rule names a path that's about to stop
 *      being live;
 *   2. if a registry entry exists, mark it status: "retired" — steering
 *      only ever treats a status:"approved" entry as registered (per the
 *      steering <-> toolfab contract), so changing status withdraws the
 *      registry prefixes after native policy has been removed;
 *   3. clear the BSD immutable flag where available and remove the live
 *      file.
 *
 * Each step is independently idempotent (checks current state, only acts if
 * something remains to do), so revoking an already-retired or never-
 * registered tool converges to a clean no-op rather than an error, and a
 * kill mid-manifest never leaves a stale allow rule for a path whose
 * registration has already been removed.
 *
 * A registry entry is NOT a precondition for tearing down a standing grant:
 * an explicit `revoke <path>` honors the "never leave a stale grant"
 * invariant regardless of registry state. If the registry is missing
 * entirely, or has no entry for this path (manual edit, corruption, a
 * registry that was reset without going through revoke first), the rule is
 * derived from the path itself and any stale settings.json rule or lingering
 * live file is still torn down — there is just no registry entry left to
 * flip to "retired". Only a malformed (present-but-unparseable) registry is
 * a hard error, because in that case the entry's true state can't be proven
 * either way.
 *
 * Retired entries are KEPT, not deleted — approvedSha256/permissionRule/
 * replaces and other registration metadata survive so a tool's history stays auditable.
 *
 * Like approve, the commit run is a HUMAN act, run in the human's own
 * terminal — the toolfab PreToolUse hook denies agent-run commit
 * invocations, and this command's help is written for that human. Agents
 * preview with --dry-run.
 */
import { existsSync, statSync, unlinkSync } from "node:fs";
import { _atomicWrite, _chflagsAvailable, _isMissingPath, _readSettingsStrict, _toJsonFile, _tryChflags } from "../lib/fsutil.js";
import { _formatPathArgument } from "../lib/invocation-path.js";
import { _ambiguousEntryMessage, _findToolEntry, _readRegistry, _metadataText, type _Registry, type _ToolEntry } from "../lib/registry.js";
import { _registryPathFor, _resolveScope, _sameFile, _userRegistryPath } from "../lib/scope.js";
import { _approvedToolName, _pendingReplacementPolicy, _recordedReplacementSoftDenies, _replacementRulesOwnedByPeer, _replacementRulesPath, _withReplacementSoftDenies, _writeReplacementRules } from "../lib/replacement-policy.js";
import { _runRuleFor } from "../lib/run-rule.js";

/**
 * Test-only fault injection: exits immediately after the named apply step,
 * simulating a revoke killed mid-manifest so the regression suite can
 * assert the apply is idempotent. Never engages unless
 * TOOLFAB_REVOKE_KILL_AFTER is set to that exact step name.
 */
function killAfter(step: string): void {
  if (process.env["TOOLFAB_REVOKE_KILL_AFTER"] === step) {
    process.stderr.write(`[toolfab-revoke test fault injection] killed after step "${step}"\n`);
    process.exit(9);
  }
}

/** Retirement options distinguish a read-only preview and the user/project registry being retired. @internal */
export interface _RevokeOptions {
  rawPath: string;
  commit: boolean;
  userScope: boolean;
}

/** Preview or apply inherited retirement, removing the permission grant before the live artifact disappears. @internal */
export function _runRevoke({ rawPath, commit, userScope }: _RevokeOptions): number {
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

  // A missing or malformed registry is NOT treated the same. Missing is a
  // legitimate state to revoke from (see the module doc above) — there is
  // just no entry to look up or retire. Malformed IS still a hard error: we
  // cannot safely prove there is no entry for this path without parsing it,
  // and a privileged, fail-closed command must refuse to guess.
  let registry: _Registry | null = null;
  if (existsSync(regPath)) {
    registry = _readRegistry(regPath);
    if (!registry) {
      process.stderr.write(
        `Error: ${regPath} is not a valid registry (malformed JSON or missing "tools" array). Nothing written.\n`,
      );
      return 1;
    }
  }

  const found = registry ? _findToolEntry(registry.tools, path) : { index: -1, ambiguous: false };
  if (found.ambiguous) {
    process.stderr.write(_ambiguousEntryMessage(path));
    return 1;
  }
  const idx = found.index;
  const entry: _ToolEntry | null = idx !== -1 ? _required(_required(registry).tools[idx]) : null;
  const approvedName = entry && _approvedToolName(scope.kind, entry);
  const noRegistryEntryNote = registry
    ? `No registry entry found for "${path}"`
    : `No registry found at ${regPath}`;

  const liveAbs = scope.scriptAbs(path);
  const liveExistsNow = existsSync(liveAbs);
  // Older or unrecorded path grants can still be withdrawn, even without a registry.
  const recordedRule = typeof entry?.permissionRule === "string" && entry.permissionRule
    ? entry.permissionRule
    : scope.legacyRuleFor(path, liveAbs);
  const settingsFile = scope.settingsFile;
  const alreadyRetired = entry?.status === "retired";
  const otherApproved = registry?.tools.filter((tool, index): tool is _ToolEntry =>
    index !== idx && tool?.status === "approved") ?? [];
  let codexRulesPath: string | null;
  try {
    const recordedCodexRulesPath = _replacementRulesPath(scope, entry?.codexRulesPath);
    codexRulesPath = _replacementRulesOwnedByPeer(scope, recordedCodexRulesPath, otherApproved) ? null : recordedCodexRulesPath;
  } catch (error) {
    process.stderr.write(`Error: ${_errorMessage(error)}. Nothing written.\n`);
    return 1;
  }
  const presentCodexRulesPath = codexRulesPath !== null && existsSync(codexRulesPath) ? codexRulesPath : null;
  // A staged promotion may have written settings before publishing the grant
  // and exact prose. In either case, the peer's recorded artifacts take precedence.
  const pending = entry ? _pendingReplacementPolicy(scope, entry) : null;
  const rules = new Set([recordedRule]);
  if (pending?.name) rules.add(_runRuleFor(pending.name));
  const denials = new Set(entry ? [..._recordedReplacementSoftDenies(scope, entry), ...(pending?.softDenies ?? [])] : []);
  for (const peer of otherApproved) {
    if (typeof peer.permissionRule === "string") rules.delete(peer.permissionRule);
    for (const denial of _recordedReplacementSoftDenies(scope, peer)) denials.delete(denial);
  }
  // A project rooted at home and personal tools share Claude settings.
  // Their separate registries can both claim the same canonical run grant.
  const sharedRegistry = scope.kind === "user" ? _registryPathFor(scope.root)
    : scope.homeProject ? _userRegistryPath(scope.root) : null;
  if (sharedRegistry && !_sameFile(sharedRegistry, regPath)) {
    const peerScope = { kind: scope.kind === "user" ? "project" : "user", homeProject: scope.kind === "user" } as const;
    for (const peer of _readRegistry(sharedRegistry)?.tools ?? []) {
      if (peer?.status !== "approved") continue;
      if (typeof peer.permissionRule === "string") rules.delete(peer.permissionRule);
      for (const denial of _recordedReplacementSoftDenies(peerScope, peer)) denials.delete(denial);
    }
  }

  if (!commit) {
    // Preview only, but it must not overclaim what it can determine: a
    // malformed settings.json means "rule granted?" is genuinely unknown,
    // not "no" — the commit run below fails closed on the same condition,
    // so the preview must say so plainly rather than implying it's already
    // absent.
    const settingsPreview = _readSettingsStrict(settingsFile);
    let ruleGranted: boolean | null;
    if (!settingsPreview.ok) {
      ruleGranted = null;
    } else {
      const permissions =
        _isRecord(settingsPreview.value["permissions"])
      ? settingsPreview.value["permissions"]
          : {};
      const allowList = _isArray(permissions["allow"]) ? (permissions["allow"]) : null;
      ruleGranted = allowList?.some((rule) => typeof rule === "string" && rules.has(rule)) ?? false;
    }
    const ruleLine = !settingsPreview.ok
      ? `Permission rule: cannot determine (settings.json is malformed; revoke would fail closed and write nothing)`
      : `Permission rule: ${[...rules].join(", ")}\nRule currently granted: ${ruleGranted ? "yes (would be removed)" : "no (already absent)"}`;
    process.stdout.write(
      [
        entry ? `Tool: ${_metadataText(approvedName ?? "(unnamed)")}` : `${noRegistryEntryNote} — checking for an orphaned grant/live file.`,
        `Live path: ${scope.displayPath(path, liveAbs)}`,
        `Current status: ${_metadataText(entry?.status ?? "(no registry entry)")}`,
        ruleLine,
        ...(presentCodexRulesPath ? [`Codex rules to remove: ${presentCodexRulesPath}`] : []),
        ...(denials.size ? [`Toolfab soft denials would be removed from ${settingsFile}, if present.`] : []),
        `Live file present: ${liveExistsNow ? "yes (would be removed)" : "no (already absent)"}`,
        !settingsPreview.ok
          ? "DRY RUN — nothing written; the commit run would fail closed until settings.json is fixed."
          : (entry ? alreadyRetired : true) && ruleGranted === false && !liveExistsNow && !presentCodexRulesPath
            ? "Already fully retired — revoke would be a clean no-op."
            : "DRY RUN — nothing written; re-run without --dry-run to apply.",
      ].join("\n") + "\n",
    );
    return 0;
  }

  // --- commit: the apply manifest, executed in safety order ---------------

  // Step 1: remove the permissionRule from settings.json FIRST — the
  // capability must be gone before the artifact disappears, so there is
  // never a window where an allow rule grants a path that no longer exists.
  // Validate settings.json strictly before any write, same as approve: a
  // malformed settings.json aborts the ENTIRE revoke rather than skipping
  // past it, because we cannot safely prove the rule isn't present without
  // parsing it.
  const settingsCheck = _readSettingsStrict(settingsFile);
  if (!settingsCheck.ok) {
    process.stderr.write(`Error: ${settingsCheck.reason} Nothing written.\n`);
    return 1;
  }
  const settingsBefore = settingsCheck.value;
  const permissionsBefore =
    _isRecord(settingsBefore["permissions"])
      ? settingsBefore["permissions"]
      : {};
  const allowBefore = _isArray(permissionsBefore["allow"]) ? (permissionsBefore["allow"]) : [];
  const allowAfter = allowBefore.filter((rule) => typeof rule !== "string" || !rules.has(rule));
  const ruleRemoved = allowAfter.length !== allowBefore.length;
  let replacementSettings = settingsBefore;
  try {
    replacementSettings = _withReplacementSoftDenies(settingsBefore, (denial) => denials.has(denial), []);
  } catch (error) {
    process.stderr.write(`Error: ${settingsFile}: ${_errorMessage(error)}. Nothing written.\n`);
    return 1;
  }
  const softDeniesRemoved = replacementSettings !== settingsBefore;
  try {
    if (ruleRemoved || softDeniesRemoved) {
      const settingsAfter = ruleRemoved
        ? { ...replacementSettings, permissions: { ...permissionsBefore, allow: allowAfter } }
        : replacementSettings;
      try {
        statSync(settingsFile);
        _atomicWrite(settingsFile, _toJsonFile(settingsAfter));
      } catch (error) {
        // A concurrent removal of the settings path has already withdrawn the grant.
        if (!_isMissingPath(error)) throw error;
      }
    }
    if (codexRulesPath) _writeReplacementRules(codexRulesPath, "");
  } catch (error) {
    process.stderr.write(`Error: could not remove host policy: ${_errorMessage(error)}. Re-run revoke to finish.\n`);
    return 1;
  }
  killAfter("revoke-rule");

  // Step 2: de-register + mark retired — only when there's a registry entry
  // to change. Per the steering <-> toolfab contract, steering only ever
  // treats a status:"approved" entry as registered, so changing the status
  // withdraws the entry from hook matching.
  // Provenance is kept, not scrubbed (approvedSha256/permissionRule/replaces/
  // etc. all survive) — a retired entry's history remains auditable. With no
  // entry at all (orphaned grant/file, no registry record), this step is a
  // no-op by construction: there is nothing to retire, only the grant and
  // file to tear down in steps 1 and 3.
  const statusChanged = entry !== null && !alreadyRetired;
  if (statusChanged && registry) {
    const retiredEntry: _ToolEntry = { ...entry, status: "retired" };
    const toolsRetired = registry.tools.slice();
    toolsRetired[idx] = retiredEntry;
    _atomicWrite(regPath, _toJsonFile({ ...registry, tools: toolsRetired }));
  }
  killAfter("revoke-registry");

  // Step 3: chflags nouchg (only where chflags exists — its absence is a
  // known, graceful platform degradation, not an error) then remove the
  // live file. A genuine chflags failure (the binary exists but the command
  // itself fails) aborts here with a legible error — mirroring approve's own
  // distinction between "not available" and "failed" — but by this point the
  // rule is already gone and the entry (if any) is already retired, so the
  // tool is already unreachable via the standing grant either way; only the
  // file itself is left behind, not a live capability.
  let liveRemoved = false;
  if (liveExistsNow) {
    if (_chflagsAvailable()) {
      const nouchgResult = _tryChflags("nouchg", liveAbs);
      if (!nouchgResult.ok) {
        process.stderr.write(
          [
            `Error: could not clear the immutable flag before removing the live file.`,
            `  path: ${liveAbs}`,
            `  flag: uchg (chflags nouchg failed: ${nouchgResult.reason})`,
            `  State so far: the permission rule and registry registration are already removed —`,
            `  this tool cannot be invoked via the standing grant regardless. Only the on-disk file remains.`,
            `  Remedy: run \`chflags nouchg ${_formatPathArgument(liveAbs)}\` by hand to diagnose (permissions, ownership), then re-run revoke.`,
          ].join("\n") + "\n",
        );
        return 1;
      }
    }
    try {
      unlinkSync(liveAbs);
      liveRemoved = true;
    } catch (err) {
      process.stderr.write(
        [
          `Error: could not remove the live file: ${_errorMessage(err)}`,
          `  path: ${liveAbs}`,
          `  State so far: the permission rule and registry registration are already removed —`,
          `  this tool cannot be invoked via the standing grant regardless. Only the on-disk file remains.`,
          `  Remedy: remove ${liveAbs} by hand, then re-run revoke to confirm convergence.`,
        ].join("\n") + "\n",
      );
      return 1;
    }
  }
  killAfter("revoke-live");

  if (!ruleRemoved && !softDeniesRemoved && !presentCodexRulesPath && !statusChanged && !liveRemoved) {
    process.stdout.write(
      entry
        ? `Already retired: ${_metadataText(approvedName ?? path)} — nothing to do.\n`
        : `${noRegistryEntryNote} — no stale grant or live file either. Nothing to do.\n`,
    );
    return 0;
  }

  process.stdout.write(
    [
      entry
        ? `Revoked ${_metadataText(approvedName ?? "(unnamed)")} (${scope.displayPath(path, liveAbs)}):`
        : `Tore down orphaned capability at ${scope.displayPath(path, liveAbs)} (no registry entry for this path):`,
      ruleRemoved
        ? `Removed rule from ${settingsFile} permissions.allow.`
        : `Rule already absent from ${settingsFile} (no-op).`,
      ...(softDeniesRemoved ? [`Removed soft denials from ${settingsFile}.`] : []),
      ...(presentCodexRulesPath ? [`Removed Codex rules from ${presentCodexRulesPath}.`] : []),
      entry
        ? statusChanged
          ? `Registry entry marked status: retired.`
          : `Registry entry already status: retired (no-op).`
        : `No registry entry to update.`,
      liveRemoved ? `Live file removed.` : `Live file already absent (no-op).`,
    ].join("\n") + "\n",
  );
  return 0;
}
