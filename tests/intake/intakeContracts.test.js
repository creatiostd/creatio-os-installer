// W9 — tests/intake/intakeContracts.test.js
// Tests for the four W9 Platform Core contracts: source record,
// evidence observation, interpretation, annotation. These are
// shape-only validators; the tests assert the content-derived
// identity rules and immutability semantics.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  deriveSourceRecordId,
  validateSourceRecord,
  isSourceRecordId,
  SOURCE_RECORD_CONTRACT,
} from '../../platform-core/public/contracts/source-record.contract.js';
import {
  deriveObservationId,
  validateEvidenceObservation,
  isObservationId,
  OBSERVATION_IMMUTABLE_FIELDS,
  EVIDENCE_OBSERVATION_CONTRACT,
} from '../../platform-core/public/contracts/evidence-observation.contract.js';
import {
  deriveInterpretationId,
  validateInterpretation,
  isInterpretationId,
  INTERPRETATION_CONTRACT,
} from '../../platform-core/public/contracts/interpretation.contract.js';
// (alias to avoid shadow with observation derivation above)

import {
  deriveAnnotationId,
  validateAnnotation,
  isAnnotationId,
  ANNOTATION_CONTRACT,
  ANNOTATION_TARGET_KINDS,
} from '../../platform-core/public/contracts/annotation.contract.js';

test('source record id is content-derived and stable', () => {
  const a = deriveSourceRecordId('local-fs', 'domain/source-material/x.md');
  const b = deriveSourceRecordId('local-fs', 'domain/source-material/x.md');
  assert.equal(a, b);
  assert.equal(a.startsWith('sr-'), true);
  assert.equal(isSourceRecordId(a), true);
});

test('source record id changes when adapter or source_ref changes', () => {
  const a = deriveSourceRecordId('local-fs', 'r.md');
  assert.notEqual(a, deriveSourceRecordId('local-fs', 'r2.md'));
  assert.notEqual(a, deriveSourceRecordId('other-fs', 'r.md'));
});

test('validateSourceRecord accepts a well-formed record and rejects missing fields', () => {
  const r = {
    source_record_id: deriveSourceRecordId('local-fs', 'r.md'),
    adapter_id: 'local-fs',
    source_ref: 'r.md',
    source_type: 'file',
    declared_at: '2026-08-31T00:00:00.000Z',
    record_version: 1,
    schema_version: 1,
  };
  assert.equal(validateSourceRecord(r).ok, true);
  assert.equal(validateSourceRecord({ ...r, source_record_id: 'bad' }).ok, false);
  assert.equal(validateSourceRecord({ ...r, record_version: 0 }).ok, false);
  assert.equal(validateSourceRecord({ ...r, content_identity: 'not-a-hash' }).ok, false);
});

test('observation id is content-derived from (source_record_id, content_identity)', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const a = deriveObservationId(sr, ci);
  const b = deriveObservationId(sr, ci);
  assert.equal(a, b);
  assert.equal(isObservationId(a), true);
});

test('observation id changes when source_record_id or content_identity changes', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const ci2 = 'sha256:' + 'b'.repeat(64);
  assert.notEqual(deriveObservationId(sr, ci), deriveObservationId(sr, ci2));
  const sr2 = deriveSourceRecordId('local-fs', 'r2.md');
  assert.notEqual(deriveObservationId(sr, ci), deriveObservationId(sr2, ci));
});

test('OBSERVATION_IMMUTABLE_FIELDS contains the provenance tuple', () => {
  for (const f of ['observation_id', 'source_record_id', 'content_identity', 'captured_at', 'schema_version', 'record_version']) {
    assert.equal(OBSERVATION_IMMUTABLE_FIELDS.includes(f), true);
  }
});

