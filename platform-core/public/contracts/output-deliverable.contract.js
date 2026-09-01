// W4 — Platform Core / Public / Contracts / Output Deliverable
// ============================================================================
// Generic contract for a "produced artifact" — a unit of output emitted
// by some workflow. The contract is intentionally generic so it can
// represent any kind of deliverable without naming the deliverable's
// domain.
//
// W4 contract:
//   - id: opaque deliverable identifier
//   - type: opaque deliverable type identifier (e.g. "content-piece",
//           "design-asset", "report"). The interpreter (Studio,
//           vertical) defines what type values are valid.
//   - version: integer >= 1
//   - state: one of LIFECYCLE_STATES (draft/proposed/approved/archived).
//            W4 keeps the persisted field name `state` and does NOT
//            rename it to `lifecycle`.
//   - created_at: ISO-8601 timestamp string
//   - instance_ref: opaque reference to the run that produced this
//                   deliverable
//   - build_ref: opaque content-addressed reference to the build
//                (e.g. "sha256:<64hex>")
//   - payload_ref: opaque reference to the deliverable's payload
//                  (e.g. file path, registry id, URL — Core doesn't care)
//   - references: opaque map of named references (theme, pillar,
//                 objective, brief, channel, format, asset, ...).
//                 The names and meanings are owned by the interpreter.
//   - assets: list of opaque asset references
//   - metadata: arbitrary extension surface
//
// W4 does NOT know:
//   - what "content-piece" or "post" or "creative brief" means
//   - which channels (instagram, linkedin, ...) exist
//   - which formats (reel, carousel, ...) exist
//   - what the deliverable's content is for
//   - what themes/pillars/objectives are

import {
  isValidLifecycleState,
  LIFECYCLE_STATES,
} from '../types/lifecycle.js';
import { isContentAddress } from '../types/identity.js';
import { isOpaqueRef } from '../types/approval-gate.js';

export const OUTPUT_DELIVERABLE_CONTRACT = Object.freeze({
  id: 'output-deliverable.contract',
  version: '0.1.0-experimental',
  description:
    'Generic contract for a produced artifact. Domain-agnostic. ' +
    'Interprets the persisted `state` field as a value from the ' +
    'lifecycle primitive (draft/proposed/approved/archived).',
});

export const OUTPUT_DELIVERABLE_REQUIRED_FIELDS = Object.freeze([
  'id',
  'type',
  'version',
  'state',
  'created_at',
  'payload_ref',
]);

export const OUTPUT_DELIVERABLE_OPTIONAL_FIELDS = Object.freeze([
  'instance_ref',
  'build_ref',
  'references',
  'assets',
  'metadata',
  'supersedes',
]);

export function validateOutputDeliverable(deliverable) {
  if (!deliverable || typeof deliverable !== 'object') {
    return { ok: false, reason: 'deliverable must be an object' };
  }
  for (const field of OUTPUT_DELIVERABLE_REQUIRED_FIELDS) {
    if (!(field in deliverable)) {
      return { ok: false, reason: `missing required field: ${field}` };
    }
  }
  if (!isOpaqueRef(deliverable.id)) {
    return { ok: false, reason: 'id must be a non-empty string' };
  }
  if (!isOpaqueRef(deliverable.type)) {
    return { ok: false, reason: 'type must be a non-empty string' };
  }
  if (!Number.isInteger(deliverable.version) || deliverable.version < 1) {
    return { ok: false, reason: 'version must be an integer >= 1' };
  }
  if (!isValidLifecycleState(deliverable.state)) {
    return {
      ok: false,
      reason: `state must be one of: ${LIFECYCLE_STATES.join(', ')}`,
    };
  }
  if (typeof deliverable.created_at !== 'string' || deliverable.created_at.length === 0) {
    return { ok: false, reason: 'created_at must be a non-empty string' };
  }
  if (!isOpaqueRef(deliverable.payload_ref)) {
    return { ok: false, reason: 'payload_ref must be a non-empty string' };
  }
  if (deliverable.instance_ref !== undefined && !isOpaqueRef(deliverable.instance_ref)) {
    return { ok: false, reason: 'instance_ref must be a non-empty string when present' };
  }
  if (deliverable.build_ref !== undefined && !isContentAddress(deliverable.build_ref)) {
    { return { ok: false, reason: 'build_ref must be a content address (sha256:<64hex>) when present' }; }
  }
  if (deliverable.references !== undefined) {
    if (typeof deliverable.references !== 'object' || deliverable.references === null) {
      return { ok: false, reason: 'references must be an object when present' };
    }
    for (const [k, v] of Object.entries(deliverable.references)) {
      if (!isOpaqueRef(k) || !isOpaqueRef(v)) {
        return { ok: false, reason: 'each reference key and value must be a non-empty string' };
      }
    }
  }
  if (deliverable.assets !== undefined) {
    if (!Array.isArray(deliverable.assets)) {
      return { ok: false, reason: 'assets must be an array when present' };
    }
    for (const a of deliverable.assets) {
      if (!isOpaqueRef(a)) {
        return { ok: false, reason: 'each asset must be a non-empty string' };
      }
    }
  }
  if (deliverable.metadata !== undefined) {
    if (typeof deliverable.metadata !== 'object' || deliverable.metadata === null) {
      return { ok: false, reason: 'metadata must be an object when present' };
    }
  }
  return { ok: true };
}
