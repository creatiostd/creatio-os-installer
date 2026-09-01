// W2 — Managed Tree Writer
// ============================================================================
// Substitui `installManagedResources` para o modelo gerenciado W2.
//
// W2 introduz a surface `managed/` no workspace do cliente com subdiretorios
// semanticos declarados:
//
//   managed/
//     core/         (W2: vazio, sem pacote final)
//     studio/       (W2: vazio, sem pacote final)
//     verticals/    (W2: vazio, sem pacote final)
//     adapters/     (W2: vazio, sem pacote final)
//     manifests/    (W2: vazio, sem upgrade history)
//     creatio-bundle/  (W2: bundle misto transicional, NAO final platform-core)
//
// Contratos:
//   - managed/product/  NUNCA eh criado (product vive em instance.json).
//   - _creatio-core/    NAO eh criado. Reads legados via fallback.
//   - Nenhum symlink eh usado.
//   - Bytes identicos: idempotente.
//   - Bytes diferentes: erro `CREATIO_OS_MANAGED_RESOURCE_DRIFT`.
//   - Pacotes de Plataforma (core/studio/verticals/adapters) NAO sao
//     semanticamente populados; W2 apenas declara as surfaces e instala
//     o bundle transicional sob managed/creatio-bundle/.
//
// O bundle transicional eh claramente rotulado em
// instance.json: state "installed-legacy", package
// "creatio-core-legacy-mixed-bundle". Nao viola a semantica fechada
// de Platform Core x Studio x Vertical.

