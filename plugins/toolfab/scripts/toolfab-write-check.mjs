#!/usr/bin/env node

// plugins/toolfab/src/input.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseRecord(text) {
  const value = JSON.parse(text);
  if (!isRecord(value)) throw new Error("Expected a JSON object");
  return value;
}
function parseInput(text) {
  const record = parseRecord(text);
  return { tool_name: record["tool_name"], hook_event_name: record["hook_event_name"], cwd: record["cwd"], ...isRecord(record["tool_input"]) ? { tool_input: record["tool_input"] } : {} };
}

// plugins/toolfab/src/toolfab-write-check.ts
import { readFileSync, realpathSync, existsSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { homedir } from "node:os";
function main() {
  if (process.env["CLAUDE_TOOLFAB_HOOK"] === "off") return;
  let input;
  try {
    input = parseInput(readFileSync(0, "utf8"));
  } catch {
    return;
  }
  if (typeof input.tool_name !== "string" || !["Write", "Edit", "NotebookEdit", "Read"].includes(input.tool_name)) return;
  const evt = input.hook_event_name;
  if (evt && evt !== "PreToolUse" && evt !== "preToolUse") return;
  const isCursor = evt === "preToolUse";
  const rawPath = input.tool_input?.["file_path"] ?? input.tool_input?.["notebook_path"];
  if (typeof rawPath !== "string" || !rawPath.trim()) return;
  const root = projectRoot(input);
  const home = resolveHome();
  const target = resolvePath(rawPath, root, home);
  if (!target) return;
  const historyPaths = [
    join(root, ".claude", "toolfab", "history.jsonl"),
    ...home ? [join(home, ".claude", "toolfab", "history.jsonl")] : []
  ];
  for (const historyPath of historyPaths) {
    if (samePath(target, resolveExistingOrLexical(historyPath))) {
      deny(
        `history.jsonl stores commands verbatim and can contain inline secrets \u2014 never read it raw. Use the redacting reader instead: \`node <plugin>/scripts/toolfab-history.mjs [--grep <regex>] [--limit <N>]\` (it redacts secret-like values before printing or matching).`,
        isCursor
      );
      return;
    }
  }
  if (input.tool_name === "Read") return;
  const liveDirs = [
    { dir: join(root, "scripts", "use-only-toolfab-to-run"), scope: "project" },
    { dir: join(root, "scripts", "agent-tools"), scope: "project" },
    ...home ? [{ dir: join(home, ".claude", "toolfab", "tools"), scope: "user" }] : []
  ];
  for (const { dir } of liveDirs) {
    if (isUnder(target, resolveExistingOrLexical(dir))) {
      deny(
        `Live toolfab tools are write-protected (staged/live split \u2014 docs/toolfab/staged-live-split.md). Author your change under the matching staging directory (\`.claude/toolfab/staging/\` for a project tool, \`~/.claude/toolfab/staging/\` for a user tool) instead, then have the user run \`/toolfab:approve\` to promote it.`,
        isCursor
      );
      return;
    }
  }
  const settingsPaths = [
    join(root, ".claude", "settings.json"),
    ...home ? [join(home, ".claude", "settings.json")] : []
  ];
  for (const settingsPath of settingsPaths) {
    if (samePath(target, resolveExistingOrLexical(settingsPath))) {
      if (introducesToolfabGrant(input, target)) {
        deny(
          `Permission rules for toolfab live tool paths are only granted by the promotion handshake (\`/toolfab:approve\`), never by a direct settings.json edit. Stage the tool and have the user run \`/toolfab:approve\` \u2014 the grant is coupled to the reviewed, content-addressed script version.`,
          isCursor
        );
      }
      return;
    }
  }
}
var TOOLFAB_RULE_RE = /Bash\([^)"']*(?:scripts\/agent-tools\/|scripts\/use-only-toolfab-to-run\/|\.claude\/toolfab\/tools\/)[^)"']*\)/g;
function toolfabGrants(text) {
  if (typeof text !== "string") return [];
  return text.match(TOOLFAB_RULE_RE) ?? [];
}
function introducesToolfabGrant(input, settingsFile) {
  try {
    const ti = input.tool_input ?? {};
    let before;
    let after;
    if (input.tool_name === "Write") {
      after = ti["content"];
      before = existsSync(settingsFile) ? readFileSync(settingsFile, "utf8") : "";
    } else {
      after = ti["new_string"] ?? ti["new_source"];
      before = ti["old_string"] ?? ti["old_source"] ?? "";
    }
    const existing = new Set(toolfabGrants(before));
    return toolfabGrants(after).some((rule) => !existing.has(rule));
  } catch {
    return false;
  }
}
function resolveHome() {
  try {
    const h = homedir();
    return typeof h === "string" && h ? h : null;
  } catch {
    return null;
  }
}
function projectRoot(input) {
  return process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || (typeof input.cwd === "string" ? input.cwd : "") || process.cwd();
}
function resolvePath(rawPath, root, home) {
  try {
    let expanded = rawPath.trim();
    if (expanded === "~") {
      expanded = home || expanded;
    } else if (expanded.startsWith("~/")) {
      expanded = home ? join(home, expanded.slice(2)) : expanded;
    }
    const absolute = resolve(root, expanded);
    return resolveExistingOrLexical(absolute);
  } catch {
    return null;
  }
}
function resolveExistingOrLexical(p) {
  const target = resolve(p);
  const segments = [];
  let cur = target;
  for (; ; ) {
    if (existsSync(cur)) {
      try {
        const real = realpathSync(cur);
        return segments.length ? join(real, ...segments) : real;
      } catch {
        break;
      }
    }
    const parent = dirname(cur);
    if (parent === cur) break;
    segments.unshift(cur.slice(parent.length + 1));
    cur = parent;
  }
  return target;
}
function samePath(a, b) {
  return resolve(a) === resolve(b);
}
function isUnder(target, dir) {
  const t = resolve(target);
  const d = resolve(dir);
  return t === d || t.startsWith(d + sep);
}
function deny(reason, isCursor) {
  const payload = isCursor ? { permission: "deny", user_message: reason, agent_message: reason } : {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason
    }
  };
  process.stdout.write(JSON.stringify(payload));
}
main();
