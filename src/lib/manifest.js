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
    opensquad: { version: '', ides: [] },
    creatioCore: { version: '' },
    skills: { claude: {}, opensquad: {} },
    createdAt: now,
    updatedAt: now,
  };
}

export function markReady(manifest, { installerVersion, opensquadVersion, ides = [], creatioCoreVersion, skills }) {
  return {
    ...manifest,
    status: 'ready',
    installer: { ...manifest.installer, version: installerVersion },
    opensquad: { version: opensquadVersion, ides },
    creatioCore: { version: creatioCoreVersion ?? manifest.creatioCore?.version ?? '' },
    skills,
  };
}

export async function readManifest(targetDir) {
  let raw;
  try {
    raw = await readFile(join(targetDir, MANIFEST_FILENAME), 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }

  try {
    return JSON.parse(raw);
  } catch (err) {
    const parseError = new Error(
      `O manifesto ${MANIFEST_FILENAME} existe mas não é um JSON válido. ` +
      'Revise o conteúdo do arquivo, restaure a partir de um backup, ou renomeie-o ' +
      `(ex.: para ${MANIFEST_FILENAME}.bak) antes de rodar "creatio-os init" novamente.`
    );
    parseError.code = 'CREATIO_OS_INVALID_MANIFEST';
    parseError.cause = err;
    throw parseError;
  }
}

export async function writeManifest(targetDir, manifest) {
  const toWrite = { ...manifest, updatedAt: new Date().toISOString() };
  await writeFile(join(targetDir, MANIFEST_FILENAME), JSON.stringify(toWrite, null, 2) + '\n', 'utf-8');
  return toWrite;
}
