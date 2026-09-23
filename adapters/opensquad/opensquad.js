// W8 — adapters/opensquad/opensquad.js
// ============================================================================
// Concrete OpenSquad adapter implementation.
//
// W8 scope:
//   - adapter manifest (truthful metadata, including tested_with: 0.1.15)
//   - health()  deterministic supported/unsupported result
//   - translation primitives: channel_id (Core) -> best-practice file,
//     and format_id (Core) -> best-practice section. These primitives
//     define the canonical-source -> engine-representation boundary.
//   - loadMappings(source)  loads the legacy mapping file shape and
//     returns it for the W7 integration test / future consumer.
//
// W8 does NOT implement:
//   - full runtime session/materialization migration
//   - replacement of `resources/squads/monthly-content-planning/`
//   - replacement of `squads/monthly-content-planning/`
//   - mutation of any file under `_opensquad/**`
//   - per-vertical hardcoding: the adapter operates over generic
//     canonical Vertical declarations. The W6 vertical is consumed
//     generically in tests; it is NOT the architecture.
//
// The adapter consumes `platform-core/public/**` (the vertical-manifest
// contract). It does NOT import from `platform-core/internal/**`.
// It does NOT touch `_opensquad/core/**` vendor implementation.

import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateVerticalManifest } from '../../platform-core/public/contracts/vertical-manifest.contract.js';
import { createHash } from 'node:crypto';

export const ADAPTER_ID = 'opensquad';
export const ADAPTER_VERSION = '0.1.0';
export const TESTED_WITH = '0.1.15';

export const manifest = Object.freeze({
  adapter_id: ADAPTER_ID,
  adapter_version: ADAPTER_VERSION,
  capabilities: Object.freeze([
    'opensquad.translate.channel',
    'opensquad.translate.format',
    'opensquad.health',
  ]),
  compatibility: Object.freeze(['core:>=0.1.0', 'opensquad:0.1.15']),
  tested_with: TESTED_WITH,
  input_contract: 'platform-core/public/contracts/vertical-manifest.contract.js',
  output_contract: 'platform-core/public/interfaces/vertical-registry.js',
});

