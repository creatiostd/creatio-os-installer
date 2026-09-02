// W9 — tests/intake/derivedEvidenceIndex.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  emptyIndex,
  mergeSourceRecord,
  mergeObservation,
  mergeInterpretation,
  mergeAnnotation,
  rebuildIndex,
  validateIndexShape,
  DERIVED_EVIDENCE_INDEX_CONTRACT,
  DERIVED_EVIDENCE_INDEX_FILENAME,
} from '../../src/intake/derivedEvidenceIndex.js';
import { deriveSourceRecordId } from '../../platform-core/public/contracts/source-record.contract.js';
import { deriveObservationId } from '../../platform-core/public/contracts/evidence-observation.contract.js';
import { deriveInterpretationId } from '../../platform-core/public/contracts/interpretation.contract.js';
import { deriveAnnotationId } from '../../platform-core/public/contracts/annotation.contract.js';
import { validateSourceRecord } from '../../platform-core/public/contracts/source-record.contract.js';
import { validateEvidenceObservation } from '../../platform-core/public/contracts/evidence-observation.contract.js';
import { validateInterpretation } from '../../platform-core/public/contracts/interpretation.contract.js';
import { validateAnnotation } from '../../platform-core/public/contracts/annotation.contract.js';

const NOW = '2026-08-31T00:00:00.000Z';

test('DERIVED_EVIDENCE_INDEX_CONTRACT is pinned experimental', () => {
  assert.equal(DERIVED_EVIDENCE_INDEX_CONTRACT.id, 'derived.evidence-index');
  assert.match(DERIVED_EVIDENCE_INDEX_CONTRACT.version, /^0\.1\.0-experimental$/);
});

test('emptyIndex has expected shape and zero counts', () => {
  const idx = emptyIndex(NOW);
  assert.equal(idx.summary.counts.source_records, 0);
  assert.equal(idx.summary.counts.observations, 0);
  assert.equal(idx.summary.counts.interpretations, 0);
  assert.equal(idx.summary.counts.annotations, 0);
  assert.deepEqual(idx.annotations, []);
  assert.deepEqual(idx.by_annotation_id, {});
  assert.equal(idx.schema_version, 1);
  assert.equal(idx.contract.id, 'derived.evidence-index');
});

test('mergeSourceRecord is idempotent', () => {
  const sr = {
    source_record_id: deriveSourceRecordId('local-fs', 'r.md'),
    adapter_id: 'local-fs',
    source_ref: 'r.md',
    source_type: 'file',
    declared_at: NOW,
    record_version: 1,
    schema_version: 1,
  };
  const i1 = mergeSourceRecord(emptyIndex(NOW), sr);
  const i2 = mergeSourceRecord(i1, sr);
  assert.equal(i2.summary.counts.source_records, 1);
  assert.equal(i2.source_records.length, 1);
});

test('mergeObservation wires the observation into by_source_record_id', () => {
  const srId = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const obsId = deriveObservationId(srId, ci);
  const obs = {
    observation_id: obsId,
    source_record_id: srId,
    content_identity: ci,
    captured_at: NOW,
    schema_version: 1,
    record_version: 1,
  };
  const idx = mergeObservation(emptyIndex(NOW), obs);
  assert.equal(idx.summary.counts.observations, 1);
  assert.deepEqual(idx.by_source_record_id[srId], [obsId]);
  assert.deepEqual(idx.by_observation_id[obsId].interpretations, []);
});

test('mergeInterpretation wires interpretation into by_observation_id', () => {
  const srId = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const obsId = deriveObservationId(srId, ci);
  const intpId = deriveInterpretationId(obsId, '1.0.0');
  const intp = {
    interpretation_id: intpId,
    observation_id: obsId,
    interpretation_version: '1.0.0',
    recorded_at: NOW,
    schema_version: 1,
    record_version: 1,
  };
  // Apply observation first
  let idx = mergeObservation(emptyIndex(NOW), {
    observation_id: obsId,
    source_record_id: srId,
    content_identity: ci,
    captured_at: NOW,
    schema_version: 1,
    record_version: 1,
  });
  idx = mergeInterpretation(idx, intp);
  assert.equal(idx.summary.counts.interpretations, 1);
  assert.deepEqual(idx.by_observation_id[obsId].interpretations, [intpId]);
  assert.equal(idx.by_interpretation_id[intpId], intpId);
});

