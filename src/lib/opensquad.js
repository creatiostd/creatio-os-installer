import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function runOpenSquadInit(targetDir, { spawnFn = spawn } = {}) {
  return new Promise((resolve) => {
    const child = spawnFn('npx', ['opensquad', 'init'], { cwd: targetDir, stdio: 'inherit' });

    child.on('error', (err) => {
      resolve({ success: false, error: err.message });
    });

    child.on('close', (code) => {
      resolve({ success: code === 0, exitCode: code });
    });
  });
}

export async function validateOpenSquadInit(targetDir) {
  const versionPath = join(targetDir, '_opensquad', '.opensquad-version');
  try {
    const content = await readFile(versionPath, 'utf-8');
    const version = content.trim();
    if (!version) return { valid: false, reason: 'empty-version-file' };
    return { valid: true, version };
  } catch (err) {
    if (err.code === 'ENOENT') return { valid: false, reason: 'version-file-missing' };
    throw err;
  }
}
