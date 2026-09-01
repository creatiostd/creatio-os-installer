// W4 — Platform Core / Contracts Validation Tests
// ============================================================================
// Synthetic-fixture tests for the W4 contract and interface modules.
// Each test feeds a synthetic object that satisfies the SHAPE defined
// by the contract and asserts ok=true; then a negative test feeds a
// syntactically valid object that is missing a required field and
// asserts ok=false with a specific reason. This locks the contracts
// to their W4 specification without referencing any real domain data.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidLifecycleState, LIFECYCLE_STATES } from '../../platform-core/public/types/lifecycle.js';
import {
  isContentAddress,
  isEphemeralId,
  CONTENT_ADDRESS_PREFIX,
} from '../../platform-core/public/types/identity.js';
import { validateOutputDeliverable } from '../../platform-core/public/contracts/output-deliverable.contract.js';
import { validateVerticalManifest } from '../../platform-core/public/contracts/vertical-manifest.contract.js';
import {
  validateAdapterManifest,
  validateAdapterHealthResult,
} from '../../platform-core/public/interfaces/adapter.js';
import {
  validateApprovalDecision,
  validateApprovalRequirement,
} from '../../platform-core/public/types/approval-gate.js';
import {
  validateContextRequirement,
  validateContextValidationResult,
} from '../../platform-core/public/types/context-validity.js';
import {
  validateEvidence,
  isEvidenceId,
} from '../../platform-core/public/types/evidence.js';
import {
  createInMemoryVerticalRegistry,
  InMemoryVerticalRegistry,
  selfCheckInMemoryVerticalRegistry,
} from '../../platform-core/internal/registry/in-memory-registry.js';
import {
  contentAddress as coreContentAddress,
  ephemeralId as coreEphemeralId,
  LABEL as coreLABEL,
} from '../../platform-core/public/types/identity.js';
import {
  contentAddress as facadeContentAddress,
  ephemeralId as facadeEphemeralId,
  LABEL as facadeLABEL,
} from '../../src/lib/identityMachine.js';

// ---------------------------------------------------------------------------
// Lifecycle primitive
// ---------------------------------------------------------------------------
test('W4 — lifecycle primitive exposes 4 states and rejects unknown values', () => {
  assert.deepStrictEqual([...LIFECYCLE_STATES], [
    'draft', 'proposed', 'approved', 'archived',
  ]);
  assert.strictEqual(isValidLifecycleState('draft'), true);
  assert.strictEqual(isValidLifecycleState('proposed'), true);
  assert.strictEqual(isValidLifecycleState('approved'), true);
  assert.strictEqual(isValidLifecycleState('archived'), true);
  assert.strictEqual(isValidLifecycleState('deprecated'), false);
  assert.strictEqual(isValidLifecycleState('rejected'), false);
  assert.strictEqual(isValidLifecycleState(null), false);
  assert.strictEqual(isValidLifecycleState(undefined), false);
});

// ---------------------------------------------------------------------------
// Identity primitive
// ---------------------------------------------------------------------------
test('W4 — identity primitive validates content addresses and ephemeral ids', () => {
  assert.strictEqual(isContentAddress(CONTENT_ADDRESS_PREFIX + 'a'.repeat(64)), true);
  assert.strictEqual(isContentAddress('sha256:' + 'Z'.repeat(64)), false,
    'Uppercase hex must be rejected');
  assert.strictEqual(isContentAddress('not-a-content-address'), false);

  // v1-shaped id has version digit `1`, which must NOT match v4 regex.
  assert.strictEqual(isEphemeralId('aabbccdd-1234-1123-8123-aabbccddeeff'), false,
    'UUID v1-shaped ids are not v4');
  // RFC 4122 v4 example.
  assert.strictEqual(isEphemeralId('9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'), true);
});

// ---------------------------------------------------------------------------
// Output deliverable contract
// ---------------------------------------------------------------------------
test('W4 — output-deliverable contract accepts a complete deliverable', () => {
  const complete = {
    id: 'd1', type: 'generic-output', version: 1, state: 'draft',
    created_at: '2026-09-01T00:00:00Z',
    payload_ref: 'sha256:' + 'a'.repeat(64),
  };
  assert.deepStrictEqual(validateOutputDeliverable(complete), { ok: true });
});

test('W4 — output-deliverable contract rejects partial deliverable', () => {
  const missing = { id: 'd1', type: 'x' };
  assert.strictEqual(validateOutputDeliverable(missing).ok, false);
});

test('W4 — output-deliverable contract rejects unknown state', () => {
  const badState = {
    id: 'd1', type: 'x', version: 1, state: 'unknown',
    created_at: '2026-09-01T00:00:00Z',
    payload_ref: 'sha256:' + 'a'.repeat(64),
  };
  assert.strictEqual(validateOutputDeliverable(badState).ok, false);
});

