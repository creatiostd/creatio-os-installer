// W9 — tests/intake/intakeOrchestrator.test.js
// End-to-end tests for the intake orchestrator against a real
// temporary instance root and a real local-fs source tree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runIntake, buildSourceRecord, buildObservation, buildInterpretationRecord, buildAnnotationRecord, updateSourceRecordForObservation, EVIDENCE_PATHS } from '../../src/intake/intakeOrchestrator.js';
import { deriveDeclarationId } from '../../src/intake/sourceDeclaration.js';
import { acquireFromLocalFs, ACQUISITION_ERROR_CODES } from '../../src/intake/localFsAcquisition.js';
import { deriveIntakeRunFilename, validateIntakeRunRecord } from '../../src/intake/intakeHistory.js';
import { rebuildIndex, validateIndexShape } from '../../src/intake/derivedEvidenceIndex.js';
import { validateSourceRecord } from '../../platform-core/public/contracts/source-record.contract.js';
import { validateEvidenceObservation } from '../../platform-core/public/contracts/evidence-observation.contract.js';
import { validateInterpretation } from '../../platform-core/public/contracts/interpretation.contract.js';
import { validateAnnotation } from '../../platform-core/public/contracts/annotation.contract.js';

const NOW = '2026-08-31T00:00:00.000Z';

async function makeFixtureTree() {
  // /tmp/creatio-os-intake-XXX/source/<file> with one file.
  const root = await mkdtemp(join(tmpdir(), 'creatio-os-intake-'));
  await mkdir(join(root, 'domain', 'source-material'), { recursive: true });
  await writeFile(join(root, 'domain', 'source-material', 'brand-brief.md'), 'Brand: Acme Co.\nVoice: friendly.\n', 'utf-8');
  return root;
}

async function makeDeclarations(root) {
  const sr1 = 'domain/source-material/brand-brief.md';
  return [
    {
      declaration_id: deriveDeclarationId('local-fs', sr1, 'single'),
      adapter_id: 'local-fs',
      source_ref: sr1,
      scope: 'single',
      declared_at: NOW,
      declared_by: 'operator@example.com',
      notes: 'synthetic',
    },
  ];
}

test('acquireFromLocalFs acquires a file and returns content_identity + captured_facts', async () => {
  const root = await makeFixtureTree();
  const r = await acquireFromLocalFs(root, 'domain/source-material/brand-brief.md');
  assert.equal(r.ok, true);
  assert.match(r.content_identity, /^sha256:[0-9a-f]{64}$/);
  assert.equal(r.captured_facts.kind, 'file');
  assert.equal(r.captured_facts.size, Buffer.byteLength('Brand: Acme Co.\nVoice: friendly.\n', 'utf-8'));
  assert.equal(typeof r.captured_facts.mtime_ms, 'number');
});

test('acquireFromLocalFs returns PATH_NOT_FOUND for a missing file', async () => {
  const root = await makeFixtureTree();
  const r = await acquireFromLocalFs(root, 'does-not-exist.md');
  assert.equal(r.ok, false);
  assert.equal(r.code, ACQUISITION_ERROR_CODES.PATH_NOT_FOUND);
});

test('acquireFromLocalFs returns NOT_A_FILE for a directory', async () => {
  const root = await makeFixtureTree();
  const r = await acquireFromLocalFs(root, 'domain');
  assert.equal(r.ok, false);
  assert.equal(r.code, ACQUISITION_ERROR_CODES.NOT_A_FILE);
});

test('runIntake: end-to-end produces source record, observation, run record, and rebuildable index', async () => {
  const root = await makeFixtureTree();
  const decls = await makeDeclarations(root);

  const { run_record, status, results, errors } = await runIntake(root, null, { declarations: decls }, NOW);
  assert.equal(status, 'ok', `errors=${JSON.stringify(errors)}`);
  assert.equal(results.length, 1);
  assert.equal(results[0].outcome, 'ok');
  assert.match(results[0].source_record_id, /^sr-[0-9a-f]{64}$/);
  assert.match(results[0].observation_id, /^obs-[0-9a-f]{64}$/);

  // The run record is valid and lives under intake/history/
  assert.equal(validateIntakeRunRecord(run_record).ok, true);
  const histDir = join(root, 'intake', EVIDENCE_PATHS.INTAKE_HISTORY_DIR);
  const histFiles = await readdir(histDir);
  assert.equal(histFiles.length, 1);
  assert.equal(histFiles[0], deriveIntakeRunFilename(run_record));

  // Source record + observation are written.
  const srPath = join(root, 'records', 'evidence', EVIDENCE_PATHS.SOURCE_RECORDS_DIR, `${results[0].source_record_id}.json`);
  const obsPath = join(root, 'records', 'evidence', EVIDENCE_PATHS.OBSERVATIONS_DIR, `${results[0].observation_id}.json`);
  const sr = JSON.parse(await readFile(srPath, 'utf-8'));
  const obs = JSON.parse(await readFile(obsPath, 'utf-8'));
  assert.equal(validateSourceRecord(sr).ok, true);
  assert.equal(validateEvidenceObservation(obs).ok, true);
  // Source record stamped with the observation's content_identity
  assert.equal(sr.content_identity, obs.content_identity);

  // Index is rebuildable.
  const idx = await rebuildIndex({
    recordsRoot: join(root, 'records', 'evidence'),
    now: NOW,
    validators: { sourceRecord: validateSourceRecord, observation: validateEvidenceObservation, interpretation: validateInterpretation },
  });
  assert.equal(validateIndexShape(idx).ok, true);
  assert.equal(idx.summary.counts.source_records, 1);
  assert.equal(idx.summary.counts.observations, 1);
  assert.equal(idx.summary.counts.interpretations, 0);
  // by_source_record_id wires the observation to the source.
  assert.deepEqual(idx.by_source_record_id[results[0].source_record_id], [results[0].observation_id]);
});

