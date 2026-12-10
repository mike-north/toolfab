/**
 * toolfab-write-check: PreToolUse "brain" for write-denial layer 2
 * (docs/toolfab/staged-live-split.md §"Write denial on live: mechanism and
 * honest limits", layer 2 — harness permission deny on the agent's own
 * editing tools, in front of the filesystem mode/uchg layer and the
 * integrity-pin backstop in toolfab-check.mjs).
 *
 * Denies Write/Edit/NotebookEdit whose target path resolves under a scope's
 * LIVE tool directory:
 *
 *   - project live dirs: <project>/scripts/use-only-toolfab-to-run/ (and the older
 *     <project>/scripts/agent-tools/)
 *   - user live dir:     <user state dir>/use-only-toolfab-to-run/
 *
 * For either scope's settings.json (<project>/.claude/settings.json,
 * ~/.claude/settings.json) the check is CONTENT-TARGETED, not blanket: the
 * edit is denied only when it would INTRODUCE a Bash allowlist rule pointing
 * at a toolfab live tool path — the self-grant that only /toolfab:approve
 * may make. Ordinary settings edits (other permissions, hooks, env, plugin
 * config) pass through untouched; toolfab being installed must not make the
 * harness's main configuration files uneditable.
 *
 * Read is also matched for history.jsonl in either scope's state directory.
 * The log stores commands verbatim and can
 * contain inline secrets. Raw reads are denied with a steer to the redacting
 * reader, scripts/toolfab-history.mjs. All other Read targets pass.
 *
 * Staging directories (staging/ in either scope's state directory) are
 * deliberately never checked here — the agent is expected to write there
 * constantly; that write activity is exactly what the staged/live split is
 * for.
 *
 * This rule is unconditional: it fires even when no registry exists (there
 * is nothing to "opt into" — a live path or a settings.json is protected
 * regardless), unlike toolfab-check.mjs's registry-gated redirect logic.
 *
 * Fail-open: any infrastructure error (bad stdin, unreadable paths) exits 0
 * so a hook bug can never brick the user's editing tools. The permission
 * system, not this hook, is the security boundary; this is a guidance layer
 * (layer 1 — filesystem mode/uchg — and layer 3 — the integrity pin — are the
 * layers that actually hold when this one can't fire, e.g. an unsupported
 * host).
 *
 * Escape hatch: CLAUDE_TOOLFAB_HOOK=off disables the hook entirely (shared
 * with toolfab-check.mjs).
 *
 * @see docs/toolfab/staged-live-split.md
 * @see https://code.claude.com/docs/en/hooks.md
 */
