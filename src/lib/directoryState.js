import { readManifest } from './manifest.js';
import { validateClaudeCodeIntegration } from './opensquad.js';

export async function resolveDirectoryState(targetDir) {
  const manifest = await readManifest(targetDir);
  if (!manifest) return { mode: 'fresh' };
  if (manifest.status === 'ready') {
    const claudeCodeCheck = await validateClaudeCodeIntegration(targetDir);
    if (!claudeCodeCheck.valid) return { mode: 'ready-needs-repair', manifest };
    return { mode: 'already-initialized', manifest };
  }
  return { mode: 'resume', manifest };
}
