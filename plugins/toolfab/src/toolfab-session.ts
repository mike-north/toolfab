/**
 * SessionStart: tell `toolfab run` which project this session belongs to.
 *
 * Claude Code gives hooks the project dir, but not the Bash commands an agent
 * runs. A SessionStart hook may append `export` lines to CLAUDE_ENV_FILE,
 * which Claude Code sources before every later Bash command of the session,
 * so this hook exports TOOLFAB_PROJECT_DIR there. `toolfab run` takes the
 * project from it and never from the working directory, so a `cd` into
 * another project's folder does not select that project's tools, just as it
 * does not load that project's skills or rules.
 *
 * The project is the host's CLAUDE_PROJECT_DIR. Without it, the starting
 * directory is used, but only while the session is starting: after a resume,
 * compact or clear the shell may have moved, and an older export stays in
 * force. Any failure leaves the file alone; it never blocks a session.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { parseRecord } from './input.ts';

/** Quote a value for a POSIX shell, so any path reaches the variable unchanged. */
function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Append the session project's export to the host's env file. */
function main(): void {
  if (process.env['CLAUDE_TOOLFAB_HOOK'] === 'off') return;
  const envFile = process.env['CLAUDE_ENV_FILE'];
  if (!envFile) return;
  const input = parseRecord(readFileSync(0, 'utf8'));
  const startingCwd = input['source'] === 'startup' && typeof input['cwd'] === 'string' ? input['cwd'] : '';
  const project = process.env['CLAUDE_PROJECT_DIR'] || startingCwd;
  if (!project || !isAbsolute(project) || project.includes('\n')) return;
  appendFileSync(envFile, `export TOOLFAB_PROJECT_DIR=${shellQuote(project)}\n`);
}

try { main(); } catch { /* A session must start even when this record cannot be written. */ }
