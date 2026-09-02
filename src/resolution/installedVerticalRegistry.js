// W13 — src/resolution/installedVerticalRegistry.js
// ============================================================================
// Installed-Verticals registry adapter.
//
// W11's `src/resolution/installedState.js` already reads installed
// verticals from <root>/managed/verticals/<v>/manifest.json via a
// registry object. The registry needs:
//   - list()  -> Array<string>   of vertical ids
//   - getManifest(id) -> parsed manifest object, or null
//
// W11 itself only imports through platform-core/public/ — it does
// NOT use the W7 InMemoryVerticalRegistry directly. The W7
// registry exists for Core-internal capability matching; the
// product-side installed-state path does not need its full
// surface. To keep src/resolution/* inside the public facade
// (per W11 BND-RES-7), this adapter does NOT import the W7
// internal registry. It produces a thin object with the exact
// W11 surface.
//
// Reuses (closed):
//   - W4 validateVerticalManifest for shape-checking each read
//     manifest (defense in depth — W13 installer already validated
//     before writing, but a corrupted disk file must be refused).
//   - The existing installedState.js contract is unchanged: this
//     adapter is the only call site that walks
//     <root>/managed/verticals/ for the W11 read path.
// ============================================================================

import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { validateVerticalManifest } from '../../platform-core/public/contracts/vertical-manifest.contract.js';
import {
  MANAGED_VERTICALS_DIR,
  VERTICAL_MANIFEST_FILENAME,
} from '../lib/verticalInstaller.js';

export async function buildInstalledVerticalRegistry({ instanceRoot }) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw new Error('buildInstalledVerticalRegistry: instanceRoot is required');
  }
  const root = join(instanceRoot, MANAGED_VERTICALS_DIR);
  const manifests = new Map(); // id -> parsed manifest
  const skipped = [];

  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return makeRegistry(manifests, skipped);
    }
    throw err;
  }

  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (e.name.startsWith('_stage_')) continue;
    const id = e.name;
    const manifestPath = join(root, id, VERTICAL_MANIFEST_FILENAME);
    let raw;
    try {
      raw = await readFile(manifestPath, 'utf-8');
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        skipped.push({ id, reason: 'manifest-missing' });
        continue;
      }
      throw err;
    }
    let manifest;
    try {
      manifest = JSON.parse(raw);
    } catch (err) {
      skipped.push({ id, reason: 'manifest-not-json' });
      continue;
    }
    const v = validateVerticalManifest(manifest);
    if (!v.ok) {
      skipped.push({ id, reason: `manifest-invalid:${v.reason}` });
      continue;
    }
    if (manifest.vertical_id !== id) {
      skipped.push({ id, reason: 'id-mismatch' });
      continue;
    }
    manifests.set(id, manifest);
  }

  return makeRegistry(manifests, skipped);
}

function makeRegistry(manifests, skipped) {
  const ids = Array.from(manifests.keys()).sort();
  // Thin facade with the W11 surface only. We deliberately do not
  // pull in the W7 InMemoryVerticalRegistry because src/resolution/
  // may only depend on platform-core/public/ (W11 BND-RES-7).
  const registry = {
    list() {
      return ids.slice();
    },
    getManifest(id) {
      if (!manifests.has(id)) return null;
      return manifests.get(id);
    },
    // Optional W7 surface for callers that want richer queries.
    // Each method is non-throwing and returns deterministic empty
    // results when the registry is unpopulated.
    lookup(id) {
      return manifests.has(id) ? manifests.get(id) : null;
    },
    compatibility(id, requirement) {
      const m = manifests.get(id);
      if (!m) return { satisfied: false, detail: `vertical not found: ${id}` };
      if (typeof requirement !== 'string' || requirement.length === 0) {
        return { satisfied: false, detail: 'requirement must be a non-empty string' };
      }
      const matched = Array.isArray(m.compatibility) && m.compatibility.some((entry) => entry.includes(requirement));
      return matched
        ? { satisfied: true }
        : { satisfied: false, detail: `no compatibility entry matched: ${requirement}` };
    },
    resolveCapability(capability) {
      const out = [];
      for (const m of manifests.values()) {
        if (Array.isArray(m.capabilities) && m.capabilities.includes(capability)) {
          out.push(m.vertical_id);
        }
      }
      return out.sort();
    },
  };
  return { registry, ids, manifests, skipped };
}
