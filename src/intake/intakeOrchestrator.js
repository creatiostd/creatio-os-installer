// W9 — src/intake/intakeOrchestrator.js
// ============================================================================
// Intake orchestrator. The orchestrator is the single entry point for
// running intake against a set of source declarations. It coordinates
// four sub-pipelines:
//
//   1. Acquire    — read bytes via the adapter (W8 Local FS only in W9)
//                   and produce a content_identity + captured_facts.
//   2. Source     — bind the (adapter_id, source_ref) tuple to a
//                   durable source_record; reuse the existing record
//                   if one already exists.
//   3. Observe    — bind the content_identity to a durable
//                   evidence_observation; reuse the existing
//                   observation if one already exists for the same
//                   (source_record_id, content_identity).
//   4. Run        — write a single run record describing what
//                   happened, regardless of per-declaration outcome.
//
// W9 INVARIANTS (binding):
//   - Acquire uses the W8 Local FS adapter only. No fs.* in this
//     module's hot path. (Tests that need raw fs may use a stub.)
//   - Acquired content is NOT copied into domain/source-material/.
//     Reference-in-place: the bytes stay where the operator put
//     them. The source_record carries source_ref (the location).
//   - Source records and observations are idempotent: re-running
//     intake on the same content does NOT create duplicate records.
//     Id collision on a different content is an integrity error.
//   - The orchestrator NEVER silently rewrites an existing
//     observation's identity, fingerprint, source link, or
//     captured_at. Those are immutable (see
//     OBSERVATION_IMMUTABLE_FIELDS in evidence-observation.contract).
//   - The orchestrator NEVER decides canonical truth. It produces
//     evidence. W10 owns governance / promotion.
//   - The orchestrator writes JSON files; there is no DB.
//   - The orchestrator does NOT migrate runtime, install managed
//     vertical snapshots, generalize Resolver, or implement
//     governance. (Out of scope for W9.)

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { contentAddress, ephemeralId, isContentAddress, isEphemeralId } from '../../platform-core/public/types/identity.js';
import {
  deriveSourceRecordId,
  validateSourceRecord,
} from '../../platform-core/public/contracts/source-record.contract.js';
import {
  deriveObservationId,
  OBSERVATION_IMMUTABLE_FIELDS,
  validateEvidenceObservation,
} from '../../platform-core/public/contracts/evidence-observation.contract.js';
import {
  deriveInterpretationId,
  validateInterpretation,
} from '../../platform-core/public/contracts/interpretation.contract.js';
import {
  deriveAnnotationId,
  validateAnnotation,
} from '../../platform-core/public/contracts/annotation.contract.js';

import {
  deriveDeclarationId,
  validateSourceDeclaration,
} from './sourceDeclaration.js';
import {
  acquireFromLocalFs,
  LOCAL_FS_ADAPTER_ID,
  ACQUISITION_ERROR_CODES,
} from './localFsAcquisition.js';
import {
  buildIntakeRunRecord,
  deriveIntakeRunFilename,
  validateIntakeRunRecord,
} from './intakeHistory.js';

// ---------------------------------------------------------------------------
// EVIDENCE_OBSERVATION_SCHEMA_VERSION / SOURCE_RECORD_SCHEMA_VERSION /
// INTERPRETATION_SCHEMA_VERSION / ANNOTATION_SCHEMA_VERSION — pinned.
// Bumped only on contract-shape changes (not on record_version).
// ---------------------------------------------------------------------------
export const SOURCE_RECORD_SCHEMA_VERSION = 1;
export const OBSERVATION_SCHEMA_VERSION = 1;
export const INTERPRETATION_SCHEMA_VERSION = 1;
export const ANNOTATION_SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------
// EVIDENCE_PATHS — known subdirs under records/evidence/ and
// records/annotations/, plus intake/history/ and intake/sources/.
// W9 owns the LAYOUT; the orchestrator enforces it.
// ---------------------------------------------------------------------------
export const EVIDENCE_PATHS = Object.freeze({
  SOURCE_RECORDS_DIR: 'source',
  OBSERVATIONS_DIR: 'observations',
  INTERPRETATIONS_DIR: 'interpretations',
  ANNOTATIONS_DIR: 'annotations',
  INTAKE_HISTORY_DIR: 'history',
  INTAKE_SOURCES_DIR: 'sources',
  INTAKE_INVENTORY_DIR: 'inventory',
  DERIVED_INDEX_DIR: 'evidence-index',
});