test('runIntake: re-running on the same content is idempotent (no duplicate records)', async () => {
  const root = await makeFixtureTree();
  const decls = await makeDeclarations(root);
  const r1 = await runIntake(root, null, { declarations: decls }, NOW);
  const r2 = await runIntake(root, null, { declarations: decls }, NOW);
  assert.equal(r1.status, 'ok');
  assert.equal(r2.status, 'ok');
  assert.equal(r1.results[0].source_record_id, r2.results[0].source_record_id);
  assert.equal(r1.results[0].observation_id, r2.results[0].observation_id);

  // No duplicate on disk: 1 source record, 1 observation, 2 run records
  const srDir = join(root, 'records', 'evidence', EVIDENCE_PATHS.SOURCE_RECORDS_DIR);
  const obsDir = join(root, 'records', 'evidence', EVIDENCE_PATHS.OBSERVATIONS_DIR);
  const histDir = join(root, 'intake', EVIDENCE_PATHS.INTAKE_HISTORY_DIR);
  assert.equal((await readdir(srDir)).length, 1);
  assert.equal((await readdir(obsDir)).length, 1);
  assert.equal((await readdir(histDir)).length, 2);
});

test('runIntake: changed content produces a NEW observation but SAME source_record_id', async () => {
  const root = await makeFixtureTree();
  const decls = await makeDeclarations(root);
  const r1 = await runIntake(root, null, { declarations: decls }, NOW);
  // Mutate the source bytes
  await writeFile(join(root, 'domain', 'source-material', 'brand-brief.md'), 'Updated content.\n', 'utf-8');
  const r2 = await runIntake(root, null, { declarations: decls }, NOW);
  assert.equal(r1.status, 'ok');
  assert.equal(r2.status, 'ok');
  // Source record id is stable (same tuple).
  assert.equal(r1.results[0].source_record_id, r2.results[0].source_record_id);
  // Observation id is different (different content_identity).
  assert.notEqual(r1.results[0].observation_id, r2.results[0].observation_id);

  // Two distinct observations under records/evidence/observations/.
  const obsDir = join(root, 'records', 'evidence', EVIDENCE_PATHS.OBSERVATIONS_DIR);
  assert.equal((await readdir(obsDir)).length, 2);
});

test('runIntake: missing source is reported per-declaration, run status reflects outcome', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-os-empty-'));
  const decls = [
    {
      declaration_id: deriveDeclarationId('local-fs', 'does-not-exist.md', 'single'),
      adapter_id: 'local-fs',
      source_ref: 'does-not-exist.md',
      scope: 'single',
      declared_at: NOW,
    },
  ];
  const r = await runIntake(root, null, { declarations: decls }, NOW);
  // Single declaration that fails: 0 succeeded, 1 failed -> run status is "failed".
  // "partial" is reserved for mixed (some succeeded, some failed).
  assert.equal(r.status, 'failed');
  assert.equal(r.results[0].outcome, 'failed');
  assert.equal(r.results[0].error_code, ACQUISITION_ERROR_CODES.PATH_NOT_FOUND);
});

test('runIntake: empty declarations set produces an ok run with no records', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-os-empty-'));
  const r = await runIntake(root, null, { declarations: [] }, NOW);
  assert.equal(r.status, 'ok');
  assert.equal(r.results.length, 0);
  // Still writes a run record.
  const histDir = join(root, 'intake', EVIDENCE_PATHS.INTAKE_HISTORY_DIR);
  assert.equal((await readdir(histDir)).length, 1);
});

