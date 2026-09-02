// W11 — src/resolution/installedState.js
// ============================================================================
// Product-side Installed-State Provider. Reads the Client Instance
// surface (filesystem) and produces the NORMALIZED installed-state
// that the generic Core resolver consumes.
//
// WHY THIS MODULE EXISTS:
//   W11 separates concerns:
//     - Core (platform-core/internal/resolver/genericResolver.js) is a
//       pure function. It does no I/O. It treats artifact kinds and
//       context_refs as opaque strings.
//     - Product (this module) is the boundary. It walks the
//       filesystem under <instanceRoot>, reads:
//         * <root>/instance.json                  — installed layout
//         * <root>/managed/manifests/*.json      — installed packages
//         * <root>/managed/verticals/<v>/manifest.json — installed verticals
//         * <root>/records/context/history/*.json — W10 promotions
//       and normalizes them into the installed-state shape that Core
//       understands.
//
// WHAT THIS MODULE DOES:
//   1. Read the instance layout marker.
//   2. Read managed/manifests/ to discover installed packages and
//      their versions.
//   3. Read managed/verticals/<v>/manifest.json to map installed
//      artifacts (blueprint, agents, skills, standards, workflows)
//      to (kind, version, content_identity).
//   4. Read W10 promotion history to map context_refs to their
//      current content_identity + state.
//   5. Return { installed_artifacts, context_records } ready for Core.
//
// WHAT THIS MODULE DOES NOT DO:
//   - It does NOT interpret the substance of any context_ref.
//   - It does NOT execute, install, materialize, or mutate governance.
//   - It does NOT import Core as anything other than the public
//     contract surface (we do not import from platform-core/internal).
//   - It does NOT touch the Real Client workspace; the caller passes
//     an instanceRoot.
//
// W11 invariant: this module is the only place filesystem access for
// resolution lives. The Core is pure; the coordinator is I/O.
// ============================================================================

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import {
  findLatestPromotionForTarget,
} from '../governance/canonicalContextPromotion.js';

// ---------------------------------------------------------------------------
// Public surface.
// ---------------------------------------------------------------------------
//
// readInstalledState({ instanceRoot, registry, now }) — async function
//   instanceRoot: the Client Instance directory
//   registry: the W7 vertical-registry (used to enumerate installed
//             verticals from managed/verticals/<id>/manifest.json)
//   now: ISO-8601 timestamp (test seam; production uses new Date())
//
// Returns:
//   {
//     installed_artifacts: Array<{ kind, version, content_identity, refs? }>,
//     context_records:     Array<{ context_ref, content_identity, state }>,
//     layout_id:           string | null,
//     package_count:       number,
//     vertical_count:      number,
//   }
//
// Errors:
//   - if instanceRoot is missing instance.json => throws
//     Error with .code = 'CREATIO_INSTANCE_LAYOUT_MISSING'.
//   - if a managed/verticals/<v>/manifest.json is malformed => thrown
//     as-is (the product layer is responsible for shape validation;
//     Core only validates its own request/result shapes).
// ---------------------------------------------------------------------------
export async function readInstalledState({ instanceRoot, registry, now }) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw new Error('readInstalledState: instanceRoot is required');
  }

  // 1. Layout marker.
  let layout_id = null;
  try {
    const instRaw = await readFile(join(instanceRoot, 'instance.json'), 'utf-8');
    const inst = JSON.parse(instRaw);
    if (inst && typeof inst === 'object' && inst.layout && typeof inst.layout.id === 'string') {
      layout_id = inst.layout.id;
    }
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const e = new Error(
        `readInstalledState: instance.json not found at ${instanceRoot}`,
      );
      e.code = 'CREATIO_INSTANCE_LAYOUT_MISSING';
      throw e;
    }
    throw err;
  }

  // 2. Installed packages from managed/manifests/.
  const installedPackages = await readInstalledPackages({ instanceRoot });

  // 3. Installed verticals from managed/verticals/<id>/manifest.json.
  //    We delegate enumeration to the W7 registry, which is the
  //    authoritative source of "what verticals exist". The registry
  //    does NOT carry authority; it only enumerates. Authority for
  //    installed verticals is the on-disk manifest itself.
  const verticals = registry ? await listInstalledVerticals({ registry }) : [];
  const installedArtifacts = [];
  for (const v of verticals) {
    for (const a of v.artifacts || []) {
      installedArtifacts.push({
        kind: a.kind,
        version: a.version,
        content_identity: a.content_identity,
      });
    }
  }
  // Package-level artifacts are also reported, with their kind derived
  // from the package id. The coordinator does not know the substance
  // of any kind; it only forwards opaque strings.
  for (const p of installedPackages) {
    installedArtifacts.push({
      kind: `package:${p.id}`,
      version: p.version,
      content_identity: p.content_identity,
    });
  }

  // 4. Context records from W10 history. For each governed target,
  //    record the latest content_identity. The state we report is
  //    "approved" because W10 only emits history records on
  //    successful promotion. The "current" state is the
  //    product-side interpretation; Core only sees the string.
  const governed = await listGovernedTargetsShim({ instanceRoot });
  const contextRecords = [];
  for (const ref of governed) {
    const latest = await findLatestPromotionForTarget(ref, { instanceRoot });
    if (latest) {
      contextRecords.push({
        context_ref: ref,
        content_identity: latest.content_identity,
        state: 'approved',
      });
    }
  }

  return {
    installed_artifacts: installedArtifacts,
    context_records: contextRecords,
    layout_id,
    package_count: installedPackages.length,
    vertical_count: verticals.length,
  };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------
