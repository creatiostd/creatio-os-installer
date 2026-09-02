// W9 — Platform Core / Public / Contracts / Annotation
// ============================================================================
// Generic contract describing a "human annotation" — an additive,
// human- or policy-authored note/label attached to an evidence
// observation or interpretation. Annotations are SEPARATE from the
// observation/interpretation: they MUST NOT mutate the underlying
// observation's provenance fields (observation_id, content_identity,
// source_record_id, captured_at).
//
// W9 deliberately separates annotations from interpretations:
//   - interpretation: produced by a classifier (or a human review
//                     step). Versioned. Lives in
//                     records/evidence/interpretations/.
//   - annotation:     additive human note/label. Not versioned in the
//                     same sense. Lives in records/annotations/.
//
// W9 does NOT implement approval/canonical promotion. That belongs
// to W10 Governance. An annotation may RECORD a human override (in
// an interpretation) but does not DECIDE canonical truth.
//
// Concepts exposed:
//   - annotation_id: opaque id, content-derived from
//                     (target_kind, target_id, payload_hash). Same
//                     target + same payload -> same id.
//   - target_kind: "observation" | "interpretation"
//   - target_id: the observation_id or interpretation_id
//   - payload: arbitrary object with the annotation body. Core does
//              not interpret its fields.
//   - author: opaque string identifying the author (user id,
//             policy, automation name). Core does not validate
//             authorship provenance.
//   - created_at: ISO-8601 timestamp string
//   - schema_version, record_version: contract/record versions

import { isOpaqueRef } from '../types/approval-gate.js';
import { isObservationId } from './evidence-observation.contract.js';
import { isInterpretationId } from './interpretation.contract.js';
import { contentAddress } from '../types/identity.js';

export const ANNOTATION_CONTRACT = Object.freeze({
  id: 'annotation.contract',
  version: '0.1.0-experimental',
  description:
    'Generic contract describing an additive human/policy annotation. ' +
    'Core validates SHAPE only. Annotations never mutate the underlying ' +
    'observation or interpretation provenance.',
});

export const ANNOTATION_TARGET_KINDS = Object.freeze(['observation', 'interpretation']);

export const ANNOTATION_REQUIRED_FIELDS = Object.freeze([
  'annotation_id',
  'target_kind',
  'target_id',
  'payload',
  'author',
  'created_at',
  'schema_version',
  'record_version',
]);

export const ANNOTATION_OPTIONAL_FIELDS = Object.freeze([
  'notes',
]);

export const ANNOTATION_ID_PATTERN = /^ann-[A-Za-z0-9_.:-]{1,240}$/;

export function isAnnotationId(value) {
  return typeof value === 'string' && ANNOTATION_ID_PATTERN.test(value);
}

// ---------------------------------------------------------------------------
// deriveAnnotationId — deterministic annotation identity from
// (target_kind, target_id, author, payload, notes). All immutable
// semantic content that distinguishes one human annotation from
// another participates in the identity hash:
//
//   - target_kind / target_id: the same payload on a different
//     target is a different annotation (preserves identity across
//     the target surface).
//   - author: the same payload from a different author is a
//     different annotation (different human voice).
//   - payload: arbitrary structured body; canonicalized for stable
//     hashing regardless of key order.
//   - notes: free-form human notes; canonicalized. `null` is hashed
//     the same way as `undefined`.
//
// `created_at` is INTENTIONALLY EXCLUDED from the hash so a retry of
// the same semantic annotation produces the same id (idempotency
// invariant). W10 governance may layer audit metadata on top of an
// existing annotation without changing its id.
//
// This makes repeat annotations idempotent (no double-record) while
// still distinguishing different human voices and different
// annotation bodies.
// ---------------------------------------------------------------------------
function canonicalize(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(value[k])).join(',') + '}';
}

export function deriveAnnotationId(targetKind, targetId, author, payload, notes) {
  if (!ANNOTATION_TARGET_KINDS.includes(targetKind)) {
    throw new Error('deriveAnnotationId: targetKind must be "observation" or "interpretation"');
  }
  if (targetKind === 'observation' && !isObservationId(targetId)) {
    throw new Error('deriveAnnotationId: targetId must be a valid observation_id when target_kind=observation');
  }
  if (targetKind === 'interpretation' && !isInterpretationId(targetId)) {
    throw new Error('deriveAnnotationId: targetId must be a valid interpretation_id when target_kind=interpretation');
  }
  if (payload == null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('deriveAnnotationId: payload must be a non-null object');
  }
  if (!isOpaqueRef(author)) {
    throw new Error('deriveAnnotationId: author must be a non-empty string');
  }
  if (notes !== null && notes !== undefined && typeof notes !== 'string') {
    throw new Error('deriveAnnotationId: notes must be a string, null, or undefined');
  }
  // The hash binds (targetKind, targetId, author, payload, notes)
  // so that two semantically distinct human annotations (different
  // author, different notes, different payload, OR different target)
  // produce distinct ids. `created_at` is intentionally NOT in the
  // hash so a retry of the same semantic annotation produces the
  // same id (idempotency invariant).
  const notesForHash = notes == null ? null : notes;
  const hash = contentAddress(
    `${targetKind} ${targetId} ${author} ${canonicalize(payload)} ${canonicalize(notesForHash)}`,
  );
  return `ann-${hash.slice('sha256:'.length)}`;
}

export function validateAnnotation(ann) {
  if (!ann || typeof ann !== 'object') {
    return { ok: false, reason: 'annotation must be an object' };
  }
  if (!isAnnotationId(ann.annotation_id)) {
    return { ok: false, reason: 'annotation_id must match ann-<opaque>' };
  }
  if (!ANNOTATION_TARGET_KINDS.includes(ann.target_kind)) {
    return { ok: false, reason: 'target_kind must be "observation" or "interpretation"' };
  }
  if (ann.target_kind === 'observation' && !isObservationId(ann.target_id)) {
    return { ok: false, reason: 'target_id must be a valid observation_id when target_kind=observation' };
  }
  if (ann.target_kind === 'interpretation' && !isInterpretationId(ann.target_id)) {
    return { ok: false, reason: 'target_id must be a valid interpretation_id when target_kind=interpretation' };
  }
  if (ann.payload == null || typeof ann.payload !== 'object' || Array.isArray(ann.payload)) {
    return { ok: false, reason: 'payload must be a non-null object' };
  }
  if (!isOpaqueRef(ann.author)) {
    return { ok: false, reason: 'author must be a non-empty string' };
  }
  if (typeof ann.created_at !== 'string' || ann.created_at.length === 0) {
    return { ok: false, reason: 'created_at must be a non-empty string' };
  }
  if (!Number.isInteger(ann.schema_version) || ann.schema_version < 1) {
    return { ok: false, reason: 'schema_version must be an integer >= 1' };
  }
  if (!Number.isInteger(ann.record_version) || ann.record_version < 1) {
    return { ok: false, reason: 'record_version must be an integer >= 1' };
  }
  return { ok: true };
}
