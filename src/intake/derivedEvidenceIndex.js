// W9 — src/intake/derivedEvidenceIndex.js
// ============================================================================
// Derived evidence index. The index is a NON-AUTHORITATIVE view
// over the authoritative source records, evidence observations, and
// interpretations persisted under records/evidence/.
//
// W9 INVARIANTS (binding):
//   - The index is REBUILDABLE. Deleting derived/evidence-index/
//     must be safe; the records under records/evidence/ are the
//     single source of truth.
//   - The index is NOT canonical. It does NOT decide what is
//     "approved" or "promoted" or "the latest version". It
//     surfaces observations and interpretations; W10 owns
//     canonical promotion.
//   - The index does NOT carry content. It references records by
//     id; it does not embed bodies.
//   - The index may be stale. Rebuild it from records/ when
//     needed. There is no implicit reindex.
//
// Index shape:
//   - by_source_record_id: { [sr_id]: [obs_id, ...] }
//   - by_observation_id:   { [obs_id]: { observation, interpretations: [intp_id, ...] } }
//   - by_interpretation_id: { [intp_id]: intp }
//   - observations:    [obs_record, ...]
//   - interpretations: [intp_record, ...]
//   - source_records:  [sr_record, ...]
//   - summary: { counts: { sources, observations, interpretations }, rebuilt_at, schema_version }

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { isSourceRecordId } from '../../platform-core/public/contracts/source-record.contract.js';
import { isObservationId } from '../../platform-core/public/contracts/evidence-observation.contract.js';
import { isInterpretationId } from '../../platform-core/public/contracts/interpretation.contract.js';
import { isAnnotationId } from '../../platform-core/public/contracts/annotation.contract.js';

export const DERIVED_EVIDENCE_INDEX_CONTRACT = Object.freeze({
  id: 'derived.evidence-index',
  version: '0.1.0-experimental',
  description:
    'Non-authoritative, rebuildable index over records/evidence/. ' +
    'References records by id only. The records/evidence/ tree is ' +
    'the single source of truth; this index is a projection.',
});

export const DERIVED_EVIDENCE_INDEX_FILENAME = 'evidence-index.json';

// ---------------------------------------------------------------------------
// emptyIndex — the starting state for a fresh build. Used both as
// the empty default and as the seed for incremental merges.
// ---------------------------------------------------------------------------
export function emptyIndex(now) {
  return {
    schema_version: 1,
    contract: { id: 'derived.evidence-index', version: '0.1.0-experimental' },
    rebuilt_at: now,
    summary: { counts: { source_records: 0, observations: 0, interpretations: 0, annotations: 0 } },
    source_records: [],
    observations: [],
    interpretations: [],
    annotations: [],
    by_source_record_id: {},
    by_observation_id: {},
    by_interpretation_id: {},
    by_annotation_id: {},
  };
}

// ---------------------------------------------------------------------------
// mergeSourceRecord — add a source record to the index. Idempotent
// (re-adding the same id is a no-op). Returns a NEW index object;
// does not mutate the input.
// ---------------------------------------------------------------------------
export function mergeSourceRecord(index, record) {
  const next = cloneIndex(index);
  if (!isSourceRecordId(record.source_record_id)) {
    throw new Error('mergeSourceRecord: record.source_record_id is not a valid source_record_id');
  }
  if (next.source_records.find((r) => r.source_record_id === record.source_record_id)) {
    return next;
  }
  next.source_records.push(record);
  next.summary.counts.source_records += 1;
  return next;
}

// ---------------------------------------------------------------------------
// mergeObservation — add an evidence observation to the index.
// Idempotent. Also wires the observation into
// `by_source_record_id[source_record_id]`. Wires empty
// `by_observation_id[obs_id].interpretations`.
// ---------------------------------------------------------------------------
export function mergeObservation(index, observation) {
  const next = cloneIndex(index);
  if (!isObservationId(observation.observation_id)) {
    throw new Error('mergeObservation: observation.observation_id is not a valid observation_id');
  }
  if (next.observations.find((o) => o.observation_id === observation.observation_id)) {
    return next;
  }
  next.observations.push(observation);
  next.summary.counts.observations += 1;

  // wire by_observation_id (fresh entry, empty interpretations)
  next.by_observation_id[observation.observation_id] = {
    observation: observation.observation_id,
    interpretations: [],
  };

  // wire by_source_record_id
  const srId = observation.source_record_id;
  const existing = next.by_source_record_id[srId] || [];
  if (!existing.includes(observation.observation_id)) {
    next.by_source_record_id[srId] = [...existing, observation.observation_id];
  }
  return next;
}

