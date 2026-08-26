import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MANIFEST_FILENAME = '.creatio-os.json';

export function createManifest({ installerVersion, client }) {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    status: 'incomplete',
    installer: { name: 'creatio-os', version: installerVersion },
    client,
    opensquad: { version: '' },
    skills: { claude: {}, opensquad: {} },
    createdAt: now,
    updatedAt: now,
  };
}

export function markReady(manifest, { opensquadVersion, skills }) {
  return {
    ...manifest,
    status: 'ready',
    opensquad: { version: opensquadVersion },
    skills,
  };
}

export async function readManifest(targetDir) {
  try {
    const raw = await readFile(join(targetDir, MANIFEST_FILENAME), 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

export async function writeManifest(targetDir, manifest) {
  const toWrite = { ...manifest, updatedAt: new Date().toISOString() };
  await writeFile(join(targetDir, MANIFEST_FILENAME), JSON.stringify(toWrite, null, 2) + '\n', 'utf-8');
  return toWrite;
}