// Note: a future W10+ optimization could let mergeObservation
// carry over pending interpretation entries created before the
// observation. W9 keeps the current deterministic semantics: if
// interpretation is merged first, by_observation_id still wires it;
// if observation is merged first, the later interpretation
// creates the entry. Either way, rebuildIndex from disk in
// record-load order produces the same final state.
test('mergeInterpretation before observation: still surfaces in by_observation_id (forward-compat stub)', () => {
  const srId = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const obsId = deriveObservationId(srId, ci);
  const intpId = deriveInterpretationId(obsId, '1.0.0');
  let idx = emptyIndex(NOW);
  idx = mergeInterpretation(idx, {
    interpretation_id: intpId,
    observation_id: obsId,
    interpretation_version: '1.0.0',
    recorded_at: NOW,
    schema_version: 1,
    record_version: 1,
  });
  // Interpretation alone creates a by_observation_id entry.
  assert.deepEqual(idx.by_observation_id[obsId].interpretations, [intpId]);
});

test('merge* functions reject invalid ids', () => {
  const i = emptyIndex(NOW);
  assert.throws(() => mergeSourceRecord(i, { source_record_id: 'bad' }));
  assert.throws(() => mergeObservation(i, { observation_id: 'bad' }));
  assert.throws(() => mergeInterpretation(i, { interpretation_id: 'bad' }));
  assert.throws(() => mergeAnnotation(i, { annotation_id: 'bad' }));
});

test('mergeAnnotation is idempotent and wires by_annotation_id', () => {
  const srId = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const obsId = deriveObservationId(srId, ci);
  const annId = deriveAnnotationId('observation', obsId, 'human@example.com', { label: 'x' }, null);
  const ann = {
    annotation_id: annId,
    target_kind: 'observation',
    target_id: obsId,
    payload: { label: 'x' },
    author: 'human@example.com',
    created_at: NOW,
    schema_version: 1,
    record_version: 1,
  };
  let idx = emptyIndex(NOW);
  idx = mergeAnnotation(idx, ann);
  assert.equal(idx.summary.counts.annotations, 1);
  assert.equal(idx.annotations.length, 1);
  assert.equal(idx.by_annotation_id[annId], annId);
  // Idempotent: re-merging the same annotation does not double-count.
  idx = mergeAnnotation(idx, ann);
  assert.equal(idx.summary.counts.annotations, 1);
  assert.equal(idx.annotations.length, 1);
});

test('rebuildIndex walks records/evidence/ and rebuilds the index', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-os-idx-'));
  const recordsRoot = join(root, 'records', 'evidence');
  await mkdir(join(recordsRoot, 'source'), { recursive: true });
  await mkdir(join(recordsRoot, 'observations'), { recursive: true });
  await mkdir(join(recordsRoot, 'interpretations'), { recursive: true });

  const srId = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const obsId = deriveObservationId(srId, ci);
  const intpId = deriveInterpretationId(obsId, '1.0.0');

  await writeFile(join(recordsRoot, 'source', `${srId}.json`), JSON.stringify({
    source_record_id: srId, adapter_id: 'local-fs', source_ref: 'r.md', source_type: 'file', declared_at: NOW, record_version: 1, schema_version: 1,
  }));
  await writeFile(join(recordsRoot, 'observations', `${obsId}.json`), JSON.stringify({
    observation_id: obsId, source_record_id: srId, content_identity: ci, captured_at: NOW, schema_version: 1, record_version: 1,
  }));
  await writeFile(join(recordsRoot, 'interpretations', `${intpId}.json`), JSON.stringify({
    interpretation_id: intpId, observation_id: obsId, interpretation_version: '1.0.0', recorded_at: NOW, schema_version: 1, record_version: 1,
  }));

  const idx = await rebuildIndex({
    recordsRoot,
    now: NOW,
    validators: { sourceRecord: validateSourceRecord, observation: validateEvidenceObservation, interpretation: validateInterpretation },
  });
  assert.equal(validateIndexShape(idx).ok, true);
  assert.equal(idx.summary.counts.source_records, 1);
  assert.equal(idx.summary.counts.observations, 1);
  assert.equal(idx.summary.counts.interpretations, 1);
  assert.equal(idx.rebuilt_at, NOW);
});