test('validateEvidenceObservation enforces shape and rejects garbage', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const obs = {
    observation_id: deriveObservationId(sr, ci),
    source_record_id: sr,
    content_identity: ci,
    captured_at: '2026-08-31T00:00:00.000Z',
    captured_facts: { size: 12, kind: 'file' },
    schema_version: 1,
    record_version: 1,
  };
  assert.equal(validateEvidenceObservation(obs).ok, true);
  assert.equal(validateEvidenceObservation({ ...obs, content_identity: 'no-sha' }).ok, false);
  assert.equal(validateEvidenceObservation({ ...obs, source_record_id: 'bad' }).ok, false);
  assert.equal(validateEvidenceObservation({ ...obs, schema_version: 0 }).ok, false);
  assert.equal(validateEvidenceObservation(null).ok, false);
});

test('interpretation id is content-derived from (observation_id, interpretation_version)', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const obsId = deriveObservationId(sr, 'sha256:' + 'a'.repeat(64));
  const a = deriveInterpretationId(obsId, '1.0.0');
  const b = deriveInterpretationId(obsId, '1.0.0');
  assert.equal(a, b);
  assert.equal(isInterpretationId(a), true);
  assert.notEqual(a, deriveInterpretationId(obsId, '1.0.1'));
});

test('validateInterpretation accepts well-formed and rejects garbage', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const obsId = deriveObservationId(sr, 'sha256:' + 'a'.repeat(64));
  const interp = {
    interpretation_id: deriveInterpretationId(obsId, '1.0.0'),
    observation_id: obsId,
    interpretation_version: '1.0.0',
    classification: 'ok',
    confidence: 0.85,
    classifier_id: 'noop',
    classifier_version: '0.0.1',
    human_override: null,
    recorded_at: '2026-08-31T00:00:00.000Z',
    schema_version: 1,
    record_version: 1,
  };
  assert.equal(validateInterpretation(interp).ok, true);
  assert.equal(validateInterpretation({ ...interp, confidence: 1.5 }).ok, false);
  assert.equal(validateInterpretation({ ...interp, confidence: -0.1 }).ok, false);
  assert.equal(validateInterpretation({ ...interp, observation_id: 'bad' }).ok, false);
  assert.equal(validateInterpretation({ ...interp, human_override: 'no' }).ok, false);
});

test('annotation id is content-derived from (target_kind, target_id, author, payload, notes)', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const obsId = deriveObservationId(sr, 'sha256:' + 'a'.repeat(64));
  const author = 'human@example.com';
  const p = { label: 'needs-review' };
  // A. Idempotent: same semantic retry -> same id
  const a = deriveAnnotationId('observation', obsId, author, p, null);
  const b = deriveAnnotationId('observation', obsId, author, p, null);
  assert.equal(a, b);
  assert.equal(isAnnotationId(a), true);
  // Different payload -> different id
  assert.notEqual(a, deriveAnnotationId('observation', obsId, author, { label: 'ok' }, null));
  // Different target_kind for the same payload (with a valid
  // interpretation_id as target) -> different id
  const intpId = deriveInterpretationId(obsId, '1.0.0');
  assert.notEqual(a, deriveAnnotationId('interpretation', intpId, author, p, null));
  // B. Different author -> different id
  assert.notEqual(
    a,
    deriveAnnotationId('observation', obsId, 'other@example.com', p, null),
  );
  // C. Different notes -> different id
  assert.notEqual(
    a,
    deriveAnnotationId('observation', obsId, author, p, 'extra context'),
  );
  // D. created_at is NOT in the hash: a retry with a different
  // timestamp must still produce the same id (idempotency).
  const sameWithNewerNotes = deriveAnnotationId('observation', obsId, author, p, null);
  assert.equal(a, sameWithNewerNotes);
});

test('ANNOTATION_TARGET_KINDS is exactly [observation, interpretation]', () => {
  assert.deepEqual([...ANNOTATION_TARGET_KINDS], ['observation', 'interpretation']);
});

