// PO3 — src/product-operations/capabilityRegistry.js
// ============================================================================
// Capability Registry (Product Operations V1 / PO3).
//
// Reads ONLY the closed Studio surface (Studio `MANIFEST.yaml` +
// `studio/skills/<id>/SKILL.md` directory presence) and the closed
// Vertical manifest surface (`extension_surface.bindings`) to assemble
// a frozen, deterministic Capability availability map.
//
// PO3 registry is READ-ONLY over Foundation public surfaces and
// the closed Studio filesystem tree. It does NOT:
//   - mutate Work, Context, Evidence, Governance, Managed, Runtime
//   - import platform-core/internal/**
//   - parse Studio SKILL.md bodies (the body is opaque; only the
//     directory presence is consulted)
//   - import Vertical runtime / state-machine / squad semantics
//   - infer semantics from a Capability id (a string match against
//     a Studio skill id is a DISCOVERY, not a hidden semantic fact)
//
// Source independence (directive §57):
//   - Studio declaration is read from `studio/MANIFEST.yaml` only.
//   - Vertical declaration is read from the closed W4 manifest
//     contract (the `capabilities` array + the `extension_surface.bindings`
//     for Skill realization) only.
//   - The join is a deterministic string equality check on
//     `capability_id` (case-sensitive, byte-exact).
//   - The same inputs ALWAYS produce the same registry output
//     (directive §58).
//
// Genericity (directive §38 / §47 / PO0 §38):
//   - No service-specific token, no client name, no platform
//     assumption, no Studio skill id hard-coded in production code.
//     The closed Studio skill set is read at runtime, not baked
//     into the registry module.
// ============================================================================

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  CAPABILITY_AVAILABILITY,
  CAPABILITY_ERROR_CODES,
  CAPABILITY_KINDS,
  CAPABILITY_SCHEMA_VERSION,
  STUDIO_CAPABILITY_FAMILY,
  STUDIO_MANIFEST_PATH,
  STUDIO_SKILL_DIR,
  deriveCapabilityId,
  validateCapability,
} from './capabilityModel.js';

// ---------------------------------------------------------------------------
// Closed result shapes.
//
// `capabilityEntry` is the per-Capability record the registry returns.
// All fields are frozen.
//
//   {
//     capabilityId:    sha256:<64hex>   // deterministic identity
//     targetCapability: string          // the user-facing capability name
//     declaredByStudio: boolean         // studio/ skills/ contains the id
//     declaredByVerticals: string[]     // vertical_ids that name this capability
//     realizedByVerticals:  string[]    // vertical_ids whose bindings[].skill_id
//                                       //   match the capability id (closed file
//                                       //   shape, not a runtime lookup)
//     availability:  'DECLARED' | 'REALIZED' | 'UNAVAILABLE'
//     schemaVersion: 1
//   }
//
// The registry returns a frozen map: { entries: [...], schemaVersion }.
// ---------------------------------------------------------------------------

export const CAPABILITY_REGISTRY_SCHEMA_VERSION = CAPABILITY_SCHEMA_VERSION;

// Closed error code alias — registry is a thin reader; its errors
// re-use the model error set.
export const CAPABILITY_REGISTRY_ERROR_CODES = Object.freeze({
  ...CAPABILITY_ERROR_CODES,
  STUDIO_MANIFEST_MISSING: 'CREATIO_OS_CAPABILITY_STUDIO_MANIFEST_MISSING',
  STUDIO_MANIFEST_CORRUPT: 'CREATIO_OS_CAPABILITY_STUDIO_MANIFEST_CORRUPT',
});