test('rebuildIndex includes annotations from records/annotations/ and rebuilds by_annotation_id', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-os-idx-ann-'));
  const recordsRoot = join(root, 'records', 'evidence');
  const annotationsDir = join(root, 'records', 'annotations');
  await mkdir(join(recordsRoot, 'source'), { recursive: true });
  await mkdir(join(recordsRoot, 'observations'), { recursive: true });
  await mkdir(join(recordsRoot, 'interpretations'), { recursive: true });
  await mkdir(annotationsDir, { recursive: true });

  const srId = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const obsId = deriveObservationId(srId, ci);
  const intpId = deriveInterpretationId(obsId, '1.0.0');

  await writeFile(join(recordsRoot, 'source', `${srId}.json`), JSON.stringify({
    source_record_id: srId, adapter_id: 'local-fs', source_ref: 'r.md', source_type: 'file', declared_at: NOW, record_version: 1, schema_version: 1,
  }));
  await writeFile(join(recordsRoot, 'observations', `${obsId}.json`), JSON.stringify({
    observation_id: obsId, source_record_id: srId, content_identity: ci, captured_at: NOW, schema_version: 1, record_version: 1,
  }));
  await writeFile(join(recordsRoot, 'interpretations', `${intpId}.json`), JSON.stringify({
    interpretation_id: intpId, observation_id: obsId, interpretation_version: '1.0.0', recorded_at: NOW, schema_version: 1, record_version: 1,
  }));

  // Two distinct annotations: one on the observation, one on the
  // interpretation. Different author -> different id (verified by
  // derivation: distinct (target_kind, target_id, author, payload)).
  const obsAnnId = deriveAnnotationId('observation', obsId, 'human@example.com', { label: 'obs-note' }, null);
  const intpAnnId = deriveAnnotationId('interpretation', intpId, 'human@example.com', { label: 'intp-note' }, null);
  assert.notEqual(obsAnnId, intpAnnId);
  await writeFile(join(annotationsDir, `${obsAnnId}.json`), JSON.stringify({
    annotation_id: obsAnnId,
    target_kind: 'observation',
    target_id: obsId,
    payload: { label: 'obs-note' },
    author: 'human@example.com',
    created_at: NOW,
    schema_version: 1,
    record_version: 1,
  }));
  await writeFile(join(annotationsDir, `${intpAnnId}.json`), JSON.stringify({
    annotation_id: intpAnnId,
    target_kind: 'interpretation',
    target_id: intpId,
    payload: { label: 'intp-note' },
    author: 'human@example.com',
    created_at: NOW,
    schema_version: 1,
    record_version: 1,
  }));

  // Delete the index (simulate a full rebuild from disk) and rebuild.
  await mkdir(join(root, 'derived', 'evidence-index'), { recursive: true });

  const idx = await rebuildIndex({
    recordsRoot,
    now: NOW,
    validators: {
      sourceRecord: validateSourceRecord,
      observation: validateEvidenceObservation,
      interpretation: validateInterpretation,
      annotation: validateAnnotation,
    },
  });
  assert.equal(validateIndexShape(idx).ok, true);
  assert.equal(idx.summary.counts.source_records, 1);
  assert.equal(idx.summary.counts.observations, 1);
  assert.equal(idx.summary.counts.interpretations, 1);
  assert.equal(idx.summary.counts.annotations, 2);
  assert.equal(idx.annotations.length, 2);
  // by_annotation_id surfaces BOTH annotations.
  assert.equal(idx.by_annotation_id[obsAnnId], obsAnnId);
  assert.equal(idx.by_annotation_id[intpAnnId], intpAnnId);
  assert.equal(Object.keys(idx.by_annotation_id).length, 2);
});

