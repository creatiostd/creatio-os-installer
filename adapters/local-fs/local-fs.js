// W8 — adapters/local-fs/local-fs.js
// ============================================================================
// Concrete Local FS adapter implementation.
//
// W8 scope:
//   - adapter manifest (truthful metadata)
//   - health()  deterministic supported/unsupported result
//   - readFile()  explicit path -> utf-8 string
//   - stat()     explicit path -> {kind, size, mtimeMs}
//   - listDir()  explicit directory -> [{name, kind}]
//   - acquireVerticalCandidates()  explicit canonical Vertical source root
//     -> candidate objects {manifest, source_ref} consumable by W7
//     generic discovery
//
// W8 does NOT implement:
//   - intake / evidence / dedup / classification
//   - snapshot-on-accept
//   - human annotations
//   - any global machine scan
//
// The adapter is filesystem-specific. It does NOT contain Studio,
// Vertical, Intake, or Evidence semantics. It does NOT hardcode any
// concrete vertical id.
//
// Imports from `platform-core/public/**` are permitted (we consume the
// public contract for vertical-manifest validation). We do NOT import
// anything from `platform-core/internal/**`.

import { readFile as fsReadFile, stat as fsStat, readdir as fsReaddir } from 'node:fs/promises';
import { join } from 'node:path';
import { validateVerticalManifest } from '../../platform-core/public/contracts/vertical-manifest.contract.js';
import { resolveWithinRoot } from './path-safety.js';
import {
  pathNotFound,
  notAFile,
  notADirectory,
  permissionDenied,
  invalidArgument,
  unexpectedFsError,
  ERROR_CODES,
} from './errors.js';

export const ADAPTER_ID = 'local-fs';
export const ADAPTER_VERSION = '0.1.0';

const MANIFEST_FILENAME = 'manifest.creatio-vertical.json';

// ---------------------------------------------------------------------------
// Adapter manifest (the truth this adapter publishes about itself).
// ---------------------------------------------------------------------------
export const manifest = Object.freeze({
  adapter_id: ADAPTER_ID,
  adapter_version: ADAPTER_VERSION,
  capabilities: Object.freeze([
    'fs.read',
    'fs.stat',
    'fs.list',
    'vertical.candidate.acquire',
  ]),
  compatibility: Object.freeze(['core:>=0.1.0']),
  input_contract: 'platform-core/public/contracts/vertical-manifest.contract.js',
  output_contract: 'platform-core/public/interfaces/vertical-registry.js',
});

export function getManifest() {
  return manifest;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
// Health is intentionally a deterministic, synchronous result. The
// adapter is purely on-host (no network, no service) — the only
// environmental gate is whether `node:fs/promises` is functional, which
// is always true in a supported Node runtime. We therefore return
// `available` with a stable detail string.
export function health() {
  return Object.freeze({
    adapter_id: ADAPTER_ID,
    state: 'available',
    detail: 'on-host filesystem adapter; no external dependencies',
  });
}

// ---------------------------------------------------------------------------
// Internal: classify an fs.stat into a stable kind
// ---------------------------------------------------------------------------
function classifyStat(stats) {
  if (stats.isDirectory()) return 'directory';
  if (stats.isFile()) return 'file';
  return 'other';
}

// ---------------------------------------------------------------------------
// readFile
// ---------------------------------------------------------------------------
export async function readFile(root, relPath) {
  const abs = resolveWithinRoot(root, relPath);
  let buf;
  try {
    buf = await fsReadFile(abs);
  } catch (err) {
    if (err && err.code === 'ENOENT') throw pathNotFound(abs);
    if (err && err.code === 'EACCES') throw permissionDenied(abs);
    if (err && err.code === 'EISDIR') throw notAFile(abs);
    throw unexpectedFsError(abs, err);
  }
  // Reject reading a directory by content.
  let stats;
  try {
    stats = await fsStat(abs);
  } catch (err) {
    throw unexpectedFsError(abs, err);
  }
  if (!stats.isFile()) throw notAFile(abs);
  return buf.toString('utf-8');
}

// ---------------------------------------------------------------------------
// stat
// ---------------------------------------------------------------------------
export async function stat(root, relPath) {
  const abs = resolveWithinRoot(root, relPath);
  let stats;
  try {
    stats = await fsStat(abs);
  } catch (err) {
    if (err && err.code === 'ENOENT') throw pathNotFound(abs);
    if (err && err.code === 'EACCES') throw permissionDenied(abs);
    throw unexpectedFsError(abs, err);
  }
  return Object.freeze({
    path: abs,
    kind: classifyStat(stats),
    size: stats.size,
    mtimeMs: stats.mtimeMs,
  });
}

// ---------------------------------------------------------------------------
// listDir
// ---------------------------------------------------------------------------
export async function listDir(root, relPath) {
  const baseRoot = (typeof root === 'string' && relPath === undefined) ? root : root;
  const abs = relPath === undefined
    ? resolveWithinRoot(baseRoot, '.')
    : resolveWithinRoot(root, relPath);
  let entries;
  try {
    entries = await fsReaddir(abs, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') throw pathNotFound(abs);
    if (err && err.code === 'EACCES') throw permissionDenied(abs);
    if (err && err.code === 'ENOTDIR') throw notADirectory(abs);
    throw unexpectedFsError(abs, err);
  }
  return entries.map((d) => ({
    name: d.name,
    kind: d.isDirectory() ? 'directory' : (d.isFile() ? 'file' : 'other'),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// acquireVerticalCandidates
//
// Walks a one-level deep explicit canonical Vertical source root. Each
// immediate subdirectory is treated as a candidate Vertical. A candidate
// is accepted if it contains a parseable JSON file at
// `${subdir}/${MANIFEST_FILENAME}` whose contents validate against the
// W4 vertical-manifest contract.
//
// Candidates are returned in lexical order of subdir name (deterministic).
// Each candidate carries a `source_ref` of the form
// `local-fs://<abs-path-to-manifest>`. The adapter does NOT call
// W7 discovery — it only produces candidate objects. W7 discovery is
// composed in the W7 integration layer (W8 tests prove this boundary).
// ---------------------------------------------------------------------------
export async function acquireVerticalCandidates(root) {
  if (typeof root !== 'string' || root.length === 0) {
    throw invalidArgument('root');
  }
  // List the root (must be a directory).
  const entries = await listDir(root);

  const out = [];
  for (const entry of entries) {
    if (entry.kind !== 'directory') continue;
    const subdirAbs = join(root, entry.name);
    const manifestPath = join(subdirAbs, MANIFEST_FILENAME);
    let raw;
    try {
      raw = await fsReadFile(manifestPath, 'utf-8');
    } catch (err) {
      if (err && err.code === 'ENOENT') continue; // no manifest in this subdir -> skip
      if (err && err.code === 'EACCES') continue; // unreadable -> skip (don't surface as adapter error here)
      // Parse / IO error -> skip but record no entry. The adapter does
      // not invent a candidate.
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Invalid JSON -> skip. W7 discovery will surface the validation
      // error if asked, but acquisition here is conservative.
      continue;
    }
    const validation = validateVerticalManifest(parsed);
    if (!validation.ok) continue; // invalid manifest -> skip at acquisition time
    out.push({
      manifest: parsed,
      source_ref: `local-fs://${manifestPath}`,
    });
  }
  // Deterministic order: by source_ref, which embeds the abs path.
  out.sort((a, b) => a.source_ref.localeCompare(b.source_ref));
  return out;
}

export { ERROR_CODES };