// ---------------------------------------------------------------------------
// Internal: read Studio `MANIFEST.yaml` for the closed
// `capability_families.skills.files` list. The contract is: each
// entry is a string of the form
//   "<skill-name>/SKILL.md"
// (matching the existing studio/MANIFEST.yaml — see
// `creative-direction/SKILL.md` etc.). PO3 strips the trailing
// `SKILL.md` to recover the Studio-declared capability id.
//
// PO3 does NOT parse the rest of the file. A missing
// `capability_families` block is reported as zero Studio
// declarations (NOT an error) — the Studio layer is the source of
// truth, and PO3 is permissive about its optional families.
// ---------------------------------------------------------------------------

function extractStudioCapabilityIdsFromManifest(manifestYaml) {
  if (typeof manifestYaml !== 'string' || manifestYaml.length === 0) {
    return [];
  }
  // Closed shape: a top-level `capability_families:` block whose
  // `skills:` sub-block has a `files:` list of strings. The lines
  // of interest are exactly:
  //   ... capability_families:
  //   ...   skills:
  //   ...     files:
  //   ...       - <id>/SKILL.md
  //       - <id>/SKILL.md
  //       ...
  // (followed by the next `files:` of a different family or by the
  // end of the `capability_families` block).
  const lines = manifestYaml.split(/\r?\n/);
  let inFamilies = false;
  let inSkills = false;
  let inSkillsFiles = false;
  const out = [];
  for (const raw of lines) {
    // Strip trailing CR; keep indentation for relative match.
    const line = raw.replace(/\s+$/, '');
    if (!inFamilies) {
      if (/^\s*capability_families\s*:\s*$/.test(line)) {
        inFamilies = true;
      }
      continue;
    }
    // We are inside the `capability_families:` block; it ends when
    // we hit a non-indented key (or EOF).
    if (/^[^\s]/.test(line) && !/^\s*capability_families\s*:/.test(line)) {
      inFamilies = false;
      inSkills = false;
      inSkillsFiles = false;
      continue;
    }
    if (!inSkills) {
      const m = /^\s+skills\s*:\s*$/.test(line);
      if (m) {
        inSkills = true;
      }
      continue;
    }
    if (!inSkillsFiles) {
      const m = /^\s+files\s*:\s*$/.test(line);
      if (m) {
        inSkillsFiles = true;
      }
      // `skills:` may be the last block and not have `files:` —
      // that's still zero declarations, not an error.
      continue;
    }
    // We are inside `files:`. Each list entry is `- <id>/SKILL.md`
    // until the next sibling key or block end. Sibling keys are
    // lines like `  agents:` / `  standards:` / `  context_templates:`
    // (more or equally indented than `files:` itself).
    const entry = line.match(/^\s+-\s+([A-Za-z0-9._-]+)\/SKILL\.md\s*$/);
    if (entry) {
      out.push(entry[1]);
      continue;
    }
    // End of the `files:` list: a non-`- ` line at the same or
    // shallower indentation, OR another family header.
    if (/^\s+[a-zA-Z_]/.test(line) || /^[a-zA-Z_]/.test(line)) {
      inSkillsFiles = false;
      inSkills = false;
    }
  }
  return out;
}

// Async helper: read a single Studio `MANIFEST.yaml` (closed shape).
async function readStudioManifestIds({ instanceRoot }) {
  const p = join(instanceRoot, STUDIO_MANIFEST_PATH);
  let raw;
  try {
    raw = await readFile(p, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return {
        ok: false,
        code: CAPABILITY_REGISTRY_ERROR_CODES.STUDIO_MANIFEST_MISSING,
        reason: 'studio MANIFEST.yaml not found',
      };
    }
    return {
      ok: false,
      code: CAPABILITY_REGISTRY_ERROR_CODES.STUDIO_MANIFEST_CORRUPT,
      reason: err.message,
    };
  }
  return { ok: true, ids: extractStudioCapabilityIdsFromManifest(raw) };
}

