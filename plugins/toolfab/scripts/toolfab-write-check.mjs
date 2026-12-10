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

// plugins/toolfab/src/user-state-dir.ts
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
var USER_LIVE_DIR = "use-only-toolfab-to-run";
function userStateDir(home, env, platform) {
  const path = platform === "win32" ? win32 : posix;
  const xdg = env["XDG_CONFIG_HOME"];
  const qualified = (value) => platform === "win32" ? /^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)/.test(value) : path.isAbsolute(value);
  if (xdg && qualified(xdg)) return path.join(xdg, "toolfab");
  const appData = env["APPDATA"];
  if (platform === "win32" && appData && qualified(appData)) return path.join(appData, "toolfab");
  return path.join(home, ".config", "toolfab");
}
function resolveHome() {
  try {
    return homedir() || null;
  } catch {
    return null;
  }
}
function sameFile(a, b) {
  try {
    const left = statSync(a);
    const right = statSync(b);
    return left.dev === right.dev && left.ino === right.ino;
  } catch {
    return resolve(a) === resolve(b);
  }
}
function legacyUserStateDir(home) {
  return join(home, ".claude", "toolfab");
}
function activeUserStateDir(home) {
  const stateDir = userStateDir(home, process.env, process.platform);
  return sameFile(stateDir, legacyUserStateDir(home)) ? null : stateDir;
}
function userStateSpellings(stateDir, home, path) {
  const absolute = join(stateDir, path);
  const insideHome = relative(home, stateDir);
  if (isAbsolute(insideHome) || insideHome === ".." || insideHome.startsWith(`..${sep}`)) return [absolute];
  const suffix = posix.join(insideHome.split(sep).join("/"), path);
  return [absolute, `~/${suffix}`, `$HOME/${suffix}`];
}

// plugins/toolfab/src/toolfab-write-check.ts
import { readFileSync, realpathSync, existsSync } from "node:fs";
import { dirname, join as join2, resolve as resolve2, sep as sep2 } from "node:path";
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
  const userDir = home ? activeUserStateDir(home) : null;
  const legacyDir = home ? legacyUserStateDir(home) : null;
  const target = resolvePath(rawPath, root, home);
  if (!target) return;
  if (legacyDir && samePath(target, resolveExistingOrLexical(join2(legacyDir, "history.jsonl")))) {
    deny("The legacy user history is retired and can contain secrets. Leave it untouched.", isCursor);
    return;
  }
  const historyPaths = [join2(root, ".claude", "toolfab", "history.jsonl")];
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
  if (legacyDir && isUnder(target, resolveExistingOrLexical(join2(legacyDir, "tools")))) {
    deny("The legacy user live directory is retired and write-protected. Re-draft and approve tools with --user in the current user state directory.", isCursor);
    return;
  }
  const liveDirs = [
    { dir: join2(root, "scripts", "use-only-toolfab-to-run"), staging: ".claude/toolfab/staging/" },
    { dir: join2(root, "scripts", "agent-tools"), staging: ".claude/toolfab/staging/" },
    ...userDir ? [{ dir: join2(userDir, USER_LIVE_DIR), staging: join2(userDir, "staging") }] : []
  ];
  for (const { dir, staging } of liveDirs) {
    if (isUnder(target, resolveExistingOrLexical(dir))) {
      deny(
        `Live toolfab tools are write-protected (staged/live split \u2014 docs/toolfab/staged-live-split.md). Author your change under the matching staging directory (\`${staging}\`) instead, then have the user run \`/toolfab:approve\` to promote it.`,
        isCursor
      );
      return;
    }
  }
  const settingsPaths = [
    join2(root, ".claude", "settings.json"),
    ...home ? [join2(home, ".claude", "settings.json")] : []
  ];
  for (const settingsPath of settingsPaths) {
    if (samePath(target, resolveExistingOrLexical(settingsPath))) {
      const userLivePaths = userDir && home ? userStateSpellings(userDir, home, USER_LIVE_DIR) : [];
      if (introducesToolfabGrant(input, target, userLivePaths)) {
        deny(
          `Permission rules for toolfab live tool paths are only granted by the promotion handshake (\`/toolfab:approve\`), never by a direct settings.json edit. Stage the tool and have the user run \`/toolfab:approve\` \u2014 the grant is coupled to the reviewed, content-addressed script version.`,
          isCursor
        );
      }
      return;
    }
  }
}
function toolfabGrantPattern(userLivePaths) {
  const inherited = String.raw`[^)"']*(?:scripts/(?:agent-tools|use-only-toolfab-to-run)/|\.claude/toolfab/tools/)`;
  const user = userLivePaths.flatMap((dir) => {
    const prefixes = process.platform === "win32" ? [`${dir}\\`, `${dir.replaceAll("\\", "/")}/`] : [`${dir}/`];
    return prefixes.flatMap((prefix) => [prefix, JSON.stringify(prefix).slice(1, -1)]);
  });
  const escaped = [...new Set(user)].map((prefix) => prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const paths = [inherited, ...escaped.map((prefix) => String.raw`(?:[^)"']*\s)?${prefix}`)];
  return new RegExp(String.raw`Bash\((?:${paths.join("|")})[^)"']*\)`, "g");
}
function introducesToolfabGrant(input, settingsFile, userLivePaths) {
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
    const pattern = toolfabGrantPattern(userLivePaths);
    const existing = new Set(typeof before === "string" ? before.match(pattern) : []);
    return typeof after === "string" && (after.match(pattern) ?? []).some((rule) => !existing.has(rule));
  } catch {
    return false;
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
      expanded = home ? join2(home, expanded.slice(2)) : expanded;
    }
    const absolute = resolve2(root, expanded);
    return resolveExistingOrLexical(absolute);
  } catch {
    return null;
  }
}
function resolveExistingOrLexical(p) {
  const target = resolve2(p);
  const segments = [];
  let cur = target;
  for (; ; ) {
    if (existsSync(cur)) {
      try {
        const real = realpathSync(cur);
        return segments.length ? join2(real, ...segments) : real;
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
  return resolve2(a) === resolve2(b);
}
function isUnder(target, dir) {
  const t = resolve2(target);
  const d = resolve2(dir);
  return t === d || t.startsWith(d + sep2);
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
