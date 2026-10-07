// P5-WU1 — Production orchestration inventory and contract freeze
// ============================================================================
// Deterministic characterization and boundary tests. No production code is
// changed by P5-WU1; these tests pin the certified baseline so P5-WU2 can only
// extend it additively. See
// docs/architecture/phase5-p5-wu1-orchestration-inventory-and-contract-freeze-001.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { executeAdmittedRequest } from '../../src/runtime/execution-runtime.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');

function jsFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...jsFiles(p));
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

function importSpecifiers(file) {
  const src = readFileSync(file, 'utf-8');
  const specs = [];
  const re = /(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  let m;
  while ((m = re.exec(src)) !== null) specs.push(m[1] || m[2]);
  return specs;
}

function offenders(fromDir, forbidden) {
  const bad = [];
  for (const file of jsFiles(join(REPO, fromDir))) {
    for (const spec of importSpecifiers(file)) {
      if (forbidden.some((f) => spec.includes(f))) {
        bad.push(`${relative(REPO, file)} -> ${spec}`);
      }
    }
  }
  return bad;
}

const FROZEN_REQUEST_BLOCKS = Object.freeze([
  'interface_version',
  'execution_identity',
  'admission_proof',
  'materialization_input',
  'execution_binding',
  'session_requirement',
  'retry_correlation',
  'provenance_constraints',
]);

// Certified facade result keys. The contract §10 names are mapped in the
// P5-WU1 document; this test detects silent drift. P5-WU2 D2 additively
// added materialization_status, allowed_output_references and provenance
// to the pre-WU2 baseline (adapter_bound, build_ref, execution_id,
// executor_bound, interface_version, session_id, status) — the facade
// itself carries this addition, not the WU2 composer.
const FACADE_RESULT_KEYS = Object.freeze([
  'adapter_bound',
  'allowed_output_references',
  'build_ref',
  'execution_id',
  'executor_bound',
  'interface_version',
  'materialization_status',
  'provenance',
  'session_id',
  'status',
]);
const FACADE_FAILURE_KEYS = Object.freeze(['detail', 'execution_id', 'failure_code', 'stage']);

function admittedRequest() {
  const buildRef = 'sha256:' + 'b'.repeat(64);
  return {
    interface_version: 'v1',
    execution_identity: { execution_id: 'exec-p5wu1-001', build_ref: buildRef },
    admission_proof: {
      admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
      admission_path: {
        readiness_evaluated: true,
        authorization_evaluated: true,
        anti_fallback_evaluated: true,
        routing_decided: true,
        binding_explicit: true,
      },
      correlation_key: 'adm-p5wu1-001',
    },
    materialization_input: {
      build_ref: buildRef,
      // Deliberately not a valid Core ResolverResult: forces the operational
      // failure path deterministically without touching real instance data.
      resolver_result_ref: { status: 'ok', build_ref: buildRef },
    },
    execution_binding: { executor: 'executor-p5wu1' },
    session_requirement: { session_needed: false, session_correlation: 'sc-p5wu1-001' },
    retry_correlation: { execution_id: 'exec-p5wu1-001', idempotency_key: 'idem-p5wu1-001' },
    provenance_constraints: {
      do_not_reauthorize: true,
      do_not_select_executor: true,
      do_not_select_adapter: true,
      do_not_create_governance: true,
    },
  };
}

test('P5-WU1 [boundary] Runtime and Resolver never import Execution Control or Product Operations', () => {
  const bad = [
    ...offenders('src/runtime', ['execution-control', 'product-operations']),
    ...offenders('src/resolution', ['execution-control', 'runtime/']),
  ];
  assert.deepEqual(bad, [], `forbidden upward imports:\n${bad.join('\n')}`);
});

test('P5-WU1 [boundary] Product Operations never imports the Runtime execution facade or materializer', () => {
  const bad = offenders('src/product-operations', ['runtime/execution-runtime', 'runtime/materializer']);
  assert.deepEqual(bad, [], `Product Operations must reach Runtime only through Execution Control:\n${bad.join('\n')}`);
});

test('P5-WU1 [boundary] no production module calls executeAdmittedRequest yet (WU2 is net-new orchestration)', () => {
  const callers = [];
  for (const file of jsFiles(join(REPO, 'src'))) {
    const rel = relative(REPO, file);
    if (rel === join('src', 'runtime', 'execution-runtime.js')) continue;
    if (readFileSync(file, 'utf-8').includes('executeAdmittedRequest')) callers.push(rel);
  }
  // When P5-WU2 adds the Execution Control composer, this list must contain
  // exactly that composer under src/execution-control/ and nothing else.
  assert.ok(
    callers.every((c) => c.startsWith(join('src', 'execution-control') + '/')),
    `only Execution Control may call the facade:\n${callers.join('\n')}`,
  );
});

test('P5-WU1 [request] frozen minimum request blocks are all mandatory at the facade', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu1-'));
  try {
    for (const block of FROZEN_REQUEST_BLOCKS) {
      const req = admittedRequest();
      delete req[block];
      await assert.rejects(
        () => executeAdmittedRequest(req, { instanceRoot }),
        /ExecuteAdmittedRequest/,
        `missing ${block} must be rejected structurally`,
      );
    }
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU1 [request] physical Runtime key never crosses the boundary', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu1-'));
  try {
    const top = admittedRequest();
    top.fs_key = 'b'.repeat(64);
    await assert.rejects(() => executeAdmittedRequest(top, { instanceRoot }), /fs_key not permitted/);
    const nested = admittedRequest();
    nested.execution_identity.fs_key = 'b'.repeat(64);
    await assert.rejects(() => executeAdmittedRequest(nested, { instanceRoot }), /fs_key not permitted/);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU1 [request] adapter is never inferred when execution_binding omits it', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu1-'));
  try {
    const result = await executeAdmittedRequest(admittedRequest(), { instanceRoot });
    assert.equal(result.adapter_bound, null);
    assert.equal(result.executor_bound, 'executor-p5wu1');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU1 [result] certified facade result shape is characterized (baseline for WU2 mapping)', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu1-'));
  try {
    const result = await executeAdmittedRequest(admittedRequest(), { instanceRoot });
    assert.equal(result.status, 'failed');
    const { failure, ...rest } = result;
    assert.deepEqual(Object.keys(rest).sort(), [...FACADE_RESULT_KEYS]);
    assert.deepEqual(Object.keys(failure).sort(), [...FACADE_FAILURE_KEYS]);
    assert.equal(failure.stage, 'materialize');
    assert.equal(result.materialization_status, 'not_materialized');
    assert.ok(Array.isArray(result.allowed_output_references));
    assert.equal(result.provenance.admission_marker, 'EXECUTION_CONTROL_ADMITTED_V1');
    assert.equal(result.provenance.failure_stage, 'materialize');
    assert.equal(result.session_id, null, 'no session manufactured when session_needed is false');
    assert.equal('fs_key' in result, false);
    const serialized = JSON.stringify(result);
    assert.equal(serialized.includes('"fs_key"'), false, 'no fs_key in nested result fields');
    assert.equal(serialized.includes(instanceRoot), false, 'no instance physical path in result');
    assert.equal(serialized.includes('/runtime/materialized/'), false, 'no materialized physical path in result');
    assert.equal(serialized.includes('b'.repeat(64) + '/'), false, 'no physical path in result');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU1 [identity] execution_id, build_ref and correlation_key stay distinct and preserved', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu1-'));
  try {
    const req = admittedRequest();
    const ids = [
      req.execution_identity.execution_id,
      req.execution_identity.build_ref,
      req.admission_proof.correlation_key,
      req.session_requirement.session_correlation,
      req.retry_correlation.idempotency_key,
    ];
    assert.equal(new Set(ids).size, ids.length, 'fixture identifiers must be pairwise distinct');
    const result = await executeAdmittedRequest(req, { instanceRoot });
    assert.equal(result.execution_id, req.execution_identity.execution_id);
    assert.equal(result.build_ref, req.execution_identity.build_ref);
    assert.notEqual(result.execution_id, req.admission_proof.correlation_key);
    // Runtime must not echo admission evidence back as its own identity.
    assert.equal(JSON.stringify(result).includes(req.admission_proof.correlation_key), false);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU1 [identity] mismatched build_ref or retry execution_id is rejected, never reconciled', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu1-'));
  try {
    const a = admittedRequest();
    a.materialization_input.build_ref = 'sha256:' + 'c'.repeat(64);
    await assert.rejects(() => executeAdmittedRequest(a, { instanceRoot }), /must match execution_identity.build_ref/);
    const b = admittedRequest();
    b.retry_correlation.execution_id = 'exec-other';
    await assert.rejects(() => executeAdmittedRequest(b, { instanceRoot }), /must match execution_identity.execution_id/);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
