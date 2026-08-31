import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MANAGED_RESOURCES_SPEC } from './managedResourcesSpec.js';

async function copyTreePreservingBytes(sourceDir, targetDir) {
  await mkdir(targetDir, { recursive: true });
  const entries = await readdir(sourceDir, { withFileTypes: true });

  for (const entry of entries) {
    const sourcePath = join(sourceDir, entry.name);
    const targetPath = join(targetDir, entry.name);

    if (entry.isDirectory()) {
      await copyTreePreservingBytes(sourcePath, targetPath);
      continue;
    }

    const sourceBytes = await readFile(sourcePath);
    let existingBytes = null;
    try {
      existingBytes = await readFile(targetPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }

    if (existingBytes && !existingBytes.equals(sourceBytes)) {
      const err = new Error(
        `O recurso gerenciado "${targetPath}" já existe com conteúdo diferente do source ` +
        'vendorizado pelo installer. Isso indica edição manual (drift) ou uma instalação ' +
        'anterior de uma versão incompatível do kernel. Resolva manualmente (restaure a partir ' +
        'do source ou remova o arquivo) antes de rodar "creatio-os init" novamente.'
      );
      err.code = 'CREATIO_OS_MANAGED_RESOURCE_DRIFT';
      throw err;
    }

    if (!existingBytes) {
      await writeFile(targetPath, sourceBytes);
    }
  }
}

// Installs every managed resource tree (Creatio Core kernel, squad source)
// byte-for-byte from resourcesDir into targetDir. Safe to call again on
// resume: identical bytes are left alone, missing files are completed, and
// a file that exists with different bytes than the vendored source aborts
// loudly instead of silently overwriting it.
export async function installManagedResources(targetDir, resourcesDir) {
  for (const entry of MANAGED_RESOURCES_SPEC) {
    await copyTreePreservingBytes(join(resourcesDir, entry.sourceDir), join(targetDir, entry.targetDir));
  }
}

export function listManagedResourceRootPaths() {
  return MANAGED_RESOURCES_SPEC.map((entry) => entry.targetDir);
}

export function listManagedResourceRequiredPaths() {
  return MANAGED_RESOURCES_SPEC.flatMap((entry) => entry.requiredFiles.map((f) => join(entry.targetDir, f)));
}

export function listManagedResourceForbiddenPaths() {
  return MANAGED_RESOURCES_SPEC.flatMap((entry) =>
    (entry.forbiddenPaths ?? []).map((f) => join(entry.targetDir, f))
  );
}

// Extracts `manifest.version` from the installed _creatio-core/MANIFEST.yaml
// without a YAML dependency — same lightweight-regex approach already used
// for skill frontmatter (see skills.js/opensquad.js). The bundle version is
// always the first `version:` key in the file (before any nested contents).
export async function readCreatioCoreVersion(targetDir) {
  const manifestPath = join(targetDir, '_creatio-core', 'MANIFEST.yaml');
  let content;
  try {
    content = await readFile(manifestPath, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
  const match = content.match(/^\s*version:\s*"?([^"\n]+?)"?\s*$/m);
  return match ? match[1].trim() : '';
}