import { mkdir, readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import {
  MANAGED_DIR,
  MANAGED_SUBDIRS,
  TRANSITIONAL_BUNDLE_ID,
  TRANSITIONAL_BUNDLE_DIR,
  TRANSITIONAL_BUNDLE_RECORD_FILENAME,
} from './instanceMetadata.js';

// Caminho do source vendored (resources/creatio-core/) do bundle
// transicional. A funcao installManagedTree faz a copia em bytes.
function transitionalBundleSourceDir(resourcesDir) {
  return join(resourcesDir, 'creatio-core');
}

// Caminho de destino sob managed/ para o bundle transicional.
function transitionalBundleTargetPath() {
  return join(MANAGED_DIR, TRANSITIONAL_BUNDLE_DIR);
}

// Copia uma arvore source->target em bytes, com semantica de drift.
// Baseado em copyTreePreservingBytes do managedResources.js original,
// mas parametrizado para qualquer origem/destino.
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
        `O recurso gerenciado "${targetPath}" ja existe com conteudo diferente do source ` +
        'vendorizado pelo installer. Isso indica edicao manual (drift) ou uma instalacao ' +
        'anterior de uma versao incompativel do kernel. Resolva manualmente (restaure a partir ' +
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

// Escreve um marcador .creatio-managed em cada subdiretorio semantico
// (core, studio, verticals, adapters, manifests) quando este eh
// declarado pela primeira vez. O marcador eh um arquivo JSON minimo
// que registra (a) a que dominio pertence, (b) o estado atual.
//
// Os marcadores NAO sao pacotes; sao apenas "este diretorio eh
// managed" para que auditorias futuras possam distingue-los de
// diretorios de cliente.
async function ensureManagedMarker(targetDir, subdir) {
  const subdirPath = join(targetDir, MANAGED_DIR, subdir);
  await mkdir(subdirPath, { recursive: true });
  const markerPath = join(subdirPath, '.creatio-managed');
  let existing = null;
  try {
    existing = await readFile(markerPath, 'utf-8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (existing) {
    // Ja existe — checa drift semantico basico.
    let parsed;
    try { parsed = JSON.parse(existing); } catch { parsed = null; }
    if (parsed && parsed.domain === subdir && parsed.schemaVersion === 1) {
      return; // idempotente.
    }
    const err = new Error(
      `O marcador managed "${markerPath}" existe mas diverge do esperado pelo installer. ` +
      'Resolva manualmente antes de rodar "creatio-os init" novamente.'
    );
    err.code = 'CREATIO_OS_MANAGED_RESOURCE_DRIFT';
    throw err;
  }
  const content = {
    schemaVersion: 1,
    domain: subdir,
    note: `W2 managed surface for "${subdir}". No semantic package is populated yet. ` +
          'See instance.json for the truthful state.',
    createdAt: new Date().toISOString(),
  };
  await writeFile(markerPath, JSON.stringify(content, null, 2) + '\n', 'utf-8');
}

// Hard guarantee: managed/product/ NAO eh criado. Esta funcao existe
// para que um teste explicito possa invoca-la, e para que um futuro
// engenheiro que adicione um subdiretorio semantico seja forcado a
// declarar a intencao.
export function assertNoManagedProductSubdir() {
  if (MANAGED_SUBDIRS.includes('product')) {
    throw new Error(
      'INVARIANT VIOLATION: managed/product/ is forbidden by the W2 contract. ' +
      'Product version lives in instance.json, not as an installed managed package.'
    );
  }
}

// Instalacao principal: cria a surface managed/ e estagia o bundle
// transicional. Idempotente. NUNCA escreve _creatio-core/. NUNCA
// escreve managed/product/. NUNCA escreve managed/instance.json.
export async function installManagedTree(targetDir, resourcesDir) {
  assertNoManagedProductSubdir();

  // 1) Cria managed/<subdir>/ para cada subdiretorio semantico declarado
  //    e escreve o marcador .creatio-managed.
  for (const subdir of MANAGED_SUBDIRS) {
    await ensureManagedMarker(targetDir, subdir);
  }

  // 2) Estagiar bundle transicional em managed/creatio-bundle/.
  const sourceDir = transitionalBundleSourceDir(resourcesDir);
  const targetDir2 = join(targetDir, transitionalBundleTargetPath());
  await copyTreePreservingBytes(sourceDir, targetDir2);

  // 3) W2 CORRECTIVE: escrever install record real sob managed/manifests/.
  //    Identifica o bundle explicitamente como transitional/legacy/mixed
  //    e nunca como "platform-core". Idempotente + drift-protected.
  const { readTransitionalBundleVersion } = await import('./instanceMetadata.js');
  const transitionalBundleVersion = await readTransitionalBundleVersion(resourcesDir);
  const installRecord = await writeTransitionalInstallRecord(targetDir, sourceDir, {
    sourceRelPath: 'creatio-core',
    transitionalBundleVersion,
  });

  return {
    managedDir: MANAGED_DIR,
    subdirsDeclared: [...MANAGED_SUBDIRS],
    transitionalBundle: {
      targetPath: transitionalBundleTargetPath(),
      packageId: TRANSITIONAL_BUNDLE_ID,
      note: 'Transitional legacy Creatio bundle, not final Platform Core.',
    },
    installRecord: {
      path: join(MANAGED_DIR, 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME),
      package: installRecord.package,
      classification: installRecord.classification,
      version: installRecord.version,
    },
  };
}

// Lists of paths used by preflight and finalCheck.

// Subdiretorios semanticos declarados (paths absolutos sob targetDir,
// relativos para uso em findCollisions/access).
export function listManagedSemanticSubdirs() {
  return MANAGED_SUBDIRS.map((s) => join(MANAGED_DIR, s));
}

// Path do bundle transicional (managed/creatio-bundle/).
export function listManagedTransitionalBundlePath() {
  return transitionalBundleTargetPath();
}

// Required files no bundle transicional apos install.
// Mesmo conteudo que antes para o legacy _creatio-core, mas agora
// sob managed/creatio-bundle/.
export const TRANSITIONAL_BUNDLE_REQUIRED_FILES = [
  'MANIFEST.yaml',
  join('resolver', 'resolve.py'),
];

// Forbidden runtime artifacts no bundle transicional (mesmo que antes).
export const TRANSITIONAL_BUNDLE_FORBIDDEN_PATHS = [
  'instance.yaml',
  '_build',
];

// Combinado: paths required/forbidden do managed tree inteiro
// (subdirs semanticos + bundle transicional).
export function listManagedRequiredPaths() {
  const out = [];
  // Marcador em cada subdir semantico eh required.
  for (const s of MANAGED_SUBDIRS) {
    out.push(join(MANAGED_DIR, s, '.creatio-managed'));
  }
  // Required files do bundle transicional.
  for (const f of TRANSITIONAL_BUNDLE_REQUIRED_FILES) {
    out.push(join( MANAGED_DIR, TRANSITIONAL_BUNDLE_DIR, f));
  }
  return out;
}

export function listManagedForbiddenPaths() {
  const out = [];
  for (const f of TRANSITIONAL_BUNDLE_FORBIDDEN_PATHS) {
    out.push(join(MANAGED_DIR, TRANSITIONAL_BUNDLE_DIR, f));
  }
  return out;
}

// Verifica que managed/product/ NAO foi criado no disco.
// Usado em testes explicitos e em sanity checks futuros.
export async function assertNoManagedProductOnDisk(targetDir) {
  const candidate = join(targetDir, MANAGED_DIR, 'product');
  try {
    await stat(candidate);
    // Existe — invariant violation.
    throw new Error(
      `INVARIANT VIOLATION: managed/product/ foi criado em ${candidate}. ` +
      'Product version pertence a instance.json, nao ao managed tree.'
    );
  } catch (err) {
    if (err.code === 'ENOENT') return; // OK.
    if (err.message.startsWith('INVARIANT VIOLATION')) throw err;
    throw err;
  }
}

// Verifica que _creatio-core/ NAO foi criado no disco (W2).
export async function assertNoLegacyCreatioCoreOnDisk(targetDir) {
  const candidate = join(targetDir, '_creatio-core');
  try {
    await stat(candidate);
    throw new Error(
      `INVARIANT VIOLATION: _creatio-core/ foi criado em ${candidate}. ` +
      'W2 NAO escreve _creatio-core/. Managed surface eh managed/.'
    );
  } catch (err) {
    if (err.code === 'ENOENT') return; // OK.
    if (err.message.startsWith('INVARIANT VIOLATION')) throw err;
    throw err;
  }
}

// ============================================================================
// W2 CORRECTIVE — Real Install Record (managed/manifests/)
// ============================================================================
// managed/manifests/ NAO eh mais um diretorio vazio. Cada pacote
// instalado tem um install record JSON minimo que registra:
//   - schemaVersion
//   - package (id deterministico)
//   - classification ("transitional-legacy-mixed" / etc. — NUNCA
//     "platform-core" para bundles pre-split)
//   - version (do MANIFEST.yaml do source)
//   - source (path relativo ao resourcesDir)
//   - installedPath (relativo a targetDir)
//   - installedAt (preservado em reruns idempotentes)
//   - integrity (fingerprint deterministico SHA-256 do conteudo
//     recursivo, normalizado por path relativo)
//
// Idempotencia: rerun com mesmos bytes do source → re-grava
// somente updatedAt, mantem installedAt original. Bytes diferentes
// → CREATIO_OS_MANAGED_RESOURCE_DRIFT. NUNCA reescreve silenciosamente.

// Walk sourceDir collecting (relativePath, sha256) pairs. Deterministic
// (sorted by relative path) so the fingerprint is stable across runs
// and platforms.
async function inventoryFingerprint(sourceDir) {
  const entries = [];
  async function walk(dir, prefix) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue; // defensive
      const full = join(dir, entry.name);
      const rel = prefix ? join(prefix, entry.name) : entry.name;
      if (entry.isDirectory()) {
        await walk(full, rel);
      } else if (entry.isFile()) {
        const bytes = await readFile(full);
        const hash = createHash('sha256').update(bytes).digest('hex');
        entries.push({ relPath: rel, sha256: hash, size: bytes.length });
      }
    }
  }
  await walk(sourceDir, '');
  entries.sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));
  // Compute a single rolling fingerprint over the sorted entries so
  // reordering on disk cannot accidentally match.
  const h = createHash('sha256');
  for (const e of entries) {
    h.update(`${e.relPath}\t${e.sha256}\t${e.size}\n`);
  }
  return { fingerprint: h.digest('hex'), entryCount: entries.length, totalBytes: entries.reduce((n, e) => n + e.size, 0) };
}

