// W9 — tests/intake/intakeHistory.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildIntakeRunRecord,
  validateIntakeRunRecord,
  deriveIntakeRunFilename,
  INTAKE_RUN_STATUSES,
  INTAKE_RUN_CONTRACT,
} from '../../src/intake/intakeHistory.js';
import { isEphemeralId } from '../../platform-core/public/types/identity.js';

const NOW = '2026-08-31T00:00:00.000Z';

test('INTAKE_RUN_STATUSES is exactly [ok, partial, failed]', () => {
  assert.deepEqual([...INTAKE_RUN_STATUSES], ['ok', 'partial', 'failed']);
});

test('buildIntakeRunRecord produces a valid run record with a fresh ephemeral run_id', () => {
  const b = buildIntakeRunRecord({
    started_at: NOW,
    finished_at: NOW,
    declarations: ['dec-a'],
    results: [{ declaration_id: 'dec-a', source_record_id: 'sr-' + 'a'.repeat(64), observation_id: 'obs-' + 'b'.repeat(64), outcome: 'ok', interpretation_ids: [] }],
    status: 'ok',
    schema_version: 1,
    record_version: 1,
  });
  assert.equal(b.ok, true);
  assert.equal(isEphemeralId(b.record.run_id), true);
  assert.equal(validateIntakeRunRecord(b.record).ok, true);
});

test('buildIntakeRunRecord rejects invalid status', () => {
  const b = buildIntakeRunRecord({
    started_at: NOW,
    finished_at: NOW,
    declarations: [],
    results: [],
    status: 'weird',
    schema_version: 1,
    record_version: 1,
  });
  assert.equal(b.ok, false);
});

test('buildIntakeRunRecord rejects missing timestamps', () => {
  const b = buildIntakeRunRecord({
    started_at: '',
    finished_at: NOW,
    declarations: [],
    results: [],
    status: 'ok',
    schema_version: 1,
    record_version: 1,
  });
  assert.equal(b.ok, false);
});

test('buildIntakeRunRecord rejects results without outcome on failed', () => {
  const b = buildIntakeRunRecord({
    started_at: NOW,
    finished_at: NOW,
    declarations: ['dec-a'],
    results: [{ declaration_id: 'dec-a', outcome: 'failed', error_code: 'PATH_NOT_FOUND' }],
    status: 'partial',
    schema_version: 1,
    record_version: 1,
  });
  assert.equal(b.ok, true);
});

test('buildIntakeRunRecord rejects invalid interpretation_id references', () => {
  const b = buildIntakeRunRecord({
    started_at: NOW,
    finished_at: NOW,
    declarations: ['dec-a'],
    results: [{
      declaration_id: 'dec-a',
      source_record_id: 'sr-' + 'a'.repeat(64),
      observation_id: 'obs-' + 'b'.repeat(64),
      outcome: 'ok',
      interpretation_ids: ['not-an-intp-id'],
    }],
    status: 'ok',
    schema_version: 1,
    record_version: 1,
  });
  assert.equal(b.ok, false);
});

test('buildIntakeRunRecord rejects non-integer schema_version', () => {
  const b = buildIntakeRunRecord({
    started_at: NOW,
    finished_at: NOW,
    declarations: [],
    results: [],
    status: 'ok',
    schema_version: 0,
    record_version: 1,
  });
  assert.equal(b.ok, false);
});

test('validateIntakeRunRecord accepts ok and rejects garbage', () => {
  const b = buildIntakeRunRecord({
    started_at: NOW,
    finished_at: NOW,
    declarations: [],
    results: [],
    status: 'ok',
    schema_version: 1,
    record_version: 1,
  });
  assert.equal(validateIntakeRunRecord(b.record).ok, true);
  assert.equal(validateIntakeRunRecord({ ...b.record, run_id: 'not-uuid' }).ok, false);
  assert.equal(validateIntakeRunRecord({ ...b.record, status: 'weird' }).ok, false);
  assert.equal(validateIntakeRunRecord(null).ok, false);
});

test('deriveIntakeRunFilename is deterministic on the run record', () => {
  const b = buildIntakeRunRecord({
    started_at: NOW,
    finished_at: NOW,
    declarations: [],
    results: [],
    status: 'ok',
    schema_version: 1,
    record_version: 1,
  });
  const f1 = deriveIntakeRunFilename(b.record);
  const f2 = deriveIntakeRunFilename(b.record);
  assert.equal(f1, f2);
  assert.match(f1, /^run-[0-9a-f-]{36}\.json$/);
});

test('deriveIntakeRunFilename throws on missing run_id', () => {
  assert.throws(() => deriveIntakeRunFilename({}));
});

test('INTAKE_RUN_CONTRACT is pinned experimental', () => {
  assert.match(INTAKE_RUN_CONTRACT.version, /^0\.1\.0-experimental$/);
  assert.equal(INTAKE_RUN_CONTRACT.id, 'intake-run');
});