export function getManifest() {
  return manifest;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
// The adapter is a pure translation layer. It does not connect to a live
// OpenSquad service (W12 owns the runtime cutover). Health therefore
// reports the adapter itself is `available` and carries the tested-with
// version in the detail string, truthfully.
export function health() {
  return Object.freeze({
    adapter_id: ADAPTER_ID,
    state: 'available',
    detail: `translation adapter; tested_with=${TESTED_WITH}; no live engine connection in W8`,
  });
}

// ---------------------------------------------------------------------------
// Mapping loader (legacy file shape support)
//
// The legacy adapter sources at
// `resources/creatio-core/adapters/opensquad/{channels,formats}.mapping.yaml`
// declare a list of mapping entries. W8 supports reading that shape
// for compatibility / future migration. The loader accepts a generic
// file path (explicit, caller-supplied — no global scan).
// ---------------------------------------------------------------------------
//
// The legacy file shape is:
//   adapter: { id, version, target, tested_with, ... }
//   mappings:
//     - core_channel_id: ...
//       core_format_id: ...
//       opensquad_best_practice: ...
//       best_practice_section_real: ...
//       best_practice_section_path: ...
//
// We deliberately implement a minimal, deterministic reader. It is not
// a general-purpose YAML parser. W8 only needs to read the fields it
// itself uses for translation.

function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

function parseSimpleYaml(src) {
  // Minimal YAML-ish reader for the legacy mapping file shape.
  // Supports:
  //   - top-level `key: value` (string)
  //   - top-level `key:` with nested 2-space indented `- key: value` lists
  //   - comments (`# ...`)
  //   - quoted / unquoted scalar values
  // It does NOT support: multiline scalars, anchors, references,
  // block scalars, complex keys. The legacy file uses only these.
  const lines = src.split('\n');
  const root = {};
  let i = 0;
  function stripComment(s) {
    const idx = s.indexOf('#');
    if (idx < 0) return s;
    // Only strip if the # is preceded by whitespace (avoid stripping in quoted strings).
    let inQ = false, qCh = null;
    for (let k = 0; k < idx; k++) {
      const c = s[k];
      if (inQ) { if (c === qCh) inQ = false; }
      else if (c === '"' || c === '\'') { inQ = true; qCh = c; }
    }
    if (inQ) return s;
    return s.slice(0, idx);
  }
  function parseScalar(raw) {
    const s = raw.trim();
    if (s === '') return '';
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith('\'') && s.endsWith('\''))) {
      return s.slice(1, -1);
    }
    return s;
  }
  while (i < lines.length) {
    const raw = stripComment(lines[i]);
    if (raw.trim() === '') { i++; continue; }
    const indent = raw.match(/^ */)[0].length;
    if (indent !== 0) { i++; continue; }
    const m = raw.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!m) { i++; continue; }
    const key = m[1];
    const rest = m[2];
    if (rest.trim() !== '') {
      root[key] = parseScalar(rest);
      i++;
      continue;
    }
    // Empty value: collect a list of `- key: value` entries at indent 2.
    const list = [];
    i++;
    while (i < lines.length) {
      const ln = stripComment(lines[i]);
      if (ln.trim() === '') { i++; continue; }
      const ind2 = ln.match(/^ */)[0].length;
      if (ind2 !== 2) break;
      // The 2-space indent has already been consumed by the ind2 check;
      // `ln` still contains those 2 spaces. Strip them before matching `-`.
      const lm = ln.slice(ind2).match(/^-\s*(.*)$/);
      if (!lm) break;
      const entry = {};
      const tail = lm[1];
      const tm = tail.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
      if (tm) {
        entry[tm[1]] = parseScalar(tm[2]);
      }
      i++;
      // Optional continuation lines at indent 4.
      while (i < lines.length) {
        const cont = stripComment(lines[i]);
        if (cont.trim() === '') { i++; continue; }
        const ind4 = cont.match(/^ */)[0].length;
        if (ind4 !== 4) break;
        const cm = cont.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
        if (!cm) break;
        entry[cm[1]] = parseScalar(cm[2]);
        i++;
      }
      list.push(entry);
    }
    root[key] = list;
  }
  return root;
}

export async function loadMappings(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) {
    throw new Error('opensquad.loadMappings: filePath must be a non-empty string');
  }
  const raw = await readFile(filePath, 'utf-8');
  const parsed = parseSimpleYaml(raw);
  if (!isObject(parsed)) {
    throw new Error('opensquad.loadMappings: parsed root is not an object');
  }
  // The W8 loader is intentionally minimal: it parses the `mappings:`
  // list shape (Core channel/format id -> OpenSquad best-practice
  // references). It does NOT attempt to parse the legacy `adapter:`
  // nested block, which uses YAML multiline scalars. A future W12
  // migration will own the full adapter-block parse.
  return Object.freeze({
    mappings: Array.isArray(parsed.mappings)
      ? Object.freeze(parsed.mappings.map((m) => Object.freeze({ ...m })))
      : Object.freeze([]),
  });
}

// ---------------------------------------------------------------------------
// Translation primitives
// ---------------------------------------------------------------------------
// translateChannel(coreChannelId, mappings) -> { bestPracticeFile, bestPracticeSectionReal, bestPracticeSectionPath } | null
//
// Looks up a Core channel id across the loaded mapping list. The first
// match (deterministic — mappings come in source order) is returned. If
// no match, returns null. The function does NOT mutate the mapping
// array.
export function translateChannel(coreChannelId, mappings) {
  if (typeof coreChannelId !== 'string') return null;
  if (!Array.isArray(mappings)) return null;
  for (const m of mappings) {
    if (m && m.core_channel_id === coreChannelId) {
      return {
        bestPracticeFile: m.opensquad_best_practice || null,
        bestPracticeSectionReal: m.best_practice_section_real || null,
        bestPracticeSectionPath: m.best_practice_section_path || null,
        coreFormatId: m.core_format_id || null,
        formatVariantDescription: m.format_variant_description || null,
      };
    }
  }
  return null;
}

