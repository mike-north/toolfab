import { _errorMessage } from '../lib/validation.js';
/**
 * Proposal-check stopgap: interpreter-specific syntax checks and inherited text
 * heuristics provide limited feedback until toolprep supplies assessment.
 * Toolprep owns future semantic reach policy, findings and readiness; language
 * analysis belongs to eslint-sh and the TypeScript ESLint ecosystem.
 * Toolfab owns the submission rule over deterministic error-level findings:
 * errors refuse submission, warnings remain advisory. This module does not
 * implement the future evaluator or claim coverage of the pending rule pack.
 */
import { existsSync, readFileSync } from "node:fs";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";

/** A stopgap finding carries the local rule identity and author-facing explanation. @internal */
export interface _LintFinding {
  rule: string;
  message: string;
}

/** Stopgap checks distinguish submission-blocking deterministic errors from advisory warnings and unavailable checks. @internal */
export interface _LintResult {
  errors: _LintFinding[];
  warnings: _LintFinding[];
  /** Assessment concepts not implemented here; future assessment belongs to toolprep. */
  pending: string[];
  /** Checks skipped on this machine (e.g. shellcheck not installed). */
  skipped: _LintFinding[];
}

/** Forge rule pack concepts (docs/toolfab/lint-rule-concepts.md) that are
 * pending toolprep integration and therefore cannot run here. Reported honestly. */
const PENDING_FORGE_RULES = [
  "contract-header-present",
  "require-declares-usage",
  "side-effect-honesty",
  "timeout-discipline",
  "exit-code-map-integrity",
  "runtime-pin-and-prelude",
  "docs-drift",
  "confirm-for-severe",
  "rationale-for-authority",
  "composition-declares-inputs",
  "no-inline-config",
] as const;

/** Cache executable discovery for the shell syntax stopgap during one CLI process. */
let _bashAvailable: boolean | undefined;
/** Probe only for bash availability; proposal bytes are never executed by this discovery step. */
function bashAvailable(): boolean {
  if (_bashAvailable === undefined) {
    try {
      _bashAvailable = spawnSync("bash", ["-c", "true"], { stdio: "ignore" }).status === 0;
    } catch {
      _bashAvailable = false;
    }
  }
  return _bashAvailable;
}

/** Cache optional shellcheck availability independently from bash syntax checking. */
let _shellcheckAvailable: boolean | undefined;
/** Absence of optional shellcheck is reported as a skip, not invented assessment coverage. */
function shellcheckAvailable(): boolean {
  if (_shellcheckAvailable === undefined) {
    try {
      _shellcheckAvailable = spawnSync("shellcheck", ["--version"], { stdio: "ignore" }).status === 0;
    } catch {
      _shellcheckAvailable = false;
    }
  }
  return _shellcheckAvailable;
}

/**
 * Run the proposal gate over a draft's bytes. `displayPath` is used only in
 * messages. Deterministic given the same bytes and the same installed
 * toolchain; machine-dependent checks that cannot run are reported in
 * `skipped`, never silently omitted.

 * @internal
 */
