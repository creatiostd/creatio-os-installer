// ============================================================================
// Repository Source Contract — Creatio OS Platform Core
// ============================================================================
// Deterministic validation of repository-source definitions read from
// resources/creatio-core/registries/repository-sources.yaml (or equivalent).
// No I/O inside validation (pure function). Reuse patterns from
// src/intake/sourceDeclaration.js (contract structure) and
// platform-core/public/contracts/source-record.contract.js (identity checks).
//
// INTEGRATION MODES ALLOWED (must match exactly):
//   reference-only | adapter | vendored | extracted-pattern | native-reimplementation
//
// REJECTED (validation will return { ok: false, reason: ... }):
//   - missing required identity (id, name, sourceType, upstreamUrl, integrationMode, targetLayer)
//   - unsafe localMaterializationPath (contains .. traversal above registry root, empty, absolute, or non-string)
//   - malformed source definition (non-object, missing provenance)
//   - unsupported integration mode
//   - duplicate id (when validated in batch)
//
// CONSTRAINTS (binding):
//   - provenance must contain observed_at (non-empty string) and observer (non-empty string)
//   - evidence_ref required but may be null only when source is disabled (enabled: false) and mode = reference-only
//   - upstreamUrl must be a non-empty string (no validation of reachability — registry is declaration, not fetch)
//
// Where this belongs: Platform Core contracts live under
// platform-core/public/contracts/ (see existing contracts/ directory).

const ALLOWED_INTEGRATION_MODES = Object.freeze([
  'reference-only',
  'adapter',
  'vendored',
  'extracted-pattern',
  'native-reimplementation',
]);

const ALLOWED_SOURCE_TYPES = Object.freeze(['framework', 'library', 'reference', 'template']);
const ALLOWED_TARGET_LAYERS = Object.freeze(['core', 'studio', 'vertical']);

function isNonEmptyString(v) {
  return typeof v === 'string' && v.length > 0;
}

function isSafePath(p) {
  if (typeof p !== 'string' || p.length === 0) return false;
  // Reject absolute paths
  if (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p)) return false;
  // Reject traversal attempts that can reach above root
  const normalized = p.split(/[\\/]/).filter(Boolean);
  // Any '..' is traversal above relative root — reject regardless of position
  if (normalized.includes('..')) return false;
  // Only allow relative segments with alphanumeric / dot / underscore / dash / slash
  return normalized.every(seg => /^[A-Za-z0-9_.-]+$/.test(seg));
}

export const REPOSITORY_SOURCE_CONTRACT = Object.freeze({
  id: 'repository-source',
  version: '0.1.0-experimental',
  description:
    'Canonical registry definition for an external repository / framework source in Creatio OS.',
  requiredFields: [
    'id', 'name', 'sourceType', 'upstreamUrl', 'integrationMode', 'targetLayer',
  ],
  integrationModes: ALLOWED_INTEGRATION_MODES,
  sourceTypes: ALLOWED_SOURCE_TYPES,
  targetLayers: ALLOWED_TARGET_LAYERS,
});

export function validateRepositorySource(entry, opts = {}) {
  // opts.allowDisabledEvidenceRef: allow evidence_ref null when enabled === false
  if (entry == null || typeof entry !== 'object' || Array.isArray(entry)) {
    return { ok: false, reason: 'entry must be an object' };
  }

  // Required identity
  if (!isNonEmptyString(entry.id)) {
    return { ok: false, reason: 'missing required id' };
  }
  if (!isNonEmptyString(entry.name)) {
    return { ok: false, reason: 'missing required name' };
  }
  if (!ALLOWED_SOURCE_TYPES.includes(entry.sourceType)) {
    return { ok: false, reason: `unsupported sourceType: ${entry.sourceType}` };
  }
  if (!isNonEmptyString(entry.upstreamUrl)) {
    return { ok: false, reason: 'missing required upstreamUrl' };
  }

  // Integration mode (must be allowed, not just non-empty)
  if (!ALLOWED_INTEGRATION_MODES.includes(entry.integrationMode)) {
    return { ok: false, reason: `unsupported integrationMode: ${entry.integrationMode}` };
  }

  // Target layer
  if (!ALLOWED_TARGET_LAYERS.includes(entry.targetLayer)) {
    return { ok: false, reason: `unsupported targetLayer: ${entry.targetLayer}` };
  }

  // Path traversal / unsafe local path
  if (entry.localMaterializationPath != null) {
    if (!isSafePath(entry.localMaterializationPath)) {
      return { ok: false, reason: 'unsafe localMaterializationPath (traversal or invalid format)' };
    }
  }

  // Provenance must exist with required fields
  if (entry.provenance == null || typeof entry.provenance !== 'object' || Array.isArray(entry.provenance)) {
    return { ok: false, reason: 'missing provenance block' };
  }
  if (!isNonEmptyString(entry.provenance.observed_at)) {
    return { ok: false, reason: 'provenance.observed_at required' };
  }
  if (!isNonEmptyString(entry.provenance.observer)) {
    return { ok: false, reason: 'provenance.observer required' };
  }
  // evidence_ref required; may be null only when disabled + reference-only
  const ev = entry.provenance.evidence_ref;
  const disabled = entry.enabled === false;
  const refOnly = entry.integrationMode === 'reference-only';
  if (ev === null || ev === undefined) {
    if (disabled && refOnly) {
      // permitted
    } else {
      return { ok: false, reason: 'provenance.evidence_ref required (null only when disabled + reference-only)' };
    }
  } else if (!isNonEmptyString(ev)) {
    return { ok: false, reason: 'provenance.evidence_ref must be non-empty string when present' };
  }

  // Duplicate id check only when batch is passed (opts.idsSeen); caller handles batching
  if (opts.idsSeen != null && opts.idsSeen.has(entry.id)) {
    return { ok: false, reason: `duplicate id: ${entry.id}` };
  }

  return { ok: true, entry };
}

export function validateRepositorySourceBatch(entries) {
  if (!Array.isArray(entries)) {
    return { ok: false, reason: 'batch must be an array', results: [] };
  }
  const idsSeen = new Set();
  const results = [];
  for (const entry of entries) {
    const r = validateRepositorySource(entry, { idsSeen });
    if (r.ok) {
      idsSeen.add(entry.id);
      results.push({ ok: true, entry: entry.id });
    } else {
      results.push({ ok: false, id: entry?.id ?? null, reason: r.reason });
    }
  }
  const failures = results.filter(r => !r.ok);
  return {
    ok: failures.length === 0,
    total: entries.length,
    passed: results.filter(r => r.ok).length,
    failed: failures.length,
    failures,
    results,
  };
}