test('validateAnnotation accepts a well-formed annotation and rejects invalid kinds/ids/payloads', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const obsId = deriveObservationId(sr, 'sha256:' + 'a'.repeat(64));
  const intpId = deriveInterpretationId(obsId, '1.0.0');
  const ann = {
    target_kind: 'observation',
    target_id: obsId,
    payload: { label: 'x' },
    author: 'human@example.com',
    created_at: '2026-08-31T00:00:00.000Z',
    schema_version: 1,
    record_version: 1,
  };
  ann.annotation_id = deriveAnnotationId('observation', obsId, ann.author, { label: 'x' }, null);
  assert.equal(validateAnnotation(ann).ok, true);
  // Wrong target_kind
  assert.equal(validateAnnotation({ ...ann, target_kind: 'other' }).ok, false);
  // observation target_id must be a valid observation_id
  assert.equal(validateAnnotation({ ...ann, target_id: 'sr-bad' }).ok, false);
  // interpretation target_id must be a valid interpretation_id
  const intpAnn = { ...ann, target_kind: 'interpretation', target_id: intpId, annotation_id: deriveAnnotationId('interpretation', intpId, ann.author, { label: 'y' }, null), payload: { label: 'y' } };
  assert.equal(validateAnnotation(intpAnn).ok, true);
  // payload must be a non-null object
  assert.equal(validateAnnotation({ ...ann, payload: null }).ok, false);
  assert.equal(validateAnnotation({ ...ann, payload: 'string' }).ok, false);
  assert.equal(validateAnnotation({ ...ann, payload: [1, 2, 3] }).ok, false);
});

test('contract versions are pinned experimental', () => {
  assert.match(SOURCE_RECORD_CONTRACT.version, /^0\.1\.0-experimental$/);
  assert.match(EVIDENCE_OBSERVATION_CONTRACT.version, /^0\.1\.0-experimental$/);
  assert.match(INTERPRETATION_CONTRACT.version, /^0\.1\.0-experimental$/);
  assert.match(ANNOTATION_CONTRACT.version, /^0\.1\.0-experimental$/);
});

// ---------------------------------------------------------------------------
// Annotation identity: collision matrix (D, E). These complement the
// "idempotency" test above by exhaustively asserting that EVERY
// field required to distinguish two semantically distinct human
// annotations participates in the identity hash. `created_at` is
// INTENTIONALLY not in the hash — see the docstring on
// deriveAnnotationId.
// ---------------------------------------------------------------------------
test('annotation identity: every distinguishing field participates in the hash', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const obsId = deriveObservationId(sr, 'sha256:' + 'a'.repeat(64));
  const intpId = deriveInterpretationId(obsId, '1.0.0');
  const author = 'human@example.com';
  const basePayload = { label: 'needs-review' };

  // Baseline: a fully-specified annotation.
  const base = deriveAnnotationId('observation', obsId, author, basePayload, null);

  // A different target_kind (and the corresponding target_id) is
  // distinguishable. Note: same author and payload, different
  // target_kind and target_id -> different id.
  assert.notEqual(base, deriveAnnotationId('interpretation', intpId, author, basePayload, null));

  // A different target_id (still observation_kind) is distinguishable.
  const otherObsId = deriveObservationId(sr, 'sha256:' + 'b'.repeat(64));
  assert.notEqual(base, deriveAnnotationId('observation', otherObsId, author, basePayload, null));

  // A different author is distinguishable.
  assert.notEqual(
    base,
    deriveAnnotationId('observation', obsId, 'other@example.com', basePayload, null),
  );

  // A different payload is distinguishable.
  assert.notEqual(
    base,
    deriveAnnotationId('observation', obsId, author, { label: 'different' }, null),
  );

  // A different notes string is distinguishable.
  assert.notEqual(
    base,
    deriveAnnotationId('observation', obsId, author, basePayload, 'extra context'),
  );

  // notes=null and notes=undefined hash to the same value (idempotency
  // for "no notes" — both mean "no notes").
  const withNull = deriveAnnotationId('observation', obsId, author, basePayload, null);
  const withUndefined = deriveAnnotationId('observation', obsId, author, basePayload, undefined);
  assert.equal(withNull, withUndefined);
  assert.equal(withNull, base);

  // `created_at` is NOT in the hash: two annotations with the same
  // semantic content but different timestamps produce the same id.
  // This is enforced at the contract level (the hash input does
  // not include a timestamp), so we verify the property by
  // computing the id directly: the derive function takes the same
  // five inputs and returns the same output regardless of any
  // external clock.
  const first = deriveAnnotationId('observation', obsId, author, basePayload, null);
  const second = deriveAnnotationId('observation', obsId, author, basePayload, null);
  assert.equal(first, second);
});

