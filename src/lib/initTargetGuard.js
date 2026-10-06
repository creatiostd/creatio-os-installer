import { access, readFile, realpath } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

async function isInstallerSource(root) {
  if (!await exists(join(root, 'bin', 'creatio-os.js'))
    || !await exists(join(root, 'src', 'commands', 'init.js'))) return false;
  try {
    const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    return pkg.name === 'creatio-os' && pkg.bin?.['creatio-os'] === 'bin/creatio-os.js';
  } catch {
    return false;
  }
}

export async function inspectInitTarget(targetDir) {
  let target = resolve(targetDir);
  try { target = await realpath(target); } catch { /* creation is handled by the caller */ }
  for (let dir = target; ; dir = dirname(dir)) {
    if (await isInstallerSource(dir)) {
      return { safe: false, target, installerRoot: dir, reason: 'installer-source' };
    }
    if (dirname(dir) === dir) break;
  }
  return { safe: true, target };
}