// ---------------------------------------------------------------------------
// Vertical manifest contract
// ---------------------------------------------------------------------------
test('W4 — vertical-manifest contract accepts a complete manifest', () => {
  const complete = {
    vertical_id: 'v1', vertical_version: '0.1.0',
    capabilities: ['c1'], compatibility: ['core:>=0.1.0'],
  };
  assert.deepStrictEqual(validateVerticalManifest(complete), { ok: true });
});

test('W4 — vertical-manifest contract rejects bad capability shape', () => {
  const bad = {
    vertical_id: 'v1', vertical_version: '0.1.0',
    capabilities: [null], compatibility: ['core:>=0.1.0'],
  };
  assert.strictEqual(validateVerticalManifest(bad).ok, false);
});

// ---------------------------------------------------------------------------
// Adapter interface
// ---------------------------------------------------------------------------
test('W4 — adapter interface accepts complete manifest and rejects partial', () => {
  const okManifest = {
    adapter_id: 'a1', adapter_version: '0.1.0',
    capabilities: ['c1'],
    input_contract: 'in.c', output_contract: 'out.c',
  };
  assert.deepStrictEqual(validateAdapterManifest(okManifest), { ok: true });

  const missing = { ...okManifest };
  delete missing.input_contract;
  assert.strictEqual(validateAdapterManifest(missing).ok, false);
});

test('W4 — adapter health result validates state', () => {
  const badHealth = { adapter_id: 'a1', state: 'dead' };
  assert.strictEqual(validateAdapterHealthResult(badHealth).ok, false);

  const goodHealth = { adapter_id: 'a1', state: 'available' };
  assert.deepStrictEqual(validateAdapterHealthResult(goodHealth), { ok: true });
});

// ---------------------------------------------------------------------------
// Approval-gate primitive
// ---------------------------------------------------------------------------
test('W4 — approval-gate primitive validates decision and requirement', () => {
  const okDecision = {
    subject: 's1', decision_state: 'approved',
    timestamp: '2026-09-01T00:00:00Z', blocking: true,
  };
  assert.deepStrictEqual(validateApprovalDecision(okDecision), { ok: true });

  const badDecision = { ...okDecision, decision_state: 'maybe' };
  assert.strictEqual(validateApprovalDecision(badDecision).ok, false);

  const okRequirement = { subject: 's1', blocking: false };
  assert.deepStrictEqual(validateApprovalRequirement(okRequirement), { ok: true });
});

// ---------------------------------------------------------------------------
// Context-validity primitive
// ---------------------------------------------------------------------------
test('W4 — context-validity primitive validates requirement and result', () => {
  const okReq = { context_ref: 'ctx-1', blocking: true, required_state: 'approved' };
  assert.deepStrictEqual(validateContextRequirement(okReq), { ok: true });

  const badReq = { context_ref: '', blocking: true };
  assert.strictEqual(validateContextRequirement(badReq).ok, false);

  const okResult = {
    overall: 'satisfied',
    requirements: [{ context_ref: 'ctx-1', state: 'satisfied' }],
  };
  assert.deepStrictEqual(validateContextValidationResult(okResult), { ok: true });

  const badResult = { overall: 'happy', requirements: [] };
  assert.strictEqual(validateContextValidationResult(badResult).ok, false);
});

// ---------------------------------------------------------------------------
// Evidence primitive
// ---------------------------------------------------------------------------
test('W4 — evidence primitive validates evidence shape and rejects bad fingerprint', () => {
  const okEvidence = {
    evidence_id: 'ev-1', source_ref: 'src-1',
    fingerprint: 'sha256:' + 'a'.repeat(64),
    observation_id: 'obs-1',
    schema_version: 1, record_version: 1,
    classifier_id: 'cls-1', classifier_version: '0.1',
    rule_id: 'r-1', standard_id: 's-1',
    created_at: '2026-09-01T00:00:00Z',
  };
  assert.deepStrictEqual(validateEvidence(okEvidence), { ok: true });

  const badFingerprint = { ...okEvidence, fingerprint: 'not-a-fingerprint' };
  assert.strictEqual(validateEvidence(badFingerprint).ok, false);

  assert.strictEqual(isEvidenceId('ev-1'), true);
  assert.strictEqual(isEvidenceId(''), false);
});