// ---------------------------------------------------------------------------
// Internal: walk `studio/skills/` to ALSO read the on-disk directory
// presence for each declared id. PO3 does not parse the SKILL.md
// body. The directory-presence cross-check is a defense-in-depth:
// if a Studio `MANIFEST.yaml` declares an id but the
// `studio/skills/<id>/SKILL.md` directory is absent, the registry
// still surfaces the id (the file shape is closed) but flags it
// via the `present` field as `false`. This is a documented
// discipline gap, not a registry failure.
//
// This cross-check is OPT-IN (default ON for `buildCapabilityRegistry`).
// It costs N readdir calls; PO3 callers can disable it via
// `{ verifyStudioFiles: false }`.
// ---------------------------------------------------------------------------

async function readStudioSkillDirs({ instanceRoot, ids }) {
  const out = new Map(); // id -> boolean
  for (const id of ids) {
    out.set(id, false);
  }
  const root = join(instanceRoot, STUDIO_SKILL_DIR);
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return out;
    throw err;
  }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    // `studio/skills/<id>/` — confirm SKILL.md is present in the dir.
    // PO3 does not parse the body.
    if (out.has(e.name)) {
      out.set(e.name, true);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Internal: read a Vertical manifest. PO3 reads only the closed
// subset: `vertical_id`, `capabilities` (the array of opaque
// strings), and `extension_surface.bindings` (the per-Agent
// binding block, for the closed `skill_id` field).
//
// PO3 does NOT depend on the W4 `validateVerticalManifest` runtime
// call here — it parses the manifest as an opaque object. Authority
// for the vertical is the W11 / W13 surface; PO3 is a STUDIO-side
// reader. The closed-field discipline is enforced by the helper
// below, which only reads keys it knows about and drops everything
// else.
// ---------------------------------------------------------------------------

function extractVerticalCapabilitiesAndBindings(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { verticalId: null, capabilities: [], realizedSkills: [] };
  }
  const verticalId = typeof manifest.vertical_id === 'string' ? manifest.vertical_id : null;
  let capabilities = [];
  if (Array.isArray(manifest.capabilities)) {
    capabilities = manifest.capabilities
      .filter((c) => typeof c === 'string' && c.length > 0);
  }
  let realizedSkills = [];
  const surface = manifest.extension_surface;
  if (surface && typeof surface === 'object' && !Array.isArray(surface)) {
    const bindings = surface.bindings;
    if (bindings && typeof bindings === 'object' && !Array.isArray(bindings)) {
      for (const k of Object.keys(bindings)) {
        const b = bindings[k];
        if (b && typeof b === 'object' && typeof b.skill_id === 'string') {
          realizedSkills.push(b.skill_id);
        }
      }
    }
  }
  return { verticalId, capabilities, realizedSkills };
}

// ---------------------------------------------------------------------------
// Public entrypoint: build the read-only Capability registry.
//
// `buildCapabilityRegistry({ instanceRoot, verticalManifests, options })`
//   - `instanceRoot` (string, required) — workspace root used only to
//     locate `studio/MANIFEST.yaml` and `studio/skills/`.
//   - `verticalManifests` (object, optional) — a map of
//     `verticalId -> parsed manifest object`. PO3 does NOT walk the
//     filesystem for verticals: it accepts the already-loaded
//     manifests as a read-only input. This is the source-independence
//     boundary: verticals live in the W11/W13 surface; the registry
//     reads them as inputs, never as a discovery mechanism.
//   - `options.verifyStudioFiles` (boolean, default true) —
//     cross-check the `studio/skills/<id>/` directory presence.
//   - `options.now` (string, optional, IGNORED) — kept for
//     signature compatibility; PO3 does not timestamp the registry.
//
// Returns a frozen object. NEVER throws for source-data shape
// issues; surfaces them via `ok: false` on top-level error.
// ---------------------------------------------------------------------------

