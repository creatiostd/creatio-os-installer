// W4 — Platform Core / Internal / Registry / In-Memory Registry
// ============================================================================
// Minimal in-memory implementation of the generic vertical-registry
// interface. Lives under `platform-core/internal/` because it is part
// of Core's own implementation, not part of Core's PUBLIC surface.
//
// This is a generic, dictionary-backed implementation. It does NOT
// scan the filesystem, talk to OpenSquad, or know anything about
// how verticals are physically installed. Callers feed it manifests
// via `register(manifest)`.
//
// W4 does NOT know:
//   - what "monthly-content-planning" or any other specific vertical is
//   - where manifests are stored on disk
//   - that verticals come from a squad/ squad engine
//
// Semantics of compatibility(): the requirement is opaque. The
// implementation matches a requirement string against the manifest's
// `compatibility` list using a simple substring match. Real Core
// implementations will use semver/constraint matchers, but W4 stays
// minimal and explicit about the limitation.

import { validateVerticalManifest } from '../../public/contracts/vertical-manifest.contract.js';
import {
  validateRegistryObject,
  validateListResult,
  validateCompatibilityResult,
} from '../../public/interfaces/vertical-registry.js';

export class InMemoryVerticalRegistry {
  constructor() {
    this._byId = new Map();
  }

  register(manifest) {
    const result = validateVerticalManifest(manifest);
    if (!result.ok) {
      throw new Error(`InMemoryVerticalRegistry.register: ${result.reason}`);
    }
    this._byId.set(manifest.vertical_id, manifest);
  }

  unregister(verticalId) {
    this._byId.delete(verticalId);
  }

  list() {
    return Array.from(this._byId.keys());
  }

  lookup(verticalId) {
    return this._byId.get(verticalId) ?? null;
  }

  compatibility(verticalId, requirement) {
    const manifest = this._byId.get(verticalId);
    if (!manifest) {
      return { satisfied: false, detail: `vertical not found: ${verticalId}` };
    }
    if (typeof requirement !== 'string' || requirement.length === 0) {
      return { satisfied: false, detail: 'requirement must be a non-empty string' };
    }
    // Minimal opaque matching: substring match against any entry in
    // the manifest's compatibility list. W4 stays explicit that this
    // is a placeholder for a richer constraint matcher.
    const matched = manifest.compatibility.some((entry) => entry.includes(requirement));
    return matched
      ? { satisfied: true }
      : { satisfied: false, detail: `no compatibility entry matched: ${requirement}` };
  }

  resolveCapability(capability) {
    const out = [];
    for (const manifest of this._byId.values()) {
      if (Array.isArray(manifest.capabilities) && manifest.capabilities.includes(capability)) {
        out.push(manifest.vertical_id);
      }
    }
    return out;
  }
}

export function createInMemoryVerticalRegistry(initialManifests = []) {
  const reg = new InMemoryVerticalRegistry();
  for (const m of initialManifests) {
    reg.register(m);
  }
  return reg;
}

export function selfCheckInMemoryVerticalRegistry(registry) {
  const v = validateRegistryObject(registry);
  if (!v.ok) return v;
  const l = validateListResult(registry.list());
  if (!l.ok) return l;
  for (const id of registry.list()) {
    const lookup = registry.lookup(id);
    if (!lookup) return { ok: false, reason: `lookup(${id}) returned null` };
    const compat = registry.compatibility(id, 'core:>=0.1.0');
    const cv = validateCompatibilityResult(compat);
    if (!cv.ok) return { ok: false, reason: `compatibility(${id}) invalid: ${cv.reason}` };
  }
  return { ok: true };
}