// ---------------------------------------------------------------------------
// Orchestrator wiring. The orchestrator does NOT do fs in its hot
// path beyond readFile/writeFile on a tiny set of JSON records and
// the adapter for acquisition. We pass the adapter through the
// `acquire` parameter (DI). Tests inject a stub.
// ---------------------------------------------------------------------------
export const DEFAULT_ACQUIRER = {
  // acquire(root, sourceRef) -> { ok, content, content_identity, captured_facts }
  //                              | { ok: false, code, reason }
  acquire: acquireFromLocalFs,
  // adapter_id used to derive source_record_id from source_ref.
  adapterId: LOCAL_FS_ADAPTER_ID,
};

// ---------------------------------------------------------------------------
// loadDeclarations — read all *.json declarations from a directory.
// Bad files are reported; we do not silently drop them.
// ---------------------------------------------------------------------------
export async function loadDeclarations(intakeSourcesDir) {
  const { readdir } = await import('node:fs/promises');
  let entries;
  try {
    entries = await readdir(intakeSourcesDir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return { ok: true, declarations: [], errors: [] };
    return { ok: false, declarations: [], errors: [{ path: intakeSourcesDir, reason: err && err.message ? err.message : String(err) }] };
  }
  const declarations = [];
  const errors = [];
  for (const ent of entries) {
    if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
    const full = join(intakeSourcesDir, ent.name);
    try {
      const raw = await readFile(full, 'utf-8');
      const decl = JSON.parse(raw);
      const chk = validateSourceDeclaration(decl);
      if (!chk.ok) {
        errors.push({ file: ent.name, reason: chk.reason });
        continue;
      }
      declarations.push({ file: ent.name, declaration: decl });
    } catch (err) {
      errors.push({ file: ent.name, reason: err && err.message ? err.message : String(err) });
    }
  }
  return { ok: true, declarations, errors };
}

// ---------------------------------------------------------------------------
// buildSourceRecord — pure factory. Returns a source record ready
// to persist. The source record is content-derived from
// (adapter_id, source_ref); re-deriving the same id from the same
// tuple is idempotent. The first content_identity seen on this
// source is captured; subsequent runs with DIFFERENT content
// produce the SAME source_record_id (because the immutable tuple
// is unchanged) but DIFFERENT observation_ids.
// ---------------------------------------------------------------------------
export function buildSourceRecord({ adapterId, sourceRef, sourceType, declaredAt, now, metadata, size }) {
  if (typeof adapterId !== 'string' || adapterId.length === 0) {
    throw new Error('buildSourceRecord: adapterId must be a non-empty string');
  }
  if (typeof sourceRef !== 'string' || sourceRef.length === 0) {
    throw new Error('buildSourceRecord: sourceRef must be a non-empty string');
  }
  const srId = deriveSourceRecordId(adapterId, sourceRef);
  return {
    source_record_id: srId,
    adapter_id: adapterId,
    source_ref: sourceRef,
    source_type: sourceType || 'file',
    content_identity: null, // populated when the first observation is recorded
    declared_at: declaredAt || now,
    updated_at: now,
    record_version: 1,
    schema_version: SOURCE_RECORD_SCHEMA_VERSION,
    size: size == null ? null : size,
    metadata: metadata || null,
  };
}

// ---------------------------------------------------------------------------
// updateSourceRecordForObservation — produce a new source record
// that reflects an observed content_identity. The record_version
// increments. The identity tuple (source_record_id, adapter_id,
// source_ref) is unchanged. If the new content_identity equals the
// existing one, returns the input record unchanged.
// ---------------------------------------------------------------------------
export function updateSourceRecordForObservation(record, { contentIdentity, now }) {
  if (!isContentAddress(contentIdentity)) {
    throw new Error('updateSourceRecordForObservation: contentIdentity must be a content address');
  }
  if (record.content_identity === contentIdentity) return record;
  return {
    ...record,
    content_identity: contentIdentity,
    updated_at: now,
    record_version: (record.record_version || 1) + 1,
  };
}

// ---------------------------------------------------------------------------
// buildObservation — pure factory. Returns an evidence observation
// for a (source_record_id, content_identity) tuple. The
// observation_id is content-derived; the same tuple always
// produces the same id. record_version is 1 (observations are
// never edited; new content -> new observation).
// ---------------------------------------------------------------------------
export function buildObservation({ sourceRecordId, contentIdentity, capturedAt, capturedFacts }) {
  if (!isContentAddress(contentIdentity)) {
    throw new Error('buildObservation: contentIdentity must be a content address');
  }
  const obsId = deriveObservationId(sourceRecordId, contentIdentity);
  return {
    observation_id: obsId,
    source_record_id: sourceRecordId,
    content_identity: contentIdentity,
    captured_at: capturedAt,
    captured_facts: capturedFacts || null,
    schema_version: OBSERVATION_SCHEMA_VERSION,
    record_version: 1,
  };
}

// ---------------------------------------------------------------------------
// buildInterpretationRecord — pure factory. Returns a fully
// validated interpretation. interpretation_version is opaque.
// ---------------------------------------------------------------------------
export function buildInterpretationRecord({ observationId, interpretationVersion, recordedAt, classification, confidence, classifierId, classifierVersion, humanOverride, notes }) {
  if (typeof observationId !== 'string') {
    throw new Error('buildInterpretationRecord: observationId must be a string');
  }
  if (typeof interpretationVersion !== 'string' || interpretationVersion.length === 0) {
    throw new Error('buildInterpretationRecord: interpretationVersion must be a non-empty string');
  }
  const intpId = deriveInterpretationId(observationId, interpretationVersion);
  return {
    interpretation_id: intpId,
    observation_id: observationId,
    interpretation_version: interpretationVersion,
    recorded_at: recordedAt,
    classification: classification == null ? null : classification,
    confidence: confidence == null ? null : confidence,
    classifier_id: classifierId == null ? null : classifierId,
    classifier_version: classifierVersion == null ? null : classifierVersion,
    human_override: humanOverride == null ? null : humanOverride,
    notes: notes == null ? null : notes,
    schema_version: INTERPRETATION_SCHEMA_VERSION,
    record_version: 1,
  };
}

// ---------------------------------------------------------------------------
// buildAnnotationRecord — pure factory.
// ---------------------------------------------------------------------------
export function buildAnnotationRecord({ targetKind, targetId, payload, author, createdAt, notes }) {
  if (targetKind !== 'observation' && targetKind !== 'interpretation') {
    throw new Error('buildAnnotationRecord: targetKind must be "observation" or "interpretation"');
  }
  if (typeof targetId !== 'string') {
    throw new Error('buildAnnotationRecord: targetId must be a string');
  }
  if (payload == null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('buildAnnotationRecord: payload must be a non-null object');
  }
  if (typeof author !== 'string' || author.length === 0) {
    throw new Error('buildAnnotationRecord: author must be a non-empty string');
  }
  const annId = deriveAnnotationId(targetKind, targetId, author, payload, notes == null ? null : notes);
  return {
    annotation_id: annId,
    target_kind: targetKind,
    target_id: targetId,
    payload,
    author,
    created_at: createdAt,
    notes: notes == null ? null : notes,
    schema_version: ANNOTATION_SCHEMA_VERSION,
    record_version: 1,
  };
}

// ---------------------------------------------------------------------------
// readJsonRecord — read and parse a JSON record from a file.
// Returns { ok: true, record } or { ok: false, reason }.
// ---------------------------------------------------------------------------
export async function readJsonRecord(absPath) {
  try {
    const raw = await readFile(absPath, 'utf-8');
    return { ok: true, record: JSON.parse(raw) };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { ok: false, reason: 'not_found' };
    }
    return { ok: false, reason: err && err.message ? err.message : String(err) };
  }
}