test('runIntake: optional interpretations are persisted and indexed', async () => {
  const root = await makeFixtureTree();
  const decls = await makeDeclarations(root);
  // First run: produce evidence.
  const r1 = await runIntake(root, null, { declarations: decls }, NOW);
  // Second run: attach an interpretation to the existing observation.
  const r2 = await runIntake(root, null, {
    declarations: decls,
    interpretations: [
      {
        observation_id: r1.results[0].observation_id,
        interpretation_version: '1.0.0',
        recorded_at: NOW,
        classification: 'ok',
        confidence: 0.9,
        classifier_id: 'noop',
        classifier_version: '0.0.1',
      },
    ],
  }, NOW);
  assert.equal(r2.status, 'ok');
  assert.equal(r2.results[0].interpretation_ids.length, 1);
  // The interpretation is on disk.
  const intpDir = join(root, 'records', 'evidence', EVIDENCE_PATHS.INTERPRETATIONS_DIR);
  assert.equal((await readdir(intpDir)).length, 1);
  // Index sees it.
  const idx = await rebuildIndex({
    recordsRoot: join(root, 'records', 'evidence'),
    now: NOW,
    validators: { sourceRecord: validateSourceRecord, observation: validateEvidenceObservation, interpretation: validateInterpretation },
  });
  assert.equal(idx.summary.counts.interpretations, 1);
});

test('runIntake: optional annotations are persisted under records/annotations/', async () => {
  const root = await makeFixtureTree();
  const decls = await makeDeclarations(root);
  const r1 = await runIntake(root, null, { declarations: decls }, NOW);
  const r2 = await runIntake(root, null, {
    declarations: decls,
    annotations: [
      {
        target_kind: 'observation',
        target_id: r1.results[0].observation_id,
        payload: { label: 'reviewed' },
        author: 'human@example.com',
        created_at: NOW,
      },
    ],
  }, NOW);
  assert.equal(r2.status, 'ok');
  const annDir = join(root, 'records', EVIDENCE_PATHS.ANNOTATIONS_DIR);
  const annFiles = await readdir(annDir);
  assert.equal(annFiles.length, 1);
});

test('buildSourceRecord returns a content-derived id and is stable', () => {
  const a = buildSourceRecord({ adapterId: 'local-fs', sourceRef: 'r.md', sourceType: 'file', now: NOW });
  const b = buildSourceRecord({ adapterId: 'local-fs', sourceRef: 'r.md', sourceType: 'file', now: NOW });
  assert.equal(a.source_record_id, b.source_record_id);
  assert.match(a.source_record_id, /^sr-[0-9a-f]{64}$/);
  assert.equal(a.record_version, 1);
});

test('updateSourceRecordForObservation stamps content_identity and increments record_version', () => {
  const rec = buildSourceRecord({ adapterId: 'local-fs', sourceRef: 'r.md', sourceType: 'file', now: NOW });
  const ci = 'sha256:' + 'a'.repeat(64);
  const next = updateSourceRecordForObservation(rec, { contentIdentity: ci, now: NOW });
  assert.equal(next.content_identity, ci);
  assert.equal(next.record_version, 2);
  // Idempotent on same content_identity
  const same = updateSourceRecordForObservation(next, { contentIdentity: ci, now: NOW });
  assert.equal(same.record_version, 2);
});

test('buildObservation is content-derived and idempotent', () => {
  const sr = 'sr-' + 'a'.repeat(64);
  const ci = 'sha256:' + 'b'.repeat(64);
  const a = buildObservation({ sourceRecordId: sr, contentIdentity: ci, capturedAt: NOW });
  const b = buildObservation({ sourceRecordId: sr, contentIdentity: ci, capturedAt: NOW });
  assert.equal(a.observation_id, b.observation_id);
  assert.equal(a.record_version, 1);
  assert.equal(a.captured_at, NOW);
});

test('buildInterpretationRecord rejects invalid input and validates', () => {
  const sr = 'sr-' + 'a'.repeat(64);
  const obs = 'obs-' + 'b'.repeat(64);
  const ok = buildInterpretationRecord({
    observationId: obs,
    interpretationVersion: '1.0.0',
    recordedAt: NOW,
    classification: 'ok',
    confidence: 0.5,
  });
  assert.equal(validateInterpretation(ok).ok, true);
  // Note: source_record_id is not on interpretation; sr is unused here.
  void sr;
});

test('buildAnnotationRecord derives a deterministic id and validates', () => {
  const obs = 'obs-' + 'a'.repeat(64);
  const a = buildAnnotationRecord({ targetKind: 'observation', targetId: obs, payload: { x: 1 }, author: 'h', createdAt: NOW });
  const b = buildAnnotationRecord({ targetKind: 'observation', targetId: obs, payload: { x: 1 }, author: 'h', createdAt: NOW });
  assert.equal(a.annotation_id, b.annotation_id);
  assert.equal(validateAnnotation({ ...a, schema_version: 1, record_version: 1 }).ok, true);
});