export function _lintGate(bytes: Buffer, displayPath: string): _LintResult {
  const errors: _LintFinding[] = [];
  const warnings: _LintFinding[] = [];
  const skipped: _LintFinding[] = [];

  const text = bytes.toString("utf8");

  if (bytes.length === 0) {
    errors.push({ rule: "non-empty", message: `${displayPath} is empty — there is nothing to review or promote.` });
    return { errors, warnings, pending: [...PENDING_FORGE_RULES], skipped };
  }

  if (bytes.includes(0)) {
    errors.push({
      rule: "text-script",
      message: `${displayPath} contains NUL bytes — forged tools are text scripts, not binaries.`,
    });
    return { errors, warnings, pending: [...PENDING_FORGE_RULES], skipped };
  }

  // Only unambiguous interpreter names without options are dispatched. A missing
  // shebang retains the historical Bash fallback and its advisory warning.
  const firstLine = (text.split("\n", 1)[0] ?? "").replace(/\r$/, "");
  let interpreter: "bash" | "node" | "unsupported" = "unsupported";
  if (!firstLine.startsWith("#!")) {
    interpreter = "bash";
    warnings.push({
      rule: "shebang",
      message: `missing shebang — forged tools should declare their interpreter.`,
    });
  } else {
    const direct = /^#![ \t]*\/(?:[^\s/]+\/)*(bash|node)[ \t]*$/.exec(firstLine);
    const env = /^#![ \t]*\/usr\/bin\/env[ \t]+(bash|node)[ \t]*$/.exec(firstLine);
    const name = direct?.[1] ?? env?.[1];
    if (name === "bash" || name === "node") {
      interpreter = name;
    } else {
      errors.push({ rule: "shebang", message: `unsupported interpreter shebang "${firstLine}".` });
    }
  }

  // A single module grammar admits ESM and ordinary CommonJS syntax without
  // guessing a file's runtime package context. CommonJS-only top-level return
  // is deliberately refused; this parse check cannot establish runtime format.
  // stdin is the captured buffer, never a later read of displayPath.
  if (interpreter === "node") {
    const result: SpawnSyncReturns<Buffer | null> = spawnSync(process.execPath, ["--check", "--input-type=module"], {
      input: bytes,
      stdio: ["pipe", "ignore", "pipe"],
    });
    if (result.status !== 0) {
      const stderr = (result.stderr?.toString() ?? "").trim();
      errors.push({ rule: "node-syntax", message: `node --check rejected the script or could not run${stderr ? `: ${stderr}` : "."}` });
    }
  }

  if (interpreter === "bash") {
    // Syntax: `bash -n` parses without executing. A draft that cannot parse can
    // never be promoted (errors block); bash being unavailable is a skip.
    // Availability is a snapshot; failed spawns can return null output after a successful probe.
    if (bashAvailable()) {
      const r: SpawnSyncReturns<Buffer | null> = spawnSync("bash", ["-n"], { input: bytes, stdio: ["pipe", "ignore", "pipe"] });
      if (r.status !== 0) {
        const stderr = (r.stderr?.toString() ?? "").trim().replace(/^bash: line /gm, "line ");
        errors.push({
          rule: "bash-syntax",
          message: `bash -n rejected the script${stderr ? `: ${stderr}` : ""}.`,
        });
      }
    } else {
      skipped.push({ rule: "bash-syntax", message: "bash is not available on this machine; syntax check skipped." });
    }

    // shellcheck: error-severity findings block (same gate in lint and
    // approve); the full report at default severity is the agent's iteration
    // loop, surfaced as warnings. Absence is a skip, not a failure.
    if (shellcheckAvailable()) {
      const err: SpawnSyncReturns<Buffer | null> = spawnSync("shellcheck", ["--severity=error", "--shell=bash", "--format=gcc", "-"], {
        input: bytes,
        stdio: ["pipe", "pipe", "ignore"],
      });
      if (err.status !== 0) {
        const lines = (err.stdout?.toString() ?? "").trim().split("\n").filter(Boolean);
        for (const line of lines) {
          errors.push({ rule: "shellcheck", message: line.replace(/^-:/, "") });
        }
        if (lines.length === 0) {
          errors.push({ rule: "shellcheck", message: `shellcheck --severity=error failed (exit ${String(err.status)}).` });
        }
      }
      const warn: SpawnSyncReturns<Buffer | null> = spawnSync("shellcheck", ["--severity=warning", "--shell=bash", "--format=gcc", "-"], {
        input: bytes,
        stdio: ["pipe", "pipe", "ignore"],
      });
      if (warn.status !== 0) {
        const lines = (warn.stdout?.toString() ?? "").trim().split("\n").filter(Boolean);
        const errorSet = new Set(errors.map((e) => e.message));
        for (const line of lines) {
          const msg = line.replace(/^-:/, "");
          if (!errorSet.has(msg)) warnings.push({ rule: "shellcheck", message: msg });
        }
      }
    } else {
      skipped.push({
        rule: "shellcheck",
        message: "shellcheck is not installed; static analysis skipped (install it with brew install shellcheck or apt install shellcheck).",
      });
    }

  }

  // Interactivity, entirely rejected (design-patterns.md §Rejections): a
  // prompt would deadlock an agent.
  if (/^\s*read\s+(-[a-zA-Z]*p|.*\s-p\s)/m.test(text) || /\bselect\s+\w+\s+in\b/.test(text)) {
    warnings.push({
      rule: "no-interactivity",
      message: "interactive prompt detected (`read -p` / `select`) — forged tools must fail fast instead of prompting.",
    });
  }

  // No secrets via flags or environment variables (design-patterns.md):
  // command lines land in transcripts and the post-hook history log.
  if (/--(token|password|secret|api-key)[= ]/i.test(text)) {
    warnings.push({
      rule: "no-secret-flags",
      message: "a --token/--password/--secret style flag appears — secrets travel via files or stdin, never flags.",
    });
  }

  return { errors, warnings, pending: [...PENDING_FORGE_RULES], skipped };
}

