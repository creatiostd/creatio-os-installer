// W2 — Instance Metadata
// ============================================================================
// Contrato TECNICO de instalacao/versao para o ambiente do cliente.
//
// IMPORTANTE: este arquivo NAO carrega identidade de cliente (nome, marca,
// industria, etc.). Identidade de cliente continua em .creatio-os.json ate W3.
// Aqui ficam apenas pins de versao/instalacao por dominio.
//
// Localizacao: <client-instance>/instance.json  (NAO managed/instance.json)
//
// Schema (v1):
//   {
//     "schemaVersion": 1,
//     "installedAt": "<ISO8601>",
//     "updatedAt":  "<ISO8601>",
//     "product":     { "name": "creatio-os", "version": "<installer version>" },
//     "domains": {
//       "core":     { "state": "...", "package": "...", "version": "..." },
//       "studio":   { "state": "..." },
//       "verticals":{ "state": "..." },
//       "adapters": { "state": "..." },
//       "externalEngines": { "opensquad": { "state": "...", "version": "..." } }
//     }
//   }
//
// State values permitidas (truthful — sem fabricacao):
//   - "installed"              — pacote fonte-presente e integro
//   - "installed-legacy"       — pacote presente mas eh bundle misto
//                               transitorio, nao representa final Platform Core
//   - "pending-source-split"   — dominio ainda nao extraido do bundle;
//                               nenhum conteudo semantico foi prometido
//   - "not-installed"          — sem conteudo presente
//
// Fabricacao proibida: quando nao ha fonte de versao autoritativa
// independente, o slot `version` NAO eh escrito (campo omitido) e
// `state` descreve a condicao real ("pending-source-split",
// "not-installed", etc.). W2 NAO inventa "0.1.0" / "1.0.0" para
// dominios ainda nao extraidos.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const INSTANCE_FILENAME = 'instance.json';
export const INSTANCE_SCHEMA_VERSION = 1;

// W3 — Layout marker
// ============================================================================
// instance.json carries a `layout` block that names the client-instance
// surface it was written against. The current layout id is
// `creatio-client-instance-v1` and pins the W3 fresh-install contract:
//   - 6 generic structural roots (managed, domain, records, intake, derived, runtime)
//   - 8 domain subroots (canonical-context, source-material, projects,
//     campaigns, assets, references, channels, memory)
//   - runtime/materialized/ known subdir
//   - client-identity.json as the client-owned business identity
//   - 15 canonical context templates under domain/canonical-context/
//
// Backward compatibility: a W2-era instance.json without `layout` is
// still readable (the reader is generic); only the writer defaults
// changed. Final check optionally enforces this marker on fresh/resume
// flows.
export const LAYOUT = Object.freeze({
  ID: 'creatio-client-instance-v1',
  VERSION: 1,
});

// W2 CORRECTIVE: instance.json vive na raiz do client instance,
// NAO em managed/. managed/ eh a surface de pacotes; instance.json
// eh metadata de instancia.
export const DEFAULT_INSTANCE_PATH = INSTANCE_FILENAME;

// Diretorio managed/ raiz (target surface, nao a fonte vendored).
export const MANAGED_DIR = 'managed';

// Subdiretorios sob managed/ — declarados aqui, NAO todos populados em W2.
export const MANAGED_SUBDIRS = ['core', 'studio', 'verticals', 'adapters', 'manifests'];

// Pacote transicional: instala o bundle misto current
// resources/creatio-core/ sob managed/creatio-bundle/ COM manifest identificando-o
// como "creatio-core-legacy-mixed-bundle". NAO eh Platform Core final.
export const TRANSITIONAL_BUNDLE_ID = 'creatio-core-legacy-mixed-bundle';
export const TRANSITIONAL_BUNDLE_DIR = 'creatio-bundle';
export const TRANSITIONAL_BUNDLE_MANIFEST_RELPATH = 'MANIFEST.yaml';

// Filename do install record (sob managed/manifests/) para o pacote
// transicional. W2 corrective: manifests/ NAO eh mais diretorio vazio;
// carrega um install record minimo para o pacote atualmente instalado.
export const TRANSITIONAL_BUNDLE_RECORD_FILENAME = 'creatio-core-legacy-mixed-bundle.json';