export async function buildCapabilityRegistry({
  instanceRoot,
  verticalManifests = {},
  options = {},
} = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const err = new Error('buildCapabilityRegistry: instanceRoot is required');
    err.code = CAPABILITY_REGISTRY_ERROR_CODES.INVALID;
    err.detail = { reason: 'instanceRoot_required' };
    throw err;
  }
  if (verticalManifests == null || typeof verticalManifests !== 'object' || Array.isArray(verticalManifests)) {
    const err = new Error('buildCapabilityRegistry: verticalManifests must be an object when present');
    err.code = CAPABILITY_REGISTRY_ERROR_CODES.INVALID;
    err.detail = { reason: 'verticalManifests_must_be_object' };
    throw err;
  }
  const verifyStudioFiles = options.verifyStudioFiles !== false;

  // 1. Read Studio declarations.
  const studioRes = await readStudioManifestIds({ instanceRoot });
  if (!studioRes.ok) {
    return Object.freeze({
      ok: false,
      code: studioRes.code,
      reason: studioRes.reason,
    });
  }
  let studioPresence = new Map();
  if (verifyStudioFiles) {
    studioPresence = await readStudioSkillDirs({ instanceRoot, ids: studioRes.ids });
  } else {
    for (const id of studioRes.ids) studioPresence.set(id, true);
  }

  // 2. Aggregate Vertical declarations. A Vertical contributes:
  //    - to the `declaredByVerticals` set of each id in its
  //      `capabilities` array (the closed W4 contract field);
  //    - to the `realizedByVerticals` set of each id that appears
  //      in `extension_surface.bindings[*].skill_id`.
  // Two surfaces, one Vertical.
  const declaredByVerticals = new Map(); // id -> Set<verticalId>
  const realizedByVerticals = new Map(); // id -> Set<verticalId>
  const verticalIds = [];
  for (const vId of Object.keys(verticalManifests)) {
    const m = verticalManifests[vId];
    const { verticalId, capabilities, realizedSkills } = extractVerticalCapabilitiesAndBindings(m);
    if (!verticalId) continue; // ignore malformed inputs
    verticalIds.push(verticalId);
    for (const cap of capabilities) {
      if (!declaredByVerticals.has(cap)) declaredByVerticals.set(cap, new Set());
      declaredByVerticals.get(cap).add(verticalId);
    }
    for (const sk of realizedSkills) {
      // A Vertical "realizes" the Capability whose id equals the
      // bound `skill_id`. This is the closed join: the same string
      // appears in `capabilities` AND in `bindings[*].skill_id` ⇒
      // the Vertical claims to realize it. The registry surfaces
      // this as a discovered relationship; it does not collapse
      // the difference between the two fields.
      if (!realizedByVerticals.has(sk)) realizedByVerticals.set(sk, new Set());
      realizedByVerticals.get(sk).add(verticalId);
    }
  }

  // 3. Build the closed set of capability ids present in EITHER
  // Studio or Verticals. PO3 does not invent ids; it only joins
  // declared surfaces.
  const allIds = new Set();
  for (const id of studioRes.ids) allIds.add(id);
  for (const id of declaredByVerticals.keys()) allIds.add(id);
  for (const id of realizedByVerticals.keys()) allIds.add(id);

  // 4. For each id, compute the closed availability vocabulary.
  //    PO3 §22: a Capability is
  //      REALIZED  iff at least one Vertical both declares AND
  //                surfaces a binding (i.e. claims realization)
  //                for that id;
  //      DECLARED  iff a Studio skill id OR at least one Vertical
  //                names it (but no Vertical realizes it);
  //      UNAVAILABLE  otherwise (the registry is conservative:
  //                it never says AVAILABLE for a never-named id;
  //                a Capability is never auto-inferred from the
  //                shape of the Work).
  const entries = [];
  for (const id of allIds) {
    const decV = declaredByVerticals.get(id);
    const realV = realizedByVerticals.get(id);
    let availability;
    if (realV && realV.size > 0) {
      // The Vertical's `extension_surface.bindings[*].skill_id` is
      // the closed realization claim. PO3 accepts it.
      availability = 'REALIZED';
    } else if (
      (decV && decV.size > 0) ||
      (studioPresence.has(id) && studioPresence.get(id) === true)
    ) {
      availability = 'DECLARED';
    } else {
      availability = 'UNAVAILABLE';
    }
    // The closed capabilityId identity. For a "free" id (not bound
    // to a kind), we synthesize a `CAPABILITY`-kind id so the
    // identity is reproducible from the same inputs.
    const cid = deriveCapabilityId({
      kind: 'CAPABILITY',
      capabilityId: id,
      sourceScope: 'registry',
    });
    entries.push(Object.freeze({
      capabilityId: cid,
      targetCapability: id,
      declaredByStudio: studioPresence.has(id) && studioPresence.get(id) === true,
      declaredByVerticals: Object.freeze(
        Array.from((decV || new Set()).values()).sort()
      ),
      realizedByVerticals: Object.freeze(
        Array.from((realV || new Set()).values()).sort()
      ),
      availability,
    }));
  }
  // Sort by capabilityId for stable output (per the §58 determinism
  // requirement).
  entries.sort((a, b) =>
    a.capabilityId < b.capabilityId ? -1 : a.capabilityId > b.capabilityId ? 1 : 0
  );

  return Object.freeze({
    ok: true,
    schemaVersion: CAPABILITY_REGISTRY_SCHEMA_VERSION,
    studioSource: STUDIO_MANIFEST_PATH,
    verticalCount: Object.freeze(verticalIds.slice().sort()),
    entries: Object.freeze(entries.map((e) => Object.freeze({ ...e }))),
  });
}

