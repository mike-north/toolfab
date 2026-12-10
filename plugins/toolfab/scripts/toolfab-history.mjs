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

// plugins/toolfab/src/user-state-dir.ts
import { homedir } from "node:os";
import { isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
function userStateDir(home, env, platform) {
  const path = platform === "win32" ? win32 : posix;
  const xdg = env["XDG_CONFIG_HOME"];
  if (xdg && path.isAbsolute(xdg)) return path.join(xdg, "toolfab");
  const appData = env["APPDATA"];
  if (platform === "win32" && appData && path.isAbsolute(appData)) return path.join(appData, "toolfab");
  return path.join(home, ".config", "toolfab");
}
function resolveHome() {
  try {
    return homedir() || null;
  } catch {
    return null;
  }
}

// plugins/toolfab/src/toolfab-history.ts
import { readFileSync } from "node:fs";
import { join as join2 } from "node:path";
var HELP = `toolfab-history \u2014 read history.jsonl with secret-like values redacted

Usage:
  toolfab-history [--grep <regex>] [--limit <N>] [--project <dir> | --user]

Options:
  --grep <regex>    Only print lines whose REDACTED command matches <regex> (JS regex, case-insensitive)
  --limit <N>       Only the most recent N lines
  --project <dir>   Project root (default: CLAUDE_PROJECT_DIR / CURSOR_PROJECT_DIR / cwd)
  --user            Read history from the user state directory
  --help            Show this help
`;
var SECRET_PATTERNS = [
  // PEM private key blocks (multi-line content collapses into one command string)
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  // GitHub tokens (classic + fine-grained)
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g,
  // AWS access key ids
  /\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g,
  // Slack tokens
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
  // Google API keys
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  // OpenAI / Anthropic / Stripe style keys
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\b(?:sk|rk|pk)_(?:live|test)_[0-9a-zA-Z]{10,}\b/g,
  // JWTs
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g,
  // URL basic-auth credentials — keep scheme and user, drop the password
  /(:\/\/[^/\s:@'"]+:)[^@\s'"]+(?=@)/g,
  // Authorization/api-key headers — keep the header name and scheme
  /((?:authorization|x-api-key|api-key)["']?\s*[:=]\s*["']?(?:bearer|basic|token)?\s*)[A-Za-z0-9+/._=-]{8,}/gi,
  // KEY=value env-style assignments with a secret-suggesting name
  /(\b[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY|PRIVATE_KEY|CLIENT_SECRET|CREDENTIALS?)[A-Z0-9_]*\s*=\s*)["']?[^\s"']{4,}["']?/gi
];
function redact(text) {
  if (typeof text !== "string" || !text) return text;
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (_match, keep) => typeof keep === "string" ? keep + "[REDACTED]" : "[REDACTED]");
  }
  return out;
}
function projectRoot(flagValue) {
  return flagValue || process.env["CLAUDE_PROJECT_DIR"] || process.env["CURSOR_PROJECT_DIR"] || process.cwd();
}
function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(HELP);
    return 0;
  }
  const flag = (name) => {
    const i = args.indexOf(name);
    return i !== -1 && i + 1 < args.length ? args[i + 1] ?? null : null;
  };
  let grep = null;
  const grepRaw = flag("--grep");
  if (grepRaw !== null) {
    try {
      grep = new RegExp(grepRaw, "i");
    } catch (e) {
      process.stderr.write(`Error: invalid --grep regex: ${e instanceof Error ? e.message : String(e)}
`);
      return 1;
    }
  }
  const limitRaw = flag("--limit");
  const limit = limitRaw !== null ? Number.parseInt(limitRaw, 10) : NaN;
  if (limitRaw !== null && (!Number.isInteger(limit) || limit < 1)) {
    process.stderr.write("Error: --limit must be a positive integer.\n");
    return 1;
  }
  const user = args.includes("--user");
  if (user && args.includes("--project")) {
    process.stderr.write("Error: select either --user or --project.\n");
    return 1;
  }
  const home = user ? resolveHome() : null;
  if (user && !home) {
    process.stderr.write("Error: could not resolve the home directory for --user.\n");
    return 1;
  }
  const stateDir = home ? userStateDir(home, process.env, process.platform) : join2(projectRoot(flag("--project")), ".claude", "toolfab");
  const historyPath = join2(stateDir, "history.jsonl");
  let raw;
  try {
    raw = readFileSync(historyPath, "utf8");
  } catch {
    process.stderr.write(`No history at ${historyPath}
`);
    return 1;
  }
  let lines = raw.split("\n").filter((l) => l.trim());
  if (Number.isInteger(limit)) lines = lines.slice(-limit);
  for (const line of lines) {
    let rendered;
    try {
      const entry = parseRecord(line);
      entry["command"] = redact(entry["command"]);
      rendered = JSON.stringify(entry);
    } catch {
      rendered = String(redact(line));
    }
    if (grep && !grep.test(rendered)) continue;
    process.stdout.write(rendered + "\n");
  }
  return 0;
}
process.exit(main());