import { parseInput } from './input.ts';
import type { HookInput } from './input.ts';
import { legacyUserStateDir, resolveHome, USER_LIVE_DIR, userStateDir, userStateSpellings } from './user-state-dir.ts';
import { readFileSync, realpathSync, existsSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

/** Apply the inherited write/read guidance for live paths, targeted grants and raw history. */
function main() {
  if (process.env['CLAUDE_TOOLFAB_HOOK'] === 'off') return;

  let input;
  try {
    input = parseInput(readFileSync(0, 'utf8'));
  } catch {
    return; // fail-open
  }

  if (typeof input.tool_name !== 'string' || !['Write', 'Edit', 'NotebookEdit', 'Read'].includes(input.tool_name)) return;
  const evt = input.hook_event_name;
  if (evt && evt !== 'PreToolUse' && evt !== 'preToolUse') return;
  // Write/Edit/NotebookEdit are named identically on every host this plugin
  // ships hooks for (unlike Bash/Shell), so there is no tool-name signal to
  // disambiguate Cursor here. Cursor's own preToolUse event name is
  // lowercase (mirrors the evt check above and toolfab-check.mjs's isCursor
  // detection, which uses whatever signal is actually available per event).
  const isCursor = evt === 'preToolUse';

  const rawPath = input.tool_input?.['file_path'] ?? input.tool_input?.['notebook_path'];
  if (typeof rawPath !== 'string' || !rawPath.trim()) return;

  const root = projectRoot(input);
  const home = resolveHome();
  const userDir = home ? userStateDir(home, process.env, process.platform) : null;
  const legacyDir = home ? legacyUserStateDir(home) : null;

  const target = resolvePath(rawPath, root, home);
  if (!target) return; // fail-open: couldn't resolve, don't guess

  // history.jsonl stores commands verbatim and can contain inline secrets;
  // Read (and any write tool) on it is redirected to the redacting reader.
  const historyPaths = [join(root, '.claude', 'toolfab', 'history.jsonl')];
  for (const historyPath of historyPaths) {
    if (samePath(target, resolveExistingOrLexical(historyPath))) {
      deny(
        `history.jsonl stores commands verbatim and can contain inline ` +
          `secrets — never read it raw. Use the redacting reader instead: ` +
          `\`node <plugin>/scripts/toolfab-history.mjs [--grep <regex>] ` +
          `[--limit <N>]\` (it redacts secret-like values before printing ` +
          `or matching).`,
        isCursor,
      );
      return;
    }
  }
  // At home this is the project history handled above. Other sessions cannot
  // read or edit that file through their own project history workflow.
  if (legacyDir && samePath(target, resolveExistingOrLexical(join(legacyDir, 'history.jsonl')))) {
    deny('The legacy user history is retired and can contain secrets. Leave it untouched.', isCursor);
    return;
  }

  if (input.tool_name === 'Read') return; // Read is only guarded for history.jsonl

  // Leftover grants can still name these files. Their old live directory
  // stays protected while the registry and direct invocation treat it as retired.
  if (legacyDir && isUnder(target, resolveExistingOrLexical(join(legacyDir, 'tools')))) {
    deny('The legacy user live directory is retired and write-protected. Re-draft and approve tools with --user in the current user state directory.', isCursor);
    return;
  }

  const liveDirs = [
    { dir: join(root, 'scripts', 'use-only-toolfab-to-run'), staging: '.claude/toolfab/staging/' },
    { dir: join(root, 'scripts', 'agent-tools'), staging: '.claude/toolfab/staging/' },
    ...(userDir ? [{ dir: join(userDir, USER_LIVE_DIR), staging: join(userDir, 'staging') }] : []),
  ];
  for (const { dir, staging } of liveDirs) {
    if (isUnder(target, resolveExistingOrLexical(dir))) {
      deny(
        `Live toolfab tools are write-protected (staged/live split — ` +
          `docs/toolfab/staged-live-split.md). Author your change under the ` +
          `matching staging directory (\`${staging}\`) ` +
          `instead, then have the user run \`/toolfab:approve\` to promote it.`,
        isCursor,
      );
      return;
    }
  }

  const settingsPaths = [
    join(root, '.claude', 'settings.json'),
    ...(home ? [join(home, '.claude', 'settings.json')] : []),
  ];
  for (const settingsPath of settingsPaths) {
    if (samePath(target, resolveExistingOrLexical(settingsPath))) {
      // Targeted, not blanket: only the toolfab self-grant is reserved for
      // the promotion handshake. Every other settings.json edit is allowed.
      const userLivePaths = userDir && home ? userStateSpellings(userDir, home, USER_LIVE_DIR) : [];
      if (introducesToolfabGrant(input, target, userLivePaths)) {
        deny(
          `Permission rules for toolfab live tool paths are only granted by ` +
            `the promotion handshake (\`/toolfab:approve\`), never by a ` +
            `direct settings.json edit. Stage the tool and have the user run ` +
            `\`/toolfab:approve\` — the grant is coupled to the reviewed, ` +
            `content-addressed script version.`,
          isCursor,
        );
      }
      return;
    }
  }
}

/** Match project grants by their reserved paths and user grants by the selected directory's exact prefix. */
function toolfabGrantPattern(userLivePaths: readonly string[]): RegExp {
  const inherited = String.raw`[^)"']*(?:scripts/(?:agent-tools|use-only-toolfab-to-run)/|\.claude/toolfab/tools/)`;
  const user = userLivePaths.flatMap((dir) => {
    const prefixes = process.platform === 'win32' ? [`${dir}\\`, `${dir.replaceAll('\\', '/')}/`] : [`${dir}/`];
    return prefixes.flatMap((prefix) => [prefix, JSON.stringify(prefix).slice(1, -1)]);
  });
  const escaped = [...new Set(user)].map((prefix) => prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const paths = [inherited, ...escaped.map((prefix) => String.raw`(?:[^)"']*\s)?${prefix}`)];
  return new RegExp(String.raw`Bash\((?:${paths.join('|')})[^)"']*\)`, 'g');
}

/**
 * True when the pending edit would add a toolfab live-path Bash rule that
 * the "before" text does not already contain. For Edit, before/after are
 * old_string/new_string; for Write, before is the file's current on-disk
 * contents (empty when the file doesn't exist yet). Fail-open (false) on any
 * analysis error, consistent with the rest of this hook.
 */
function introducesToolfabGrant(input: HookInput, settingsFile: string, userLivePaths: readonly string[]) {
  try {
    const ti = input.tool_input ?? {};
    let before;
    let after;
    if (input.tool_name === 'Write') {
      after = ti['content'];
      before = existsSync(settingsFile) ? readFileSync(settingsFile, 'utf8') : '';
    } else {
      after = ti['new_string'] ?? ti['new_source'];
      before = ti['old_string'] ?? ti['old_source'] ?? '';
    }
    const pattern = toolfabGrantPattern(userLivePaths);
    const existing = new Set(typeof before === 'string' ? before.match(pattern) : []);
    return typeof after === 'string' && (after.match(pattern) ?? []).some((rule) => !existing.has(rule));
  } catch {
    return false; // fail-open
  }
}

/** Resolve the inherited host/project root precedence; an empty host override falls back to the current directory. */
function projectRoot(input: HookInput) {
  return process.env['CLAUDE_PROJECT_DIR'] || process.env['CURSOR_PROJECT_DIR'] || (typeof input.cwd === 'string' ? input.cwd : '') || process.cwd();
}

/**
 * Expand `~`, resolve relative paths against `root`, then defensively resolve
 * symlinks: realpath the nearest existing ancestor (so a symlinked project
 * root or a symlinked parent directory can't be used to sneak a target out
 * from under a live dir / settings.json check) and rejoin whatever tail of
 * the path doesn't exist yet (the file being newly created). Never throws;
 * returns null on any failure so the caller fails open.
 */
function resolvePath(rawPath: string, root: string, home: string | null) {
  try {
    let expanded = rawPath.trim();
    if (expanded === '~') {
      expanded = home || expanded;
    } else if (expanded.startsWith('~/')) {
      expanded = home ? join(home, expanded.slice(2)) : expanded;
    }
    const absolute = resolve(root, expanded);
    return resolveExistingOrLexical(absolute);
  } catch {
    return null;
  }
}

/**
 * realpath() the nearest existing ancestor of `p` and rejoin the remaining
 * (not-yet-existing) tail, so a symlink anywhere in an existing prefix is
 * defeated even though the file itself doesn't exist yet. Falls back to the
 * plain lexical resolution if no ancestor exists or realpath fails.
 */
function resolveExistingOrLexical(p: string) {
  const target = resolve(p);
  const segments = [];
  let cur = target;
  for (;;) {
    if (existsSync(cur)) {
      try {
        const real = realpathSync(cur);
        return segments.length ? join(real, ...segments) : real;
      } catch {
        break;
      }
    }
    const parent = dirname(cur);
    if (parent === cur) break; // reached filesystem root without finding an existing ancestor
    segments.unshift(cur.slice(parent.length + 1));
    cur = parent;
  }
  return target;
}

/** Compare canonical or lexical targets consistently after existing-ancestor resolution. */
function samePath(a: string, b: string) {
  return resolve(a) === resolve(b);
}

/** A directory owns itself and its descendants, with a separator boundary preventing sibling prefix matches. */
function isUnder(target: string, dir: string) {
  const t = resolve(target);
  const d = resolve(dir);
  return t === d || t.startsWith(d + sep);
}

// Emit the deny in the shape the calling host understands — mirrors
// toolfab-check.mjs's deny() (see its comment for why only one shape is
// emitted, never both).
function deny(reason: string, isCursor: boolean) {
  const payload = isCursor
    ? { permission: 'deny', user_message: reason, agent_message: reason }
    : {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: reason,
        },
      };
  process.stdout.write(JSON.stringify(payload));
}

main();