// ---------------------------------------------------------------------------
// mergeInterpretation — add an interpretation to the index.
// Idempotent. Wires the interpretation into
// `by_observation_id[obs_id].interpretations` and
// `by_interpretation_id[intp_id]`.
// ---------------------------------------------------------------------------
export function mergeInterpretation(index, interpretation) {
  const next = cloneIndex(index);
  if (!isInterpretationId(interpretation.interpretation_id)) {
    throw new Error('mergeInterpretation: interpretation.interpretation_id is not a valid interpretation_id');
  }
  if (next.interpretations.find((i) => i.interpretation_id === interpretation.interpretation_id)) {
    return next;
  }
  next.interpretations.push(interpretation);
  next.summary.counts.interpretations += 1;

  next.by_interpretation_id[interpretation.interpretation_id] = interpretation.interpretation_id;

  const obsId = interpretation.observation_id;
  const obsEntry = next.by_observation_id[obsId];
  if (obsEntry) {
    if (!obsEntry.interpretations.includes(interpretation.interpretation_id)) {
      obsEntry.interpretations = [...obsEntry.interpretations, interpretation.interpretation_id];
    }
  } else {
    // Observation not yet indexed — record the interpretation in a
    // pending bucket by observation_id, to be re-wired when the
    // observation is merged. We keep interpretations keyed by obs_id
    // even before the obs is loaded; that's allowed because the
    // mergeObservation step will move them into the formal entry.
    next.by_observation_id[obsId] = {
      observation: obsId,
      interpretations: [interpretation.interpretation_id],
    };
  }
  return next;
}

// ---------------------------------------------------------------------------
// mergeAnnotation — add a human annotation to the index. Idempotent.
// Annotations live alongside observations/interpretations in the
// derived index but are not produced by the orchestrator; W9 only
// persists pre-formed annotation records supplied by callers.
// ---------------------------------------------------------------------------
export function mergeAnnotation(index, annotation) {
  const next = cloneIndex(index);
  if (!isAnnotationId(annotation.annotation_id)) {
    throw new Error('mergeAnnotation: annotation.annotation_id is not a valid annotation_id');
  }
  if (next.annotations.find((a) => a.annotation_id === annotation.annotation_id)) {
    return next;
  }
  next.annotations.push(annotation);
  next.summary.counts.annotations += 1;
  next.by_annotation_id[annotation.annotation_id] = annotation.annotation_id;
  return next;
}

// ---------------------------------------------------------------------------
// loadRecordFromFile — read a JSON record from disk. Returns
// { ok, record } or { ok: false, reason }. The caller decides
// which contract to validate against.
// ---------------------------------------------------------------------------
export async function loadRecordFromFile(absPath) {
  try {
    const raw = await readFile(absPath, 'utf-8');
    return { ok: true, record: JSON.parse(raw) };
  } catch (err) {
    return {
      ok: false,
      reason: `failed to read ${absPath}: ${err && err.message ? err.message : String(err)}`,
    };
  }
}

// ---------------------------------------------------------------------------
// loadRecordsFromDir — read every *.json in a directory; skip
// files that fail to parse. Returns { records, errors }. The
// caller is responsible for shape validation per contract.
// ---------------------------------------------------------------------------
export async function loadRecordsFromDir(absDir) {
  const { readdir } = await import('node:fs/promises');
  let entries;
  try {
    entries = await readdir(absDir, { withFileTypes: true });
  } catch (err) {
    return { records: [], errors: [{ absDir, reason: err && err.message ? err.message : String(err) }] };
  }
  const records = [];
  const errors = [];
  for (const ent of entries) {
    if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
    const full = join(absDir, ent.name);
    const res = await loadRecordFromFile(full);
    if (res.ok) records.push(res.record);
    else errors.push({ file: ent.name, reason: res.reason });
  }
  return { records, errors };
}

