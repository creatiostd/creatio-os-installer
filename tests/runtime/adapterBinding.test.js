// C09 — adapterBinding / OpenSquad compatibility boundary tests
// ============================================================================
// Proves C08 binding correction and that vertical.* does NOT infer OpenSquad.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

import {
  runtimeKeyFromBuildRef,
} from '../../src/runtime/build-reference.js';
import { executeAdmittedRequest } from '../../src/runtime/execution-runtime.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// 1. Source contains no dead resolutionBindsOpenSquad symbol; no active inference
// ---------------------------------------------------------------------------
test('C09 [1] materializer source contains no resolutionBindsOpenSquad', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'src', 'runtime', 'materializer.js'), 'utf-8');
  assert.equal(src.includes('resolutionBindsOpenSquad'), false,
    'dead function symbol must be fully removed');
  // Only comments/compatibility notes may reference old inference; active executable
  // code must not contain artifact-kind based adapter selection.
  assert.equal(src.includes('.startsWith("vertical.'), false,
    'vertical inference must not remain in active source');
  // Explicit compatibility gate is preserved (line 464-level); verify presence.
  assert.ok(src.includes('derivedOutputEmitter'),
    'explicit adapter execution seam must remain');
  // Materializer contains generic derivedOutputEmitter; zero OpenSquad-specific compatibility.
  assert.equal(src.includes('LEGACY_COMPATIBILITY_DERIVED_OUTPUT'), false,
    'Materializer must not contain legacy classification');
  assert.equal(src.includes('opensquad/compatibility.json'), false,
    'Materializer must not declare adapter-specific derived output path');
  assert.equal(src.includes('adapterBinding === "opensquad"'), false,
    'Materializer must not contain adapterBinding equality selection');
  // Explicit adapter ownership lives at adapter boundary, not Materializer.
  assert.ok(src.includes('derivedOutputEmitter'),
    'explicit derived-output emitter capability must remain');
  // Verify no executable adapter import or dynamic import of OpenSquad.
  const importLines = src.split('\n').filter(l => /import\s+.*from\s+['"][^'"]*opensquad/.test(l));
  assert.equal(importLines.length, 0, 'Materializer must not import adapter');
  assert.ok(!(src.match(/from\s+['"][^'"]*adapters\/opensquad/)),
    'Materializer must not reference adapter import path');
});

// ---------------------------------------------------------------------------
// 2. Valid resolution with vertical-style artifact, NO adapterBinding => NO emit
// ---------------------------------------------------------------------------
test('C09 [2] vertical.* resolution without adapterBinding does NOT create compatibility', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-c09-'));
  try {
    const resolution = {
      status: 'ok',
      build_ref: 'build-c09-vertical',
      resolved_artifacts: [{ provenance: 'vertical.inference', kind: 'vertical.snapshot', version: 'v1', content_identity: 'snap-01', artifact_ref: 'snap-01' }],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
      diagnostics: { layout_id: 'creatio-client-instance-v1' },
    };
    const result = await executeAdmittedRequest({
      interface_version: 'v1',
      execution_identity: { execution_id: 'c09-002', build_ref: resolution.build_ref },
      admission_proof: {
        admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
        admission_path: { readiness_evaluated: true, authorization_evaluated: true, anti_fallback_evaluated: true, routing_decided: true, binding_explicit: false },
        correlation_key: 'c09-k',
      },
      materialization_input: { build_ref: resolution.build_ref, resolver_result_ref: resolution },
      execution_binding: { executor: 'test' },
      session_requirement: { session_needed: false, session_correlation: 'sc-c09' },
      retry_correlation: { execution_id: 'c09-002', idempotency_key: 'idemp-c09' },
      provenance_constraints: { do_not_reauthorize: true, do_not_select_executor: true, do_not_select_adapter: true, do_not_create_governance: true },
    }, { instanceRoot });
    assert.equal(result.adapter_bound, null);
    // Must use contract-valid fs_key derivation; facade result never exposes physical path directly
    const fsKey = result.fs_key || runtimeKeyFromBuildRef(resolution.build_ref);
    const root = join(instanceRoot, 'runtime', 'materialized', fsKey);
    const compatPath = join(root, 'opensquad', 'compatibility.json');
    await assert.rejects(async () => readFile(compatPath), /ENOENT/);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 3. Explicit adapterBinding "opensquad" DOES emit temporary marker
// ---------------------------------------------------------------------------
test('C09 [3] explicit adapterBinding "opensquad" creates compatibility marker via adapter seam', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-c09-'));
  try {
    const resolution = {
      status: 'ok',
      build_ref: 'build-c09-explicit',
      resolved_artifacts: [],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
      diagnostics: { layout_id: 'creatio-client-instance-v1' },
    };
    // Runtime adapter execution seam (PRE-C10 M2): only explicit opensquad dispatches adapter emitter.
    const result = await executeAdmittedRequest({
      interface_version: 'v1',
      execution_identity: { execution_id: 'c09-003', build_ref: 'build-c09-explicit' },
      admission_proof: {
        admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
        admission_path: { readiness_evaluated: true, authorization_evaluated: true, anti_fallback_evaluated: true, routing_decided: true, binding_explicit: true },
        correlation_key: 'c09-k',
      },
      materialization_input: { build_ref: 'build-c09-explicit', resolver_result_ref: resolution },
      execution_binding: { executor: 'test', adapter: 'opensquad' },
      session_requirement: { session_needed: false, session_correlation: 'sc-c09' },
      retry_correlation: { execution_id: 'c09-003', idempotency_key: 'idemp-c09' },
      provenance_constraints: { do_not_reauthorize: true, do_not_select_executor: true, do_not_select_adapter: true, do_not_create_governance: true },
    }, { instanceRoot });
    assert.equal(result.adapter_bound, 'opensquad');
    assert.equal(result.status, 'completed');
    const fsKey = runtimeKeyFromBuildRef('build-c09-explicit');
    const root = join(instanceRoot, 'runtime', 'materialized', fsKey);
    const compatPath = join(root, 'opensquad', 'compatibility.json');
    const data = JSON.parse(await readFile(compatPath, 'utf-8'));
    assert.equal(data.classification, 'LEGACY_COMPATIBILITY_DERIVED_OUTPUT');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 4. Explicit non-OpenSquad adapter binding does NOT emit marker
// ---------------------------------------------------------------------------
test('C09 [4] explicit non-opensquad adapterBinding does NOT emit marker via adapter seam', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-c09-'));
  try {
    const resolution = {
      status: 'ok',
      build_ref: 'build-c09-other',
      resolved_artifacts: [],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
      diagnostics: { layout_id: 'creatio-client-instance-v1' },
    };
    // Explicit non-opensquad binding must not invoke OpenSquad adapter handler.
    await executeAdmittedRequest({
      interface_version: 'v1',
      execution_identity: { execution_id: 'c09-004', build_ref: 'build-c09-other' },
      admission_proof: {
        admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
        admission_path: { readiness_evaluated: true, authorization_evaluated: true, anti_fallback_evaluated: true, routing_decided: true, binding_explicit: true },
        correlation_key: 'c09-k',
      },
      materialization_input: { build_ref: 'build-c09-other', resolver_result_ref: resolution },
      execution_binding: { executor: 'test', adapter: 'other-adapter' },
      session_requirement: { session_needed: false, session_correlation: 'sc-c09' },
      retry_correlation: { execution_id: 'c09-004', idempotency_key: 'idemp-c09' },
      provenance_constraints: { do_not_reauthorize: true, do_not_select_executor: true, do_not_select_adapter: true, do_not_create_governance: true },
    }, { instanceRoot });
    const fsKey = runtimeKeyFromBuildRef('build-c09-other');
    const root = join(instanceRoot, 'runtime', 'materialized', fsKey);
    const compatPath = join(root, 'opensquad', 'compatibility.json');
    await assert.rejects(async () => readFile(compatPath), /ENOENT/);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 5. ExecuteAdmittedRequest propagates explicit adapterBinding and emits
// ---------------------------------------------------------------------------
test('C09 [5] ExecuteAdmittedRequest adapter="opensquad" propagates and emits', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-c09-'));
  try {
    const buildRef = 'sha256:' + 'b'.repeat(64);
    const req = {
      interface_version: 'v1',
      execution_identity: { execution_id: 'c09-001', build_ref: buildRef },
      admission_proof: {
        admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
        admission_path: {
          readiness_evaluated: true,
          authorization_evaluated: true,
          anti_fallback_evaluated: true,
          routing_decided: true,
          binding_explicit: true,
        },
        correlation_key: 'c09-k',
      },
      materialization_input: {
        build_ref: buildRef,
        resolver_result_ref: { status: 'ok', build_ref: buildRef },
      },
      execution_binding: { executor: 'test-executor', adapter: 'opensquad' },
      session_requirement: { session_needed: false, session_correlation: 'sc-c09' },
      retry_correlation: { execution_id: 'c09-001', idempotency_key: 'idemp-c09' },
      provenance_constraints: {
        do_not_reauthorize: true,
        do_not_select_executor: true,
        do_not_select_adapter: true,
        do_not_create_governance: true,
      },
    };
    const resolverResult = {
      status: 'ok',
      build_ref: buildRef,
      resolved_artifacts: [],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
      diagnostics: { layout_id: 'creatio-client-instance-v1' },
    };
    req.materialization_input.resolver_result_ref = resolverResult;
    req.materialization_input.build_ref = buildRef;
    assert.equal(req.execution_identity.build_ref, buildRef);
    assert.equal(req.materialization_input.build_ref, buildRef);
    const res = await executeAdmittedRequest(req, { instanceRoot });
    // Facade does NOT expose fs_key / materialized_root / physical paths.
    assert.equal(res.execution_id, 'c09-001');
    assert.equal(res.build_ref, buildRef);
    assert.equal(res.executor_bound, 'test-executor');
    assert.equal(res.adapter_bound, 'opensquad');
    assert.equal(res.status, 'completed');
    assert.equal(typeof res.fs_key, 'undefined', 'facade must not expose fs_key');
    assert.equal(typeof res.materialized_root, 'undefined', 'facade must not expose materialized_root');
    // Inspect isolated temporary instanceRoot filesystem only.
    const fsKey = runtimeKeyFromBuildRef(buildRef);
    const root = join(instanceRoot, 'runtime', 'materialized', fsKey);
    const compatPath = join(root, 'opensquad', 'compatibility.json');
    assert.ok(await (async () => { try { await readFile(compatPath); return true; } catch { return false; } })(), 'compat marker required for explicit opensquad');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 6. ExecuteAdmittedRequest does NOT infer OpenSquad from vertical.*
// ---------------------------------------------------------------------------
test('C09 [6] ExecuteAdmittedRequest does NOT infer opensquad from vertical.*', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-c09-'));
  try {
    const buildRef = 'sha256:' + 'c'.repeat(64);
    const req = {
      interface_version: 'v1',
      execution_identity: { execution_id: 'c09-002', build_ref: buildRef },
      admission_proof: {
        admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
        admission_path: {
          readiness_evaluated: true,
          authorization_evaluated: true,
          anti_fallback_evaluated: true,
          routing_decided: true,
          binding_explicit: true,
        },
        correlation_key: 'c09-k2',
      },
      materialization_input: {
        build_ref: buildRef,
        resolver_result_ref: { status: 'ok', build_ref: buildRef },
      },
      execution_binding: { executor: 'test-executor' },
      session_requirement: { session_needed: false, session_correlation: 'sc-c09-2' },
      retry_correlation: { execution_id: 'c09-002', idempotency_key: 'idemp-c09-2' },
      provenance_constraints: {
        do_not_reauthorize: true,
        do_not_select_executor: true,
        do_not_select_adapter: true,
        do_not_create_governance: true,
      },
    };
    req.materialization_input.resolver_result_ref = {
      status: 'ok',
      build_ref: buildRef,
      resolved_artifacts: [{ provenance: 'vertical.inference', kind: 'vertical.snapshot', version: 'v1', content_identity: 'snap-02', artifact_ref: 'snap-02' }],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
      diagnostics: { layout_id: 'creatio-client-instance-v1' },
    };
    const res = await executeAdmittedRequest(req, { instanceRoot });
    assert.equal(res.execution_id, 'c09-002');
    assert.equal(res.adapter_bound, null); // no explicit adapter => null not undefined
    assert.equal(typeof res.fs_key, 'undefined');
    assert.equal(typeof res.materialized_root, 'undefined');
    const fsKey = runtimeKeyFromBuildRef(buildRef);
    const root = join(instanceRoot, 'runtime', 'materialized', fsKey);
    const compatPath = join(root, 'opensquad', 'compatibility.json');
    await assert.rejects(async () => readFile(compatPath), /ENOENT/);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 7. Runtime result preserves C05/C08 semantics (authoritative only for Runtime Execution)
// ---------------------------------------------------------------------------
test('C09 [7] runtime result preserves C05/C08 semantics', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-c09-'));
  try {
    const buildRef = 'sha256:' + 'd'.repeat(64);
    const req = {
      interface_version: 'v1',
      execution_identity: { execution_id: 'c09-003', build_ref: buildRef },
      admission_proof: {
        admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
        admission_path: {
          readiness_evaluated: true,
          authorization_evaluated: true,
          anti_fallback_evaluated: true,
          routing_decided: true,
          binding_explicit: true,
        },
        correlation_key: 'c09-k3',
      },
      materialization_input: {
        build_ref: buildRef,
        resolver_result_ref: { status: 'ok', build_ref: buildRef },
      },
      execution_binding: { executor: 'test-executor', adapter: 'other-adapter' },
      session_requirement: { session_needed: false, session_correlation: 'sc-c09-3' },
      retry_correlation: { execution_id: 'c09-003', idempotency_key: 'idemp-c09-3' },
      provenance_constraints: {
        do_not_reauthorize: true,
        do_not_select_executor: true,
        do_not_select_adapter: true,
        do_not_create_governance: true,
      },
    };
    req.materialization_input.resolver_result_ref = {
      status: 'ok',
      build_ref: buildRef,
      resolved_artifacts: [],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
      diagnostics: { layout_id: 'creatio-client-instance-v1' },
    };
    const result = await executeAdmittedRequest(req, { instanceRoot });
    // RUNTIME_EXECUTION_RESULT_V1 authoritative for runtime execution only.
    assert.equal(result.execution_id, 'c09-003');
    assert.equal(result.build_ref, buildRef);
    assert.equal(result.executor_bound, 'test-executor');
    assert.equal(result.adapter_bound, 'other-adapter');
    assert.equal(result.status, 'completed');
    // Must NOT expose internal physical Runtime identity.
    assert.equal(typeof result.fs_key, 'undefined', 'fs_key not exposed');
    assert.equal(typeof result.materialized_root, 'undefined', 'materialized_root not exposed');
    // Must NOT claim authority over deliverable/review/qa/governance/work.
    for (const forbidden of ['work', 'deliverable', 'review', 'qa', 'governance']) {
      assert.ok(!(forbidden in result), `result must not expose ${forbidden}`);
    }
    // Confirm no deliverable/review/qa/governance/work decision authority.
    assert.ok(!(result.deliverable_authority || result.review_authority || result.qa_authority || result.governance_authority || result.work_decision_authority),
      'no non-runtime authority fields allowed');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 8. All state remains under temporary instanceRoot (isolation)
// ---------------------------------------------------------------------------
test('C09 [8] all test state remains under temporary instanceRoot', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-c09-'));
  try {
    const resolution = {
      status: 'ok',
      build_ref: 'build-c09-root',
      resolved_artifacts: [],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
      diagnostics: { layout_id: 'creatio-client-instance-v1' },
    };
    const result = await executeAdmittedRequest({
      interface_version: 'v1',
      execution_identity: { execution_id: 'c09-008', build_ref: resolution.build_ref },
      admission_proof: {
        admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
        admission_path: { readiness_evaluated: true, authorization_evaluated: true, anti_fallback_evaluated: true, routing_decided: true, binding_explicit: false },
        correlation_key: 'c09-k',
      },
      materialization_input: { build_ref: resolution.build_ref, resolver_result_ref: resolution },
      execution_binding: { executor: 'test' },
      session_requirement: { session_needed: false, session_correlation: 'sc-c09' },
      retry_correlation: { execution_id: 'c09-008', idempotency_key: 'idemp-c09' },
      provenance_constraints: { do_not_reauthorize: true, do_not_select_executor: true, do_not_select_adapter: true, do_not_create_governance: true },
    }, { instanceRoot });
    assert.equal(result.status, 'completed');
    const runtimeDir = join(instanceRoot, 'runtime');
    await assert.doesNotReject(async () => readdir(runtimeDir));
    // All materialized state must be under the isolated temporary root.
    const fsKey = result.fs_key || runtimeKeyFromBuildRef(resolution.build_ref);
    const materializedDir = join(instanceRoot, 'runtime', 'materialized', fsKey);
    const info = await stat(materializedDir).catch(() => null);
    assert.ok(info && info.isDirectory(), 'materialized tree must exist under temporary instanceRoot');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
