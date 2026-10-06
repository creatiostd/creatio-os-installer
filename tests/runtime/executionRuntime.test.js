import { describe, test } from 'node:test';
import assert from 'node:assert';
import { executeAdmittedRequest } from '../../src/runtime/execution-runtime.js';
import fs from 'fs';
import path from 'path';

describe('C05 — ExecuteAdmittedRequest', () => {
  const validRequest = () => ({
    interface_version: 'v1',
    execution_identity: {
      execution_id: 'exec-001',
      build_ref: 'sha256:' + 'a'.repeat(64),
    },
    admission_proof: {
      admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
      admission_path: {
        readiness_evaluated: true,
        authorization_evaluated: true,
        anti_fallback_evaluated: true,
        routing_decided: true,
        binding_explicit: true,
      },
      correlation_key: 'corr-001',
    },
    materialization_input: {
      build_ref: 'sha256:' + 'a'.repeat(64),
      resolver_result_ref: {
        status: 'ok',
        build_ref: 'sha256:' + 'a'.repeat(64),
        resolved_artifacts: [],
        unmet_requirements: [],
        unresolved_artifacts: [],
        conflicts: [],
        diagnostics: { layout_id: 'creatio-client-instance-v1' },
      },
    },
    execution_binding: {
      executor: 'executor-a',
      adapter: 'adapter-b',
    },
    session_requirement: {
      session_needed: false,
      session_correlation: 'sc-001',
    },
    retry_correlation: {
      execution_id: 'exec-001',
      idempotency_key: 'idemp-001',
    },
    provenance_constraints: {
      do_not_reauthorize: true,
      do_not_select_executor: true,
      do_not_select_adapter: true,
      do_not_create_governance: true,
    },
  });

  test('valid admitted request reaches Runtime through ExecuteAdmittedRequest', async () => {
    const req = validRequest();
    // We don't have real instance/file setup; facade validates and attempts materialization.
    // At minimum it must not throw structural errors and preserve identity.
    const result = await executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() });
    assert.strictEqual(result.interface_version, 'v1');
    assert.strictEqual(result.execution_id, 'exec-001');
    assert.strictEqual(result.status, 'completed');
    assert.strictEqual(result.materialization_status, 'materialized');
    assert.ok(result.allowed_output_references.some(
      (ref) => ref.kind === 'runtime-materialized-build' && ref.build_ref === req.execution_identity.build_ref,
    ));
    assert.strictEqual(result.provenance.admission_marker, 'EXECUTION_CONTROL_ADMITTED_V1');
  });

  test('execution_id is preserved', async () => {
    const req = validRequest();
    const result = await executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() });
    assert.strictEqual(result.execution_id, req.execution_identity.execution_id);
  });

  test('semantic build_ref is preserved', async () => {
    const req = validRequest();
    const result = await executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() });
    assert.strictEqual(result.build_ref, req.execution_identity.build_ref);
  });

  test('fs_key is not accepted as caller authority', async () => {
    const req = validRequest();
    req.execution_identity.fs_key = 'badfs';
    await assert.rejects(async () => executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() }), /fs_key not permitted/);
  });

  test('fs_key is not exposed as facade identity/result', async () => {
    const req = validRequest();
    const result = await executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() });
    assert.strictEqual('fs_key' in result, false);
    const serialized = JSON.stringify(result);
    assert.strictEqual(serialized.includes('"fs_key"'), false);
    assert.strictEqual(serialized.includes('materialized_root'), false);
    assert.strictEqual(serialized.includes('/runtime/materialized/'), false);
  });

  test('required structural admission evidence is validated', async () => {
    const req = validRequest();
    delete req.admission_proof;
    await assert.rejects(async () => executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() }), /admission_proof required/);
  });

  test('facade does not perform business reauthorization', async () => {
    const req = validRequest();
    req.provenance_constraints.do_not_reauthorize = false;
    await assert.rejects(async () => executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() }), /do_not_reauthorize must be true/);
  });

  test('facade does not choose/fallback to another executor', async () => {
    const req = validRequest();
    req.execution_binding.executor = '';
    await assert.rejects(async () => executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() }), /execution_binding.executor required/);
  });

  test('explicit executor/adapter binding is consumed, not inferred', async () => {
    const req = validRequest();
    req.execution_binding.adapter = 'explicit-adapter';
    const result = await executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() });
    assert.strictEqual(result.adapter_bound, 'explicit-adapter');
    assert.strictEqual(result.executor_bound, 'executor-a');
  });

  test('explicit null adapter is accepted as no adapter binding', async () => {
    const req = validRequest();
    req.execution_binding.adapter = null;
    const result = await executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() });
    assert.strictEqual(result.adapter_bound, null);
    assert.strictEqual(result.executor_bound, 'executor-a');
  });

  test('Runtime result does not become Deliverable/Review/QA/Governance authority', async () => {
    const req = validRequest();
    const result = await executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() });
    assert.strictEqual('deliverable' in result, false);
    assert.strictEqual('review' in result, false);
    assert.strictEqual('governance' in result, false);
    assert.strictEqual('qa' in result, false);
  });

  test('session_id remains Runtime-owned when session is requested', async () => {
    const req = validRequest();
    req.session_requirement.session_needed = true;
    // Materialization will create session; result should reflect Runtime-owned id
    const result = await executeAdmittedRequest(req, { instanceRoot: '/tmp/creatio-test-' + Date.now() });
    // If session created, session_id should be present; if not, null
    assert.ok(result.session_id === null || typeof result.session_id === 'string');
  });

  test('failure is shaped as Runtime operational provenance', async () => {
    const req = validRequest();
    req.context_requirements = [{ context_ref: 'ctx-drift-01', selected: true }];
    req.materialization_input.resolver_result_ref = {
      status: 'ok',
      build_ref: req.execution_identity.build_ref,
      resolved_artifacts: [],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
    };
    const instanceRoot = '/tmp/creatio-test-' + Date.now();
    fs.mkdirSync(path.join(instanceRoot, 'domain', 'canonical-context'), { recursive: true });
    fs.writeFileSync(path.join(instanceRoot, 'domain', 'canonical-context', 'ctx-drift-01'), 'original-content');
    fs.mkdirSync(path.join(instanceRoot, 'runtime', 'builds'), { recursive: true });
    const fsKey = req.execution_identity.build_ref.replace('sha256:', '');
    fs.writeFileSync(path.join(instanceRoot, 'runtime', 'builds', fsKey + '.json'), JSON.stringify({
      schema: 'creatio.runtime.build-record/v1',
      build_ref: req.execution_identity.build_ref,
      fs_key: fsKey,
      materializer_version: '0.1.0',
      materializer: 'src/runtime/materializer.js',
      created_at: new Date().toISOString(),
      provenance: {
        resolution_status: 'ok',
        resolution_build_ref: req.execution_identity.build_ref,
        resolution_diagnostics: { layout_id: 'original' },
        selected_artifact_count: 0,
        selected_artifact_kinds: [],
        selected_artifact_identities: [],
      },
    }));
    const result = await executeAdmittedRequest(req, { instanceRoot });
    assert.strictEqual(result.status, 'failed');
    assert.strictEqual(result.materialization_status, 'not_materialized');
    assert.strictEqual(result.execution_id, req.execution_identity.execution_id);
    assert.strictEqual(result.build_ref, req.execution_identity.build_ref);
    assert.ok(result.failure, 'failure should be present');
    assert.strictEqual(result.provenance.failure_stage, 'materialize');
    assert.strictEqual(typeof result.failure.failure_code, 'string');
    assert.strictEqual(typeof result.failure.detail, 'string');
    assert.strictEqual(result.session_id, null);
    const serialized = JSON.stringify(result);
    assert.strictEqual(serialized.includes('"fs_key"'), false);
    assert.strictEqual(serialized.includes('materialized_root'), false);
    assert.strictEqual(serialized.includes(instanceRoot), false);
  });

  // C10 — supported facade uniqueness: executeAdmittedRequest is the unique
  // admitted-execution export of the Runtime execution facade.
  // Internal MaterializeResolution remains independently protected by W18 [G].
  test('C10 facade uniqueness: executeAdmittedRequest is unique supported execution export', async () => {
    const runtimeModule = await import('../../src/runtime/execution-runtime.js');
    const namedExports = Object.keys(runtimeModule).filter(k => typeof runtimeModule[k] === 'function');
    assert.strictEqual(namedExports.filter(k => k === 'executeAdmittedRequest').length, 1, 'executeAdmittedRequest must be present');
    assert.strictEqual(namedExports.length, 1, 'execution-runtime facade must expose exactly one supported execution export');
  });
});