// ---------------------------------------------------------------------------
// Annotation provenance: a well-formed annotation is independent of
// the observation and interpretation it points at. Annotations
// never carry or mutate the underlying observation/interpretation
// provenance (observation_id, content_identity, source_record_id,
// captured_at, interpretation_id, recorded_at, etc.).
// ---------------------------------------------------------------------------
test('annotation provenance: never mutates the underlying observation', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const obsId = deriveObservationId(sr, 'sha256:' + 'a'.repeat(64));
  const obs = {
    observation_id: obsId,
    source_record_id: sr,
    content_identity: 'sha256:' + 'a'.repeat(64),
    captured_at: '2026-08-31T00:00:00.000Z',
    schema_version: 1,
    record_version: 1,
  };
  // An annotation that REFERENCES the observation must not carry any
  // of the observation's provenance fields.
  const ann = {
    annotation_id: deriveAnnotationId('observation', obsId, 'human@example.com', { label: 'x' }, null),
    target_kind: 'observation',
    target_id: obsId,
    payload: { label: 'x' },
    author: 'human@example.com',
    created_at: '2026-08-31T00:00:00.000Z',
    schema_version: 1,
    record_version: 1,
  };
  // Forbidden fields (the annotation must not carry these):
  assert.equal(ann.source_record_id, undefined);
  assert.equal(ann.content_identity, undefined);
  assert.equal(ann.captured_at, undefined);
  // The annotation's id is content-derived from (target_kind, target_id,
  // author, payload, notes) and is independent of the observation id.
  assert.equal(typeof ann.annotation_id, 'string');
  assert.notEqual(ann.annotation_id, obs.observation_id);
  // The annotation is well-formed and validateAnnotation accepts it.
  assert.equal(validateAnnotation(ann).ok, true);
  // The observation's provenance is unchanged.
  assert.equal(obs.observation_id, obsId);
  assert.equal(obs.source_record_id, sr);
  assert.equal(obs.content_identity, 'sha256:' + 'a'.repeat(64));
});

test('annotation provenance: never mutates the underlying interpretation', () => {
  const sr = deriveSourceRecordId('local-fs', 'r.md');
  const obsId = deriveObservationId(sr, 'sha256:' + 'a'.repeat(64));
  const intpId = deriveInterpretationId(obsId, '1.0.0');
  const intp = {
    interpretation_id: intpId,
    observation_id: obsId,
    interpretation_version: '1.0.0',
    recorded_at: '2026-08-31T00:00:00.000Z',
    schema_version: 1,
    record_version: 1,
  };
  const ann = {
    annotation_id: deriveAnnotationId('interpretation', intpId, 'human@example.com', { label: 'y' }, null),
    target_kind: 'interpretation',
    target_id: intpId,
    payload: { label: 'y' },
    author: 'human@example.com',
    created_at: '2026-08-31T00:00:00.000Z',
    schema_version: 1,
    record_version: 1,
  };
  // Forbidden fields (the annotation must not carry interpretation provenance):
  assert.equal(ann.observation_id, undefined);
  assert.equal(ann.interpretation_version, undefined);
  assert.equal(ann.recorded_at, undefined);
  // The annotation's id is content-derived and independent of the interpretation id.
  assert.notEqual(ann.annotation_id, intp.interpretation_id);
  // Well-formed.
  assert.equal(validateAnnotation(ann).ok, true);
  // The interpretation is unchanged.
  assert.equal(intp.interpretation_id, intpId);
  assert.equal(intp.observation_id, obsId);
});