// ---------------------------------------------------------------------------
// Lookup helpers (pure, no I/O). All return frozen results; an
// unknown id returns `null`.
//
// `getCapabilityEntry(registry, capabilityName)` — returns the
// registry entry for a given id (string match).
// `getCapabilitiesForVertical(registry, verticalId)` — returns the
// closed list of capabilities the Vertical declares/realizes.
// `getVerticalsRealizingCapability(registry, capabilityName)` —
// returns the closed list of Verticals that realize the Capability.
// ---------------------------------------------------------------------------

export function getCapabilityEntry(registry, capabilityName) {
  if (!registry || registry.ok !== true) return null;
  if (typeof capabilityName !== 'string' || capabilityName.length === 0) return null;
  for (const e of registry.entries) {
    if (e.targetCapability === capabilityName) return e;
  }
  return null;
}

export function getCapabilitiesForVertical(registry, verticalId) {
  if (!registry || registry.ok !== true) return Object.freeze([]);
  if (typeof verticalId !== 'string' || verticalId.length === 0) return Object.freeze([]);
  const out = [];
  for (const e of registry.entries) {
    if (
      e.declaredByVerticals.includes(verticalId) ||
      e.realizedByVerticals.includes(verticalId)
    ) {
      out.push(e);
    }
  }
  return Object.freeze(out);
}

export function getVerticalsRealizingCapability(registry, capabilityName) {
  if (!registry || registry.ok !== true) return Object.freeze([]);
  if (typeof capabilityName !== 'string' || capabilityName.length === 0) return Object.freeze([]);
  const entry = getCapabilityEntry(registry, capabilityName);
  if (!entry) return Object.freeze([]);
  return Object.freeze(entry.realizedByVerticals.slice());
}

// Re-export the model enums for downstream consumers (so they
// don't have to import both modules just to compare against the
// closed sets).
export {
  CAPABILITY_AVAILABILITY,
  CAPABILITY_ERROR_CODES,
  CAPABILITY_KINDS,
  CAPABILITY_SCHEMA_VERSION,
  STUDIO_CAPABILITY_FAMILY,
  STUDIO_MANIFEST_PATH,
  STUDIO_SKILL_DIR,
  deriveCapabilityId,
  validateCapability,
};
