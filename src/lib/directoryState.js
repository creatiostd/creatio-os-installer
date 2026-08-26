import { readManifest } from './manifest.js';

export async function resolveDirectoryState(targetDir) {
  const manifest = await readManifest(targetDir);
  if (!manifest) return { mode: 'fresh' };
  if (manifest.status === 'ready') return { mode: 'already-initialized', manifest };
  return { mode: 'resume', manifest };
}