// ---------------------------------------------------------------------------
// writeJsonRecord — atomic write. We use the standard pattern:
// write to <path>.tmp, then rename. This avoids partial writes
// corrupting the records tree.
// ---------------------------------------------------------------------------
export async function writeJsonRecord(absPath, record) {
  const { rename } = await import('node:fs/promises');
  const tmp = `${absPath}.tmp-${ephemeralId()}`;
  await mkdir(join(absPath, '..'), { recursive: true });
  await writeFile(tmp, JSON.stringify(record, null, 2), 'utf-8');
  await rename(tmp, absPath);
}

// ---------------------------------------------------------------------------
// runIntake — top-level orchestrator. Accepts:
//   instanceRoot:    absolute path to the client instance root
//   acquirer:        { acquire, adapterId } (DI; default uses W8
//                    Local FS adapter)
//   options:         { declarations?: [decl, ...] } — explicit
//                    declarations to process; if absent, load from
//                    <instance>/intake/sources/*.json
//                    { interpretations?: [interp, ...] } — optional
//                    interpretations to attach (one per observation
//                    produced in this run). If absent, no
//                    interpretations are recorded by the
//                    orchestrator (the contract is: W9 produces
//                    evidence; interpretations are produced by a
//                    classifier — but the orchestrator MAY accept
//                    a batch of pre-classified interpretations).
//   now:             ISO-8601 timestamp (injected; the
//                    orchestrator is pure wrt wall-clock).
//
// Returns:
//   { run_record, results: [{ declaration_id, source_record_id, observation_id, ... }] }
//
// Errors are recorded per-declaration; the run is never aborted by
// a single declaration failing.
// ---------------------------------------------------------------------------
export async function runIntake(instanceRoot, acquirer, options, now) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw new Error('runIntake: instanceRoot must be a non-empty string');
  }
  const a = acquirer || DEFAULT_ACQUIRER;
  if (!a || typeof a.acquire !== 'function') {
    throw new Error('runIntake: acquirer.acquire must be a function');
  }
  if (typeof a.adapterId !== 'string' || a.adapterId.length === 0) {
    throw new Error('runIntake: acquirer.adapterId must be a non-empty string');
  }
  if (typeof now !== 'string' || now.length === 0) {
    throw new Error('runIntake: now must be an ISO-8601 string');
  }
  const opts = options || {};

  const intakeSourcesDir = join(instanceRoot, 'intake', EVIDENCE_PATHS.INTAKE_SOURCES_DIR);
  const recordsDir = join(instanceRoot, 'records', 'evidence');
  const annotationsDir = join(instanceRoot, 'records', EVIDENCE_PATHS.ANNOTATIONS_DIR);
  const historyDir = join(instanceRoot, 'intake', EVIDENCE_PATHS.INTAKE_HISTORY_DIR);

  await mkdir(recordsDir, { recursive: true });
  await mkdir(join(recordsDir, EVIDENCE_PATHS.SOURCE_RECORDS_DIR), { recursive: true });
  await mkdir(join(recordsDir, EVIDENCE_PATHS.OBSERVATIONS_DIR), { recursive: true });
  await mkdir(join(recordsDir, EVIDENCE_PATHS.INTERPRETATIONS_DIR), { recursive: true });
  await mkdir(annotationsDir, { recursive: true });
  await mkdir(historyDir, { recursive: true });
  await mkdir(join(instanceRoot, 'intake', EVIDENCE_PATHS.INTAKE_INVENTORY_DIR), { recursive: true });
  await mkdir(join(instanceRoot, 'derived', EVIDENCE_PATHS.DERIVED_INDEX_DIR), { recursive: true });

  // Resolve declarations: explicit option takes priority; otherwise load.
  let declarations;
  if (Array.isArray(opts.declarations) && opts.declarations.length > 0) {
    declarations = opts.declarations.map((d) => ({ file: null, declaration: d }));
  } else {
    const loaded = await loadDeclarations(intakeSourcesDir);
    if (!loaded.ok) {
      return {
        run_record: null,
        status: 'failed',
        results: [],
        errors: loaded.errors,
      };
    }
    declarations = loaded.declarations;
  }

  // If declarations is empty, the run is "ok" with zero results.
  if (declarations.length === 0) {
    const startedAt = now;
    const finishedAt = now;
    const runBuild = buildIntakeRunRecord({
      started_at: startedAt,
      finished_at: finishedAt,
      declarations: [],
      results: [],
      status: 'ok',
      schema_version: 1,
      record_version: 1,
      summary: { counts: { processed: 0, succeeded: 0, failed: 0 } },
    });
    if (!runBuild.ok) {
      return { run_record: null, status: 'failed', results: [], errors: [{ reason: runBuild.reason }] };
    }
    await writeJsonRecord(join(historyDir, deriveIntakeRunFilename(runBuild.record)), runBuild.record);
    return { run_record: runBuild.record, status: 'ok', results: [], errors: [] };
  }

  const startedAt = now;
  const results = [];
  const errors = [];
  const interpretedObservationIds = new Set();

  for (const { declaration } of declarations) {
    // Defensive: declarations were validated at load time, but if a
    // caller passes an explicit batch we re-validate here.
    const chk = validateSourceDeclaration(declaration);
    if (!chk.ok) {
      results.push({ declaration_id: declaration?.declaration_id ?? null, outcome: 'failed', error_code: 'INVALID_DECLARATION' });
      errors.push({ declaration_id: declaration?.declaration_id ?? null, reason: chk.reason });
      continue;
    }

    // 1. Source record
    let sr = buildSourceRecord({
      adapterId: a.adapterId,
      sourceRef: declaration.source_ref,
      sourceType: 'file',
      declaredAt: declaration.declared_at,
      now: startedAt,
    });
    const srFilename = `${sr.source_record_id}.json`;
    const srAbsPath = join(recordsDir, EVIDENCE_PATHS.SOURCE_RECORDS_DIR, srFilename);
    const existingSr = await readJsonRecord(srAbsPath);
    if (existingSr.ok) {
      const v = validateSourceRecord(existingSr.record);
      if (!v.ok) {
        results.push({ declaration_id: declaration.declaration_id, outcome: 'failed', error_code: 'SOURCE_RECORD_INVALID', error_detail: v.reason });
        errors.push({ declaration_id: declaration.declaration_id, reason: `existing source record invalid: ${v.reason}` });
        continue;
      }
      // Idempotent: same tuple -> same source_record_id. We keep the
      // existing record; only updated_at is refreshed on a new
      // observation.
      sr = existingSr.record;
    }

    // 2. Acquire (delegated to the adapter)
    const acq = await a.acquire(instanceRoot, declaration.source_ref);
    if (!acq || acq.ok !== true) {
      const code = acq && acq.code ? acq.code : ACQUISITION_ERROR_CODES.ADAPTER_ERROR;
      const reason = acq && acq.reason ? acq.reason : 'acquisition failed';
      results.push({ declaration_id: declaration.declaration_id, outcome: 'failed', error_code: code, error_detail: reason });
      errors.push({ declaration_id: declaration.declaration_id, reason });
      // Persist a "skipped" source record? We DO, with content_identity
      // still null, so the operator sees the failed declaration as
      // a known source.
      if (!existingSr.ok) {
        await writeJsonRecord(srAbsPath, sr);
      }
      continue;
    }

    // 3. Observation
    const obs = buildObservation({
      sourceRecordId: sr.source_record_id,
      contentIdentity: acq.content_identity,
      capturedAt: now,
      capturedFacts: acq.captured_facts,
    });
    const obsFilename = `${obs.observation_id}.json`;
    const obsAbsPath = join(recordsDir, EVIDENCE_PATHS.OBSERVATIONS_DIR, obsFilename);
    const existingObs = await readJsonRecord(obsAbsPath);
    let authoritativeObs;
    let authoritativeSr;
    if (existingObs.ok) {
      // IMMUTABILITY check: the existing observation's provenance
      // tuple MUST equal the new one. If it does, this is a
      // re-run; the existing record is the authoritative one. If it
      // does not, the SAME observation_id was reused for a
      // different (source_record, content_identity) tuple — that
      // is impossible by definition (observation_id is
      // content-derived), so it must mean the on-disk file was
      // tampered with or corrupted.
      const v = validateEvidenceObservation(existingObs.record);
      if (!v.ok) {
        results.push({ declaration_id: declaration.declaration_id, outcome: 'failed', error_code: 'OBSERVATION_INVALID', error_detail: v.reason });
        errors.push({ declaration_id: declaration.declaration_id, reason: `existing observation invalid: ${v.reason}` });
        continue;
      }
      const sameImmutables = OBSERVATION_IMMUTABLE_FIELDS.every(
        (k) => existingObs.record[k] === obs[k],
      );
      if (!sameImmutables) {
        results.push({ declaration_id: declaration.declaration_id, outcome: 'failed', error_code: 'OBSERVATION_INTEGRITY', error_detail: 'immutable fields changed' });
        errors.push({ declaration_id: declaration.declaration_id, reason: 'existing observation immutable fields differ — possible corruption' });
        continue;
      }
      // Re-run. The existing observation is authoritative. We do
      // NOT rewrite it. But we still process interpretations below.
      authoritativeObs = existingObs.record;
      authoritativeSr = sr;
    } else {
      // Persist fresh source record (with content_identity stamped)
      // and fresh observation.
      const srStamped = updateSourceRecordForObservation(sr, {
        contentIdentity: acq.content_identity,
        now,
      });
      if (!existingSr.ok) {
        await writeJsonRecord(srAbsPath, srStamped);
      } else {
        // Refresh updated_at; do not change identity tuple.
        await writeJsonRecord(srAbsPath, srStamped);
      }
      await writeJsonRecord(obsAbsPath, obs);
      authoritativeObs = obs;
      authoritativeSr = srStamped;
    }

    // 4. Interpretations (optional). The orchestrator accepts a
    // batch of pre-classified interpretations keyed by observation
    // id. If none are provided, the orchestrator records zero
    // interpretations for this run. Interpretations are processed
    // on EVERY run (including re-runs) so that classifiers and
    // humans can attach interpretations to pre-existing observations.
    const interpIds = [];
    if (Array.isArray(opts.interpretations) && opts.interpretations.length > 0) {
      for (const interpInput of opts.interpretations) {
        if (interpInput.observation_id !== authoritativeObs.observation_id) continue;
        const interp = buildInterpretationRecord({
          observationId: interpInput.observation_id,
          interpretationVersion: interpInput.interpretation_version,
          recordedAt: interpInput.recorded_at || now,
          classification: interpInput.classification,
          confidence: interpInput.confidence,
          classifierId: interpInput.classifier_id,
          classifierVersion: interpInput.classifier_version,
          humanOverride: interpInput.human_override,
          notes: interpInput.notes,
        });
        const v = validateInterpretation(interp);
        if (!v.ok) {
          errors.push({ declaration_id: declaration.declaration_id, observation_id: authoritativeObs.observation_id, reason: `interpretation invalid: ${v.reason}` });
          continue;
        }
        const interpFilename = `${interp.interpretation_id}.json`;
        const interpAbsPath = join(recordsDir, EVIDENCE_PATHS.INTERPRETATIONS_DIR, interpFilename);
        const existingInterp = await readJsonRecord(interpAbsPath);
        if (existingInterp.ok) {
          // Idempotent: same (observation_id, interpretation_version) ->
          // same id; existing record is authoritative.
          interpIds.push(existingInterp.record.interpretation_id);
          continue;
        }
        await writeJsonRecord(interpAbsPath, interp);
        interpIds.push(interp.interpretation_id);
      }
      interpretedObservationIds.add(authoritativeObs.observation_id);
    }

    results.push({
      declaration_id: declaration.declaration_id,
      source_record_id: authoritativeSr.source_record_id,
      observation_id: authoritativeObs.observation_id,
      outcome: 'ok',
      interpretation_ids: interpIds,
    });
  }

  // Annotations (optional). Annotations are not produced by the
  // orchestrator; they are written by humans or by a separate
  // pipeline. The orchestrator accepts a batch of pre-formed
  // annotation records to persist under records/annotations/.
  if (Array.isArray(opts.annotations) && opts.annotations.length > 0) {
    for (const annInput of opts.annotations) {
      const ann = buildAnnotationRecord({
        targetKind: annInput.target_kind,
        targetId: annInput.target_id,
        payload: annInput.payload,
        author: annInput.author,
        createdAt: annInput.created_at || now,
        notes: annInput.notes,
      });
      const v = validateAnnotation(ann);
      if (!v.ok) {
        errors.push({ reason: `annotation invalid: ${v.reason}` });
        continue;
      }
      const annFilename = `${ann.annotation_id}.json`;
      const annAbsPath = join(annotationsDir, annFilename);
      const existingAnn = await readJsonRecord(annAbsPath);
      if (existingAnn.ok) continue; // idempotent
      await writeJsonRecord(annAbsPath, ann);
    }
  }

  const finishedAt = now;
  const succeeded = results.filter((r) => r.outcome === 'ok').length;
  const failed = results.filter((r) => r.outcome === 'failed').length;
  const status = failed === 0 ? 'ok' : (succeeded > 0 ? 'partial' : 'failed');

  const runBuild = buildIntakeRunRecord({
    started_at: startedAt,
    finished_at: finishedAt,
    declarations: declarations.map((d) => d.declaration.declaration_id),
    results,
    status,
    schema_version: 1,
    record_version: 1,
    summary: {
      counts: {
        processed: results.length,
        succeeded,
        failed,
      },
    },
  });
  if (!runBuild.ok) {
    return { run_record: null, status: 'failed', results, errors: [...errors, { reason: runBuild.reason }] };
  }

  // Validate the run record shape (defensive) and persist.
  const runChk = validateIntakeRunRecord(runBuild.record);
  if (!runChk.ok) {
    return { run_record: null, status: 'failed', results, errors: [...errors, { reason: runChk.reason }] };
  }

  const runFilename = deriveIntakeRunFilename(runBuild.record);
  await writeJsonRecord(join(historyDir, runFilename), runBuild.record);

  return { run_record: runBuild.record, status, results, errors };
}