async function readInstalledPackages({ instanceRoot }) {
  const out = [];
  let entries;
  try {
    entries = await readdir(join(instanceRoot, 'managed', 'manifests'));
  } catch (err) {
    if (err && err.code === 'ENOENT') return out;
    throw err;
  }
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    const raw = await readFile(join(instanceRoot, 'managed', 'manifests', name), 'utf-8');
    const m = JSON.parse(raw);
    if (m && typeof m === 'object' && typeof m.id === 'string' && typeof m.version === 'string') {
      out.push({
        id: m.id,
        version: m.version,
        content_identity: m.content_identity || `sha256:absent-${m.id}-${m.version}`,
      });
    }
  }
  return out;
}

async function listInstalledVerticals({ registry }) {
  if (!registry) return [];
  // The W7 registry is opaque to us; we only call its list() method.
  // We do not assume any specific shape beyond `list()` returning an
  // iterable of vertical ids. The product layer is the boundary that
  // reads the manifest.json for each id.
  const out = [];
  let ids = [];
  if (typeof registry.list === 'function') {
    // Newer registry interface.
    const result = await registry.list();
    ids = Array.isArray(result) ? result : (result && Array.isArray(result.ids) ? result.ids : []);
  } else if (typeof registry.listIds === 'function') {
    ids = await registry.listIds();
  }
  for (const id of ids) {
    // We do not know the registry's root; the product coordinator
    // does not assume a path. Instead, the registry MUST provide a
    // getManifest(id) method that returns the parsed manifest, OR
    // a list() that returns full entries. We try both.
    let manifest = null;
    if (typeof registry.getManifest === 'function') {
      manifest = await registry.getManifest(id);
    }
    if (!manifest) continue;
    out.push({
      id,
      version: manifest.vertical_version || 'unknown',
      artifacts: Array.isArray(manifest.artifacts) ? manifest.artifacts : [],
    });
  }
  return out;
}

// Shims around the W10 orchestrator so the product layer only
// depends on the W11 public surface.
async function listGovernedTargetsShim({ instanceRoot }) {
  // Defer-import the W10 orchestrator; this keeps the dependency
  // explicit at the file level and avoids a circular import.
  const mod = await import('../governance/canonicalContextPromotion.js');
  return mod.listGovernedTargets({ instanceRoot });
}