// Build a deterministic, source-driven install record object. Pure data;
// no I/O. Caller is responsible for stamping installedAt (only on first
// write) and writing.
export function buildTransitionalInstallRecord({
  sourceDir,           // absolute path to the source directory (e.g. resources/creatio-core)
  installedPath,       // relative path under targetDir (e.g. 'managed/creatio-bundle')
  sourceRelPath,       // relative path under resourcesDir (e.g. 'creatio-core')
  transitionalBundleVersion,
  now = () => new Date().toISOString(),
} = {}) {
  return {
    schemaVersion: 1,
    package: TRANSITIONAL_BUNDLE_ID,
    // W2 FINAL: domain is "mixed", NOT "core". The transitional bundle
    // explicitly contains material that will later be split among
    // Platform Core / Studio / Vertical / Adapter. Claiming ownership
    // under "core" is a semantic misclassification — the bundle is the
    // mixed pre-split state, not final Platform Core.
    domain: 'mixed',
    classification: 'transitional-legacy-mixed',
    version: transitionalBundleVersion,
    source: sourceRelPath,
    installedPath,
    installedAt: now(),
    integrity: null, // filled by caller after async inventory
  };
}

// Write (or refresh) the install record at managed/manifests/<id>.json.
// Idempotent: if the existing record's package/integrity/version matches
// the expected, only updatedAt is bumped and installedAt is preserved.
// If it diverges in any semantic field, raises CREATIO_OS_MANAGED_RESOURCE_DRIFT.
export async function writeTransitionalInstallRecord(targetDir, sourceDir, {
  sourceRelPath,
  transitionalBundleVersion,
  now = () => new Date().toISOString(),
} = {}) {
  const { fingerprint, entryCount, totalBytes } = await inventoryFingerprint(sourceDir);
  const recordPath = join(targetDir, MANAGED_DIR, 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME);
  await mkdir(dirnameOf(recordPath), { recursive: true });

  const expected = {
    schemaVersion: 1,
    package: TRANSITIONAL_BUNDLE_ID,
    // W2 FINAL: see buildTransitionalInstallRecord. The transitional
    // bundle is the pre-split mixed material, not final Platform Core.
    domain: 'mixed',
    classification: 'transitional-legacy-mixed',
    version: transitionalBundleVersion,
    source: sourceRelPath,
    installedPath: join(MANAGED_DIR, TRANSITIONAL_BUNDLE_DIR),
    integrity: { algorithm: 'sha256', fingerprint, entryCount, totalBytes },
  };

  // Read existing for idempotency / drift detection.
  let existing = null;
  try {
    const raw = await readFile(recordPath, 'utf-8');
    existing = JSON.parse(raw);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  if (existing) {
    // Compare all semantic fields except installedAt/updatedAt.
    const comparableExisting = {
      schemaVersion: existing.schemaVersion,
      package: existing.package,
      domain: existing.domain,
      classification: existing.classification,
      version: existing.version,
      source: existing.source,
      installedPath: existing.installedPath,
      integrity: existing.integrity,
    };
    if (JSON.stringify(comparableExisting) !== JSON.stringify(expected)) {
      const err = new Error(
        `O install record "${recordPath}" diverge do esperado pelo installer. ` +
        'Isso indica edicao manual (drift) ou uma versao incompativel do kernel. ' +
        'Resolva manualmente (restaure a partir de backup ou remova o arquivo) ' +
        'antes de rodar "creatio-os init" novamente.'
      );
      err.code = 'CREATIO_OS_MANAGED_RESOURCE_DRIFT';
      throw err;
    }
    // Idempotent: refresh updatedAt only, preserve installedAt.
    const refreshed = { ...existing, updatedAt: now() };
    await writeFile(recordPath, JSON.stringify(refreshed, null, 2) + '\n', 'utf-8');
    return refreshed;
  }

  const written = { ...expected, installedAt: now(), updatedAt: now() };
  await writeFile(recordPath, JSON.stringify(written, null, 2) + '\n', 'utf-8');
  return written;
}

function dirnameOf(p) {
  // Lightweight dirname without pulling 'path' just for this one call.
  const i = p.lastIndexOf('/');
  return i === -1 ? '.' : p.slice(0, i);
}

// Verifica que managed/instance.json NAO foi criado no disco.
// W2 corrective: instance.json vive em <root>/instance.json, NAO
// sob managed/. Esta funcao protege contra regressao a W2 antigo.
export async function assertNoManagedInstanceJsonOnDisk(targetDir) {
  const candidate = join(targetDir, MANAGED_DIR, 'instance.json');
  try {
    await stat(candidate);
    throw new Error(
      `INVARIANT VIOLATION: managed/instance.json foi criado em ${candidate}. ` +
      'instance.json deve viver na raiz do client instance, nao em managed/.'
    );
  } catch (err) {
    if (err.code === 'ENOENT') return; // OK.
    if (err.message.startsWith('INVARIANT VIOLATION')) throw err;
    throw err;
  }
}