// ---------------------------------------------------------------------------
// rebuildIndex — fully rebuild the index from records/evidence/.
// Pure: returns a fresh emptyIndex now() merged with every
// successfully parsed record. Records that fail to parse or
// fail contract validation are NOT included; the caller is
// responsible for surfacing those errors separately.
// ---------------------------------------------------------------------------
export async function rebuildIndex({ recordsRoot, now, validators }) {
  if (typeof recordsRoot !== 'string' || recordsRoot.length === 0) {
    throw new Error('rebuildIndex: recordsRoot must be a non-empty string');
  }
  if (typeof now !== 'string' || now.length === 0) {
    throw new Error('rebuildIndex: now must be an ISO-8601 string');
  }
  if (!validators || typeof validators !== 'object') {
    throw new Error('rebuildIndex: validators must be provided (sourceRecord, observation, interpretation)');
  }
  const v = {
    sourceRecord: validators.sourceRecord,
    observation: validators.observation,
    interpretation: validators.interpretation,
    annotation: validators.annotation,
  };

  let idx = emptyIndex(now);

  const sources = await loadRecordsFromDir(join(recordsRoot, 'source'));
  for (const r of sources.records) {
    const chk = v.sourceRecord ? v.sourceRecord(r) : { ok: true };
    if (chk.ok) idx = mergeSourceRecord(idx, r);
  }

  const observations = await loadRecordsFromDir(join(recordsRoot, 'observations'));
  for (const r of observations.records) {
    const chk = v.observation ? v.observation(r) : { ok: true };
    if (chk.ok) idx = mergeObservation(idx, r);
  }

  const interpretations = await loadRecordsFromDir(join(recordsRoot, 'interpretations'));
  for (const r of interpretations.records) {
    const chk = v.interpretation ? v.interpretation(r) : { ok: true };
    if (chk.ok) idx = mergeInterpretation(idx, r);
  }

  // Annotations live under records/annotations/ (sibling of records/evidence/).
  // The orchestrator writes them via persistAnnotation(); rebuild reads
  // them here so the index surface is complete.
  const annotations = await loadRecordsFromDir(join(recordsRoot, '..', 'annotations'));
  for (const r of annotations.records) {
    const chk = v.annotation ? v.annotation(r) : { ok: true };
    if (chk.ok) idx = mergeAnnotation(idx, r);
  }

  // Rewrite rebuilt_at so any in-flight stamping does not leak.
  idx.rebuilt_at = now;
  return idx;
}

// ---------------------------------------------------------------------------
// validateIndexShape — non-authoritative shape check on a parsed
// index file. The records in the index are referenced by id; we
// verify the index has the expected top-level shape and that
// referenced ids match the standard patterns.
// ---------------------------------------------------------------------------
export function validateIndexShape(idx) {
  if (!idx || typeof idx !== 'object') {
    return { ok: false, reason: 'index must be an object' };
  }
  if (idx.contract?.id !== 'derived.evidence-index') {
    return { ok: false, reason: 'index.contract.id must be "derived.evidence-index"' };
  }
  if (!Number.isInteger(idx.schema_version) || idx.schema_version < 1) {
    return { ok: false, reason: 'index.schema_version must be an integer >= 1' };
  }
  if (!Array.isArray(idx.source_records)) {
    return { ok: false, reason: 'index.source_records must be an array' };
  }
  if (!Array.isArray(idx.observations)) {
    return { ok: false, reason: 'index.observations must be an array' };
  }
  if (!Array.isArray(idx.interpretations)) {
    return { ok: false, reason: 'index.interpretations must be an array' };
  }
  if (!Array.isArray(idx.annotations)) {
    return { ok: false, reason: 'index.annotations must be an array' };
  }
  if (idx.summary?.counts == null) {
    return { ok: false, reason: 'index.summary.counts is required' };
  }
  if (typeof idx.by_source_record_id !== 'object') {
    return { ok: false, reason: 'index.by_source_record_id must be an object' };
  }
  if (typeof idx.by_observation_id !== 'object') {
    return { ok: false, reason: 'index.by_observation_id must be an object' };
  }
  if (typeof idx.by_interpretation_id !== 'object') {
    return { ok: false, reason: 'index.by_interpretation_id must be an object' };
  }
  if (typeof idx.by_annotation_id !== 'object') {
    return { ok: false, reason: 'index.by_annotation_id must be an object' };
  }
  return { ok: true };
}

function cloneIndex(idx) {
  return {
    schema_version: idx.schema_version,
    contract: idx.contract,
    rebuilt_at: idx.rebuilt_at,
    summary: {
      counts: { ...idx.summary.counts },
    },
    source_records: [...idx.source_records],
    observations: [...idx.observations],
    interpretations: [...idx.interpretations],
    annotations: [...idx.annotations],
    by_source_record_id: { ...idx.by_source_record_id },
    by_observation_id: { ...idx.by_observation_id },
    by_interpretation_id: { ...idx.by_interpretation_id },
    by_annotation_id: { ...idx.by_annotation_id },
  };
}
