// W2 — managedResources.js compatibility shim.
//
// Historicamente (W1) este modulo instalava:
//   - _creatio-core/   <- vendored Core kernel
//   - squads/monthly-content-planning/   <- vendored squad source
//
// W2 introduz a surface managed/ sob instanceMetadata.js + managedTree.js.
// managed/ e o destino canonico agora. _creatio-core/ NAO eh mais criado
// por uma instalacao fresh. Reads legados permanecem disponiveis via
// fallback em readCreatioCoreVersion (para diagnostico de projetos
// legacy ja instalados antes de W2).
//
// W2 CORRECTIVE: o squad squads/monthly-content-planning/ foi removido
// cedo demais. Ele representa o engine compilado a partir do bundle
// transicional. W2 CORRECTIVE restaura a instalacao desse squad como
// "LEGACY COMPILED ENGINE REPRESENTATION" ate a reproducao canonica
// Vertical + OpenSquad adapter/runtime ser provada em ondas futuras.
// NAO eh Vertical canonico. NAO eh Platform Core. NAO eh Studio source.
//
// Este modulo existe apenas como shim de compatibilidade. Novo codigo
// deve importar diretamente de:
//   - managedTree.js  (instalacao + lists de managed/)
//   - instanceMetadata.js (instance.json + version pins)

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  installManagedTree,
  listManagedRequiredPaths as _listManagedRequiredPaths,
  listManagedForbiddenPaths as _listManagedForbiddenPaths,
} from './managedTree.js';
import { readInstalledTransitionalBundleVersion } from './instanceMetadata.js';

// W2 CORRECTIVE: caminho canonico do squad legado. Ate a reproducao
// canonica ser provada, o engine compilado atual vive aqui.
export const LEGACY_COMPILED_SQUAD_PATH = join('squads', 'monthly-content-planning');
const LEGACY_COMPILED_SQUAD_SOURCE_DIR = join('squads', 'monthly-content-planning');
const LEGACY_COMPILED_SQUAD_REQUIRED_FILES = ['squad.yaml', 'squad-party.csv'];
const LEGACY_COMPILED_SQUAD_FORBIDDEN_PATHS = ['instance.yaml', '_build'];

// Copia uma arvore source->target em bytes, com semantica de drift.
// Mesmo padrao de copyTreePreservingBytes em managedTree.js — duplicado
// aqui para o squad legado sem acoplar managedTree.js com a logica de
// install do squad (que pertence a "legacy compiled engine", nao a
// "managed canonical platform").
async function copyLegacySquadTree(sourceDir, targetDir) {
  await mkdir(targetDir, { recursive: true });
  const entries = await readdir(sourceDir, { withFileTypes: true });
  for (const entry of entries) {
    const sourcePath = join(sourceDir, entry.name);
    const targetPath = join(targetDir, entry.name);
    if (entry.isDirectory()) {
      await copyLegacySquadTree(sourcePath, targetPath);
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
        `O squad legado "${targetPath}" ja existe com conteudo diferente do source ` +
        'vendorizado pelo installer. Isso indica edicao manual (drift) ou uma instalacao ' +
        'anterior de uma versao incompativel do kernel. Resolva manualmente (restaure a ' +
        'partir do source ou remova o arquivo) antes de rodar "creatio-os init" novamente.'
      );
      err.code = 'CREATIO_OS_MANAGED_RESOURCE_DRIFT';
      throw err;
    }
    if (!existingBytes) {
      await writeFile(targetPath, sourceBytes);
    }
  }
}

// W2 CORRECTIVE: instala o squad legado a partir de resources/squads/.
// Idempotente. Drift-protected. NAO cria managed/verticals/monthly-content-planning.
async function installLegacyCompiledSquad(targetDir, resourcesDir) {
  const sourceDir = join(resourcesDir, LEGACY_COMPILED_SQUAD_SOURCE_DIR);
  const targetDir2 = join(targetDir, LEGACY_COMPILED_SQUAD_PATH);
  await copyLegacySquadTree(sourceDir, targetDir2);
}

// Backwards-compatible install: managed/ + bundle transicional + squad
// legado. NAO escreve _creatio-core/. NAO escreve managed/instance.json.
export async function installManagedResources(targetDir, resourcesDir) {
  const managed = await installManagedTree(targetDir, resourcesDir);
  await installLegacyCompiledSquad(targetDir, resourcesDir);
  return {
    ...managed,
    legacyCompiledSquad: {
      targetPath: LEGACY_COMPILED_SQUAD_PATH,
      classification: 'legacy-compiled-engine-representation',
      note: 'Not canonical Vertical source. Not Platform Core. Not Studio source. ' +
            'Compiled engine representation kept for transitional compatibility.',
    },
  };
}

// Raizes managed: a surface managed/ + o squad legado. Squad legado eh
// raiz managed tambem (mesma semantica "toda a arvore eh vendorizada").
export function listManagedResourceRootPaths() {
  return [
    join('managed', 'core'),
    join('managed', 'studio'),
    join('managed', 'verticals'),
    join('managed', 'adapters'),
    join('managed', 'manifests'),
    LEGACY_COMPILED_SQUAD_PATH,
  ];
}

export function listManagedResourceRequiredPaths() {
  const out = _listManagedRequiredPaths();
  for (const f of LEGACY_COMPILED_SQUAD_REQUIRED_FILES) {
    out.push(join(LEGACY_COMPILED_SQUAD_PATH, f));
  }
  return out;
}

export function listManagedResourceForbiddenPaths() {
  const out = _listManagedForbiddenPaths();
  for (const f of LEGACY_COMPILED_SQUAD_FORBIDDEN_PATHS) {
    out.push(join(LEGACY_COMPILED_SQUAD_PATH, f));
  }
  return out;
}

// Extracts `manifest.version` from the installed transitional bundle
// (managed/creatio-bundle/MANIFEST.yaml). Em W2 essa eh a fonte
// autoritativa. Legacy _creatio-core/ nao eh mais escrito, mas se um
// projeto pre-W2 ainda tiver esse diretorio no disco, mantemos o
// fallback para diagnostico/observabilidade.
export async function readCreatioCoreVersion(targetDir) {
  // 1) W2 canonical: managed/creatio-bundle/MANIFEST.yaml.
  const fromManaged = await readInstalledTransitionalBundleVersion(targetDir);
  if (fromManaged) return fromManaged;

  // 2) Legacy fallback: _creatio-core/MANIFEST.yaml, if it still
  //    exists from a pre-W2 install. NAO eh criado por este installer.
  const { readFile } = await import('node:fs/promises');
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
