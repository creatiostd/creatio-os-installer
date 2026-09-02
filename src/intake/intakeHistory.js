// W9 — src/intake/intakeHistory.js
// ============================================================================
// Intake run history. A run is a single execution of the intake
// orchestrator against a set of declarations. Each run produces a
// durable record describing:
//   - which declarations were processed
//   - which sources were acquired
//   - which evidence observations were recorded
//   - which interpretations were attached
//   - which errors occurred
//
// Run records are OPERATIONAL provenance. They are NOT evidence.
// They do NOT carry content; they reference observations by id.
// They are NOT versioned; a new run writes a new record with a
// fresh ephemeral run id.
//
// W9 INVARIANTS (binding):
//   - One run record per orchestrator execution. No mutation.
//   - Run records live under <instance>/intake/history/.
//   - Run records NEVER live under records/evidence/. They are
//     operational, not evidentiary.
//   - Run records are append-only. There is no edit-run semantic.
//   - The record's `run_id` is an ephemeralId (UUID v4) — fresh
//     every run. Re-running intake produces a NEW record; the
//     previous run is preserved as a historical artifact.

import { ephemeralId, isEphemeralId } from '../../platform-core/public/types/identity.js';
import { isObservationId } from '../../platform-core/public/contracts/evidence-observation.contract.js';
import { isSourceRecordId } from '../../platform-core/public/contracts/source-record.contract.js';
import { isInterpretationId } from '../../platform-core/public/contracts/interpretation.contract.js';
import { isOpaqueRef } from '../../platform-core/public/types/approval-gate.js';

export const INTAKE_RUN_STATUSES = Object.freeze(['ok', 'partial', 'failed']);

export const INTAKE_RUN_CONTRACT = Object.freeze({
  id: 'intake-run',
  version: '0.1.0-experimental',
  description:
    'Operational provenance record for a single intake run. ' +
    'References observations and interpretations by id; does NOT ' +
    'carry content or interpretation bodies.',
});

// ---------------------------------------------------------------------------
// buildIntakeRunRecord — pure factory. Produces a run record from
// orchestrator outputs. Returns { ok, record } or { ok: false, reason }.
// ---------------------------------------------------------------------------
export function buildIntakeRunRecord(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, reason: 'intake run input must be an object' };
  }
  const { started_at, finished_at, declarations, results, status, schema_version, record_version, summary } = input;

  if (typeof started_at !== 'string' || started_at.length === 0) {
    return { ok: false, reason: 'started_at must be a non-empty string' };
  }
  if (typeof finished_at !== 'string' || finished_at.length === 0) {
    return { ok: false, reason: 'finished_at must be a non-empty string' };
  }
  if (!INTAKE_RUN_STATUSES.includes(status)) {
    return { ok: false, reason: 'status must be one of ok|partial|failed' };
  }
  if (!Number.isInteger(schema_version) || schema_version < 1) {
    return { ok: false, reason: 'schema_version must be an integer >= 1' };
  }
  if (!Number.isInteger(record_version) || record_version < 1) {
    return { ok: false, reason: 'record_version must be an integer >= 1' };
  }
  if (!Array.isArray(declarations) || declarations.some((d) => !isOpaqueRef(d))) {
    return { ok: false, reason: 'declarations must be an array of declaration ids' };
  }
  if (!Array.isArray(results)) {
    return { ok: false, reason: 'results must be an array' };
  }
  for (const r of results) {
    if (!r || typeof r !== 'object') {
      return { ok: false, reason: 'each result must be an object' };
    }
    if (!isOpaqueRef(r.declaration_id)) {
      return { ok: false, reason: 'result.declaration_id must be a non-empty string' };
    }
    if (r.source_record_id != null && !isSourceRecordId(r.source_record_id)) {
      return { ok: false, reason: 'result.source_record_id must be a source_record_id or null' };
    }
    if (r.observation_id != null && !isObservationId(r.observation_id)) {
      return { ok: false, reason: 'result.observation_id must be an observation_id or null' };
    }
    if (r.interpretation_ids != null) {
      if (!Array.isArray(r.interpretation_ids)) {
        return { ok: false, reason: 'result.interpretation_ids must be an array or null' };
      }
      if (r.interpretation_ids.some((id) => !isInterpretationId(id))) {
        return { ok: false, reason: 'every interpretation_id must be a valid interpretation_id' };
      }
    }
    if (r.outcome != null && !['ok', 'skipped', 'failed'].includes(r.outcome)) {
      return { ok: false, reason: 'result.outcome must be ok|skipped|failed or null' };
    }
    if (r.error_code != null && typeof r.error_code !== 'string') {
      return { ok: false, reason: 'result.error_code must be a string or null' };
    }
  }
  if (summary != null && (typeof summary !== 'object' || Array.isArray(summary))) {
    return { ok: false, reason: 'summary must be an object or null' };
  }

  // The run_id is generated at build time so the caller can persist
  // the record under a deterministic filename. The record is
  // referenceable by run_id in intake history listings.
  const run_id = ephemeralId();
  if (!isEphemeralId(run_id)) {
    return { ok: false, reason: 'failed to generate ephemeral run_id' };
  }

  return {
    ok: true,
    record: {
      run_id,
      started_at,
      finished_at,
      status,
      declarations,
      results,
      summary: summary || null,
      schema_version,
      record_version,
    },
  };
}

// ---------------------------------------------------------------------------
// validateIntakeRunRecord — shape validator for a parsed record.
// ---------------------------------------------------------------------------
export function validateIntakeRunRecord(rec) {
  if (!rec || typeof rec !== 'object') {
    return { ok: false, reason: 'intake run record must be an object' };
  }
  if (!isEphemeralId(rec.run_id)) {
    return { ok: false, reason: 'run_id must be an ephemeral id' };
  }
  if (typeof rec.started_at !== 'string' || rec.started_at.length === 0) {
    return { ok: false, reason: 'started_at must be a non-empty string' };
  }
  if (typeof rec.finished_at !== 'string' || rec.finished_at.length === 0) {
    return { ok: false, reason: 'finished_at must be a non-empty string' };
  }
  if (!INTAKE_RUN_STATUSES.includes(rec.status)) {
    return { ok: false, reason: 'status must be one of ok|partial|failed' };
  }
  if (!Array.isArray(rec.declarations) || rec.declarations.some((d) => !isOpaqueRef(d))) {
    return { ok: false, reason: 'declarations must be an array of declaration ids' };
  }
  if (!Array.isArray(rec.results)) {
    return { ok: false, reason: 'results must be an array' };
  }
  if (!Number.isInteger(rec.schema_version) || rec.schema_version < 1) {
    return { ok: false, reason: 'schema_version must be an integer >= 1' };
  }
  if (!Number.isInteger(rec.record_version) || rec.record_version < 1) {
    return { ok: false, reason: 'record_version must be an integer >= 1' };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// deriveIntakeRunFilename — deterministic on-disk filename from
// the run record. We use run_id.json so a run record file is
// stable across reads of the same record. Two runs with different
// run_ids get different files; that is the correct behavior for
// append-only history.
// ---------------------------------------------------------------------------
export function deriveIntakeRunFilename(runRecord) {
  if (!runRecord || typeof runRecord !== 'object') {
    throw new Error('deriveIntakeRunFilename: runRecord must be an object');
  }
  if (!isEphemeralId(runRecord.run_id)) {
    throw new Error('deriveIntakeRunFilename: run_id must be an ephemeral id');
  }
  return `run-${runRecord.run_id}.json`;
}