// ---------------------------------------------------------------------------
// In-memory registry
// ---------------------------------------------------------------------------
test('W4 — in-memory registry round-trips manifests', () => {
  const reg = createInMemoryVerticalRegistry([
    { vertical_id: 'v1', vertical_version: '0.1.0',
      capabilities: ['c1'], compatibility: ['core:>=0.1.0'] },
  ]);
  assert.deepStrictEqual(reg.list(), ['v1']);
  assert.ok(reg.lookup('v1'));
  assert.strictEqual(reg.compatibility('v1', 'core:>=0.1.0').satisfied, true);
  assert.deepStrictEqual(selfCheckInMemoryVerticalRegistry(reg), { ok: true });
});

test('W4 — in-memory registry rejects malformed manifest on register', () => {
  const reg = new InMemoryVerticalRegistry();
  assert.throws(() => reg.register({}), /missing required field/);
});

// ---------------------------------------------------------------------------
// Identity parity: Core vs. legacy facade. Both surfaces must return
// identical results for the same input (deterministic) and the facade
// must remain a strict re-export, not a duplicate implementation.
// ---------------------------------------------------------------------------
test('W4 — contentAddress is deterministic (same content -> same id)', () => {
  const a1 = coreContentAddress('hello world');
  const a2 = coreContentAddress('hello world');
  assert.strictEqual(a1, a2, 'Core contentAddress must be deterministic');
  assert.strictEqual(a1.startsWith('sha256:'), true);
  assert.strictEqual(a1.length, 7 + 64, 'Core contentAddress must be 7 + 64 hex chars');
});

test('W4 — contentAddress changes when content changes', () => {
  const a = coreContentAddress('hello');
  const b = coreContentAddress('world');
  assert.notStrictEqual(a, b, 'Different content must yield different ids');
});

test('W4 — contentAddress accepts Buffer and Uint8Array (not just string)', () => {
  const fromString = coreContentAddress('abc');
  const fromBuffer = coreContentAddress(Buffer.from('abc', 'utf-8'));
  const fromU8 = coreContentAddress(new Uint8Array([0x61, 0x62, 0x63]));
  assert.strictEqual(fromString, fromBuffer);
  assert.strictEqual(fromString, fromU8);
});

test('W4 — contentAddress rejects non-string/Buffer/Uint8Array inputs', () => {
  assert.throws(() => coreContentAddress(null), /string or Buffer/);
  assert.throws(() => coreContentAddress(undefined), /string or Buffer/);
  assert.throws(() => coreContentAddress(42), /string or Buffer/);
});

test('W4 — ephemeralId is a UUID v4 each invocation', () => {
  const ids = new Set();
  for (let i = 0; i < 8; i++) {
    const id = coreEphemeralId();
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      'ephemeralId must be a UUID v4');
    ids.add(id);
  }
  // Within 8 calls we expect zero collisions (UUID v4 collision is
  // astronomically improbable).
  assert.strictEqual(ids.size, 8, '8 ephemeralId calls must yield 8 distinct ids');
});

test('W4 — LABEL exports run/session/event slots', () => {
  assert.deepStrictEqual({ ...coreLABEL }, { RUN: 'run', SESSION: 'session', EVENT: 'event' });
});

test('W4 — legacy facade parity: same input -> same contentAddress', () => {
  const inputs = ['hello world', '', 'creatio-os', 'éèê'];
  for (const input of inputs) {
    const core = coreContentAddress(input);
    const facade = facadeContentAddress(input);
    assert.strictEqual(core, facade,
      `Core and facade must agree on: ${JSON.stringify(input)}`);
  }
});

test('W4 — legacy facade parity: ephemeralId is also UUID v4', () => {
  const id = facadeEphemeralId();
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('W4 — legacy facade parity: LABEL matches Core LABEL', () => {
  assert.deepStrictEqual({ ...facadeLABEL }, { ...coreLABEL });
});

test('W4 — identity is NOT random for content (no UUID-shaped contentAddress)', () => {
  const id = coreContentAddress('anything');
  assert.strictEqual(isContentAddress(id), true,
    'contentAddress must be a sha256 content address, not a UUID');
  assert.strictEqual(isEphemeralId(id), false,
    'contentAddress must NOT accidentally be a UUID v4');
});

test('W4 — content identity and ephemeral identity are independent', () => {
  // A content-addressed id is NOT ephemeral; an ephemeral id is NOT
  // a content address. The two primitives must not be confused.
  const ci = coreContentAddress('stable-content');
  const ei = coreEphemeralId();
  assert.strictEqual(isContentAddress(ci), true);
  assert.strictEqual(isEphemeralId(ei), true);
  assert.strictEqual(isContentAddress(ei), false,
    'ephemeral id must not pass contentAddress shape check');
  assert.strictEqual(isEphemeralId(ci), false,
    'content address must not pass ephemeralId shape check');
});