test('rebuildIndex skips malformed annotation records but continues', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-os-idx-bad-ann-'));
  const recordsRoot = join(root, 'records', 'evidence');
  const annotationsDir = join(root, 'records', 'annotations');
  await mkdir(join(recordsRoot, 'source'), { recursive: true });
  await mkdir(join(recordsRoot, 'observations'), { recursive: true });
  await mkdir(annotationsDir, { recursive: true });

  const srId = deriveSourceRecordId('local-fs', 'r.md');
  const ci = 'sha256:' + 'a'.repeat(64);
  const obsId = deriveObservationId(srId, ci);
  // A valid observation/annotation pair, plus a malformed annotation
  // (no annotation_id, fails validateAnnotation).
  const goodAnnId = deriveAnnotationId('observation', obsId, 'human@example.com', { label: 'ok' }, null);
  await writeFile(join(recordsRoot, 'source', `${srId}.json`), JSON.stringify({
    source_record_id: srId, adapter_id: 'local-fs', source_ref: 'r.md', source_type: 'file', declared_at: NOW, record_version: 1, schema_version: 1,
  }));
  await writeFile(join(recordsRoot, 'observations', `${obsId}.json`), JSON.stringify({
    observation_id: obsId, source_record_id: srId, content_identity: ci, captured_at: NOW, schema_version: 1, record_version: 1,
  }));
  await writeFile(join(annotationsDir, `${goodAnnId}.json`), JSON.stringify({
    annotation_id: goodAnnId, target_kind: 'observation', target_id: obsId,
    payload: { label: 'ok' }, author: 'human@example.com', created_at: NOW,
    schema_version: 1, record_version: 1,
  }));
  // Malformed: missing required fields; validateAnnotation will reject.
  await writeFile(join(annotationsDir, 'malformed.json'), JSON.stringify({ annotation_id: 'malformed' }));

  const idx = await rebuildIndex({
    recordsRoot,
    now: NOW,
    validators: {
      sourceRecord: validateSourceRecord,
      observation: validateEvidenceObservation,
      interpretation: validateInterpretation,
      annotation: validateAnnotation,
    },
  });
  // The well-formed annotation is indexed; the malformed one is not.
  assert.equal(idx.summary.counts.annotations, 1);
  assert.equal(idx.by_annotation_id[goodAnnId], goodAnnId);
});

test('rebuildIndex skips invalid records but continues', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-os-idx-bad-'));
  const recordsRoot = join(root, 'records', 'evidence');
  await mkdir(join(recordsRoot, 'source'), { recursive: true });
  // A record that fails source-record validation (missing fields).
  await writeFile(join(recordsRoot, 'source', 'sr-bad.json'), JSON.stringify({ source_record_id: 'sr-bad' }));
  const idx = await rebuildIndex({
    recordsRoot,
    now: NOW,
    validators: { sourceRecord: validateSourceRecord, observation: validateEvidenceObservation, interpretation: validateInterpretation },
  });
  assert.equal(idx.summary.counts.source_records, 0);
});

test('validateIndexShape rejects non-conforming index', () => {
  const i = emptyIndex(NOW);
  assert.equal(validateIndexShape(i).ok, true);
  // Mutate contract id
  assert.equal(validateIndexShape({ ...i, contract: { id: 'other' } }).ok, false);
  // Missing summary.counts
  assert.equal(validateIndexShape({ ...i, summary: {} }).ok, false);
  // Non-object by_observation_id
  assert.equal(validateIndexShape({ ...i, by_observation_id: 'no' }).ok, false);
});

test('rebuildIndex rejects missing required arguments', async () => {
  await assert.rejects(async () => rebuildIndex({}, NOW, { sourceRecord: () => ({ ok: true }), observation: () => ({ ok: true }), interpretation: () => ({ ok: true }) }));
  await assert.rejects(async () => rebuildIndex({ recordsRoot: '/x' }, '', { sourceRecord: () => ({ ok: true }), observation: () => ({ ok: true }), interpretation: () => ({ ok: true }) }));
  await assert.rejects(async () => rebuildIndex({ recordsRoot: '/x' }, NOW, null));
});