/** Render a lint result as deterministic, relay-friendly text.
 * @internal
 */
export function _renderLintReport(result: _LintResult): string {
  const lines: string[] = [];
  for (const e of result.errors) lines.push(`error   ${e.rule}: ${e.message}`);
  for (const w of result.warnings) lines.push(`warning ${w.rule}: ${w.message}`);
  for (const s of result.skipped) lines.push(`skipped ${s.rule}: ${s.message}`);
  return lines.length ? lines.join("\n") + "\n" : "";
}

/** The proposal stopgap assesses the requested file and leaves staging and approval to its callers. @internal */
export interface _LintOptions {
  file: string;
}

/** Where the planned forge rules that this stopgap does not run are described. */
const LINT_RULE_CONCEPTS_URL = "https://github.com/mike-north/toolfab/blob/main/docs/toolfab/lint-rule-concepts.md";

/** A pass is qualified when a check this gate normally runs was skipped on this machine. */
function skippedNote(skipped: readonly _LintFinding[]): string {
  const names = [...new Set(skipped.map((finding) => finding.rule === "bash-syntax" ? "bash -n" : finding.rule))];
  return names.length ? ` (${names.join(", ")} not run)` : "";
}

/**
 * `toolfab lint <file>` — lint one draft file (typically a staging draft).
 * Exit 0 when the gate passes (warnings allowed), 1 on errors or an unreadable
 * file. Warnings are advisory; the identical error set is what `approve`
 * enforces fail-closed.

 * @internal
 */
export function _runLint({ file }: _LintOptions): number {
  if (!existsSync(file)) {
    process.stderr.write(`Error: ${file} does not exist.\n`);
    return 1;
  }
  let bytes: Buffer;
  try {
    bytes = readFileSync(file);
  } catch (err) {
    process.stderr.write(`Error: could not read ${file}: ${_errorMessage(err)}\n`);
    return 1;
  }
  const result = _lintGate(bytes, file);
  const report = _renderLintReport(result);
  if (report) process.stdout.write(report);
  process.stdout.write(
    `Assessment stopgap: this checks syntax (bash -n, or Node module syntax), shellcheck when installed, and draft sanity.\n` +
      `It does not check what the script reaches (commands, network, files, credentials); review that yourself.\n` +
      `Not checked yet: ${String(result.pending.length)} planned rules, coming with toolprep (${LINT_RULE_CONCEPTS_URL}).\n` +
      (result.errors.length
        ? `FAIL: ${String(result.errors.length)} error(s) — fix in staging and re-run.\n`
        : `PASS${result.warnings.length ? ` with ${String(result.warnings.length)} warning(s)` : ""}${skippedNote(result.skipped)}.\n`),
  );
  return result.errors.length ? 1 : 0;
}