export function translateFormat(coreFormatId, mappings) {
  if (typeof coreFormatId !== 'string') return null;
  if (!Array.isArray(mappings)) return null;
  for (const m of mappings) {
    if (m && m.core_format_id === coreFormatId) {
      return {
        bestPracticeFile: m.opensquad_best_practice_file || m.opensquad_best_practice || null,
        bestPracticeSectionReal: m.best_practice_section_real || null,
        bestPracticeSectionPath: m.best_practice_section_path || null,
        coreChannelId: m.core_channel_id || null,
        formatVariantName: m.format_variant_name || null,
        formatVariantDescription: m.format_variant_description || null,
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Generic canonical-Vertical translation boundary
//
// `acceptCanonicalVertical(manifest)` reuses the W4 contract validator
// to prove the adapter can consume a generic vertical declaration. The
// adapter does NOT inspect vertical_id, capabilities, content_types,
// or any domain-specific field. It only proves the manifest is
// structurally valid as a Core-public vertical.
//
// In W8 this is purely a translation-boundary proof. The legacy
// `squads/monthly-content-planning/` runtime is NOT replaced; W12 owns
// the cutover.
// ---------------------------------------------------------------------------
export function acceptCanonicalVertical(canonicalManifest) {
  const result = validateVerticalManifest(canonicalManifest);
  if (!result.ok) {
    return { accepted: false, reason: result.reason };
  }
  return { accepted: true };
}

// ---------------------------------------------------------------------------
// Compatibility bridge (compatibility reference, not source authority)
//
// `legacyMappingsPath` is the explicit, caller-supplied absolute path
// to the legacy mapping file. The adapter reads it. It does NOT scan.
// The legacy file is treated as a compatibility reference until W12
// migrates it into the adapter's own mappings/ directory.
// ---------------------------------------------------------------------------
export const LEGACY_MAPPINGS_DEFAULT_PATH = 'resources/creatio-core/adapters/opensquad';

export function legacyMappingsDir(repoRoot) {
  return join(repoRoot, LEGACY_MAPPINGS_DEFAULT_PATH);
}

// ---------------------------------------------------------------------------
// OpenSquad derived-output emitter (PRE-C10 M2 adapter execution seam)
// ---------------------------------------------------------------------------
// Owns generation of opensquad/compatibility.json with classification
// LEGACY_COMPATIBILITY_DERIVED_OUTPUT. Does NOT import Materializer,
// does NOT import execution-runtime, does NOT infer invocation.
// ---------------------------------------------------------------------------
export async function emitLegacyCompatibilityArtifact({ materializedRoot, buildRef, generatedAt, materializerVersion }) {
  const osDir = join(materializedRoot, 'opensquad');
  await mkdir(osDir, { recursive: true });
  const compat = {
    classification: 'LEGACY_COMPATIBILITY_DERIVED_OUTPUT',
    build_ref: buildRef,
    generated_at: generatedAt,
    materializer_version: materializerVersion,
    note: 'OpenSquad engine representation is produced by adapters/opensquad/. Compatibility marker emitted only when explicit adapterBinding is exactly "opensquad"; vertical.* artifacts no longer imply OpenSquad selection.',
  };
  const compatJson = `${JSON.stringify(compat, null, 2)}\n`;
  const compatPath = join(osDir, 'compatibility.json');
  await writeFile(compatPath, compatJson, 'utf-8');
  const compatIdentity = `sha256:${createHash('sha256').update(compatJson, 'utf-8').digest('hex')}`;
  return {
    path: 'opensquad/compatibility.json',
    source: 'derived',
    content_identity: compatIdentity,
    bytes: Buffer.byteLength(compatJson, 'utf-8'),
  };
}