// Resolve a versao do bundle transicional a partir do source
// resources/creatio-core/MANIFEST.yaml (mesmo caminho que o instalador
// ja consumia para _creatio-core/).
export async function readTransitionalBundleVersion(resourcesDir) {
  const manifestPath = join(resourcesDir, 'creatio-core', TRANSITIONAL_BUNDLE_MANIFEST_RELPATH);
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

// Constrói o objeto de metadados para instance.json. Pure data; no I/O.
//
// `productVersion` eh a versao do installer (vem de package.json).
// `opensquadVersion` vem de _opensquad/.opensquad-version apos OpenSquad init.
// `transitionalBundleVersion` vem de resources/creatio-core/MANIFEST.yaml.
export function buildInstanceMetadata({
  productVersion,
  opensquadVersion = '',
  transitionalBundleVersion = '',
  // W3: layout marker is part of every fresh W3 install. Pre-W3 callers
  // (legacy repair path) can pass `layout: null` to skip the marker —
  // the writer still accepts any layout value, but the W3 default
  // enforces the new contract.
  layout = { id: LAYOUT.ID, version: LAYOUT.VERSION },
} = {}) {
  const now = new Date().toISOString();
  const out = {
    schemaVersion: INSTANCE_SCHEMA_VERSION,
    installedAt: now,
    updatedAt: now,
    product: { name: 'creatio-os', version: productVersion ?? '' },
    domains: {
      // O bundle misto atual eh estagiado como transitional legacy, NAO
      // como final Platform Core. Versao conhecida, mas state explicito.
      core: transitionalBundleVersion
        ? {
            state: 'installed-legacy',
            package: TRANSITIONAL_BUNDLE_ID,
            version: transitionalBundleVersion,
          }
        : { state: 'not-installed' },
      // Studio/Verticals/Adapters: NAO extraidos ainda. Sem fabricacao.
      studio:    { state: 'pending-source-split' },
      verticals: { state: 'pending-source-split' },
      adapters:  { state: 'pending-source-split' },
      externalEngines: {
        opensquad: opensquadVersion
          ? { state: 'installed', version: opensquadVersion }
          : { state: 'not-installed' },
      },
    },
  };
  if (layout) {
    // W3: pin the layout marker so a final validation pass can confirm
    // the instance was laid out by the W3 surface. `null` is accepted to
    // opt out (legacy repair path) without removing the field.
    out.layout = { id: layout.id ?? LAYOUT.ID, version: layout.version ?? LAYOUT.VERSION };
  }
  return out;
}

// Escreve instance.json de forma idempotente.
// - Se o arquivo nao existe: cria com o objeto fornecido.
// - Se existe com bytes identicos: no-op (idempotente).
// - Se existe com bytes diferentes: ERRO `CREATIO_OS_INSTANCE_DRIFT`.
//   Operator deve resolver manualmente (mesmo padrao de managedResources.js).
//
// Aceita `targetDir` (cliente workspace) e `instancePath` opcional
// (default: managed/instance.json). Retorna o objeto gravado.
export async function writeInstanceMetadata(targetDir, metadata, {
  instancePath = DEFAULT_INSTANCE_PATH,
  now = () => new Date().toISOString(),
} = {}) {
  const fullPath = join(targetDir, instancePath);
  await mkdir(dirname(fullPath), { recursive: true });

  const toWrite = { ...metadata, updatedAt: now() };

  let existingRaw = null;
  try {
    existingRaw = await readFile(fullPath, 'utf-8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  if (existingRaw) {
    let existingParsed;
    try {
      existingParsed = JSON.parse(existingRaw);
    } catch {
      // Arquivo existente nao eh JSON valido — drift material. Falha alto.
      const err = new Error(
        `O arquivo tecnico de instalacao "${fullPath}" existe mas nao eh JSON valido. ` +
        'Resolva manualmente (restaure a partir de backup, ou remova o arquivo) ' +
        'antes de rodar "creatio-os init" novamente.'
      );
      err.code = 'CREATIO_OS_INSTANCE_DRIFT';
      throw err;
    }
    // Comparacao: removendo `updatedAt` (re-escrito sempre).
    const comparableExisting = { ...existingParsed };
    delete comparableExisting.updatedAt;
    const comparableNew = { ...toWrite };
    delete comparableNew.updatedAt;
    if (JSON.stringify(comparableExisting) !== JSON.stringify(comparableNew)) {
      const err = new Error(
        `O arquivo tecnico de instalacao "${fullPath}" ja existe com conteudo diferente ` +
        'do esperado pelo installer. Isso indica edicao manual (drift) ou uma versao ' +
        'incompativel do installer. Resolva manualmente antes de rodar "creatio-os init" novamente.'
      );
      err.code = 'CREATIO_OS_INSTANCE_DRIFT';
      throw err;
    }
    // Idempotente: re-stamp apenas updatedAt.
    await writeFile(fullPath, JSON.stringify(toWrite, null, 2) + '\n', 'utf-8');
    return toWrite;
  }

  await writeFile(fullPath, JSON.stringify(toWrite, null, 2) + '\n', 'utf-8');
  return toWrite;
}

// Le instance.json. Retorna null se nao existir.
export async function readInstanceMetadata(targetDir, { instancePath = DEFAULT_INSTANCE_PATH } = {}) {
  const fullPath = join(targetDir, instancePath);
  let raw;
  try {
    raw = await readFile(fullPath, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  return JSON.parse(raw);
}

// Resolve a versao do bundle transicional a partir do managed tree
// instalado (managed/creatio-bundle/MANIFEST.yaml). Usado em final
// validation e em consumer code. Retorna string vazia se nao instalado.
export async function readInstalledTransitionalBundleVersion(targetDir) {
  const fullPath = join(
    targetDir,
    MANAGED_DIR,
    TRANSITIONAL_BUNDLE_DIR,
    TRANSITIONAL_BUNDLE_MANIFEST_RELPATH
  );
  let content;
  try {
    content = await readFile(fullPath, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
  const match = content.match(/^\s*version:\s*"?([^"\n]+?)"?\s*$/m);
  return match ? match[1].trim() : '';
}
