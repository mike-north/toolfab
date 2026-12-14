import { isAbsolute } from 'node:path';

/** Project exported for a session, or null when the existing environment remains in force. */
export function sessionProject(input: { source?: unknown; cwd?: unknown }, env: NodeJS.ProcessEnv): string | null {
  if (!env['CLAUDE_ENV_FILE']) return null;
  const startingCwd = input.source === 'startup' && typeof input.cwd === 'string' ? input.cwd : '';
  const project = env['CLAUDE_PROJECT_DIR'] || startingCwd;
  return project && isAbsolute(project) && !project.includes('\n') ? project : null;
}
