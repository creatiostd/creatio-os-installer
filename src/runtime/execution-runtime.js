// C05 — Runtime Execution Facade
// ============================================================================
// ExecuteAdmittedRequest — specific admitted-execution facade.
// Follows exact ADMITTED_EXECUTION_REQUEST_V1 / RUNTIME_EXECUTION_RESULT_V1.
// Keeps fs_key fully Runtime-internal; does NOT authorize, select executor,
// infer adapter, create Deliverables/Review/QA/Governance, or expose fs_key.
// ============================================================================
import { materializeResolution, openSession, recordFailure } from './materializer.js';
import { runtimeKeyFromBuildRef } from './build-reference.js';
import { emitLegacyCompatibilityArtifact } from '../../adapters/opensquad/opensquad.js';
import { validateExecutionContextBinding } from '../../platform-core/public/contracts/context-memory.contract.js';
import {
  claimExecution,
  claimExecutionSideEffect,
  commitExecutionSideEffect,
  completeExecution,
  readExecutionRecord,
  recordExecutionFailure,
  recordExecutionSession,
  recordExecutionTransition,
  startExecutionAttempt,
} from './execution-journal.js';

const TERMINAL_OPERATIONAL_FAILURES = new Set([
  'CREATIO_RUNTIME_BUILD_INTEGRITY_CONFLICT',
  'CREATIO_RUNTIME_CONTEXT_DRIFT',
  'CREATIO_RUNTIME_EXECUTION_IDEMPOTENCY_CONFLICT',
  'CREATIO_RUNTIME_EXECUTION_IDENTITY_CONFLICT',
]);

async function runFaultHook(options, point, detail = null) {
  if (typeof options?.faultInjection !== 'function') return;
  await options.faultInjection(point, detail);
}

function publicFailureDetail(error, { instanceRoot, buildRef }) {
  const detail = error?.message || String(error);
  let fsKey = null;
  try {
    fsKey = runtimeKeyFromBuildRef(buildRef);
  } catch {
    // Invalid build identity is handled elsewhere; do not let sanitization
    // introduce another failure while shaping operational provenance.
  }
  const exposesRuntimePath = (
    (instanceRoot && detail.includes(instanceRoot))
    || detail.includes('/runtime/')
    || detail.includes('\\runtime\\')
    || (fsKey && detail.includes(fsKey))
  );
  if (exposesRuntimePath) {
    return 'Runtime materialization failed; inspect Runtime failure records for operational detail.';
  }
  return detail;
}

export async function executeAdmittedRequest(request, options = {}) {
  // Structural validation of ADMITTED_EXECUTION_REQUEST_V1
  if (!request || typeof request !== 'object') {
    throw new Error('ExecuteAdmittedRequest: request must be object');
  }
  if (request.interface_version !== 'v1') {
    throw new Error('ExecuteAdmittedRequest: interface_version must be v1');
  }
  if (!request.execution_identity || typeof request.execution_identity !== 'object') {
    throw new Error('ExecuteAdmittedRequest: execution_identity required');
  }
  if (typeof request.execution_identity.execution_id !== 'string' || request.execution_identity.execution_id.length === 0) {
    throw new Error('ExecuteAdmittedRequest: execution_identity.execution_id required');
  }
  if (typeof request.execution_identity.build_ref !== 'string' || request.execution_identity.build_ref.length === 0) {
    throw new Error('ExecuteAdmittedRequest: execution_identity.build_ref required');
  }
  // fs_key must NOT be accepted as caller authority
  if ('fs_key' in request || (request.execution_identity && typeof request.execution_identity.fs_key !== 'undefined')) {
    throw new Error('ExecuteAdmittedRequest: fs_key not permitted as caller input');
  }
  // Admission proof — structural evidence only, no reauthorization
  if (!request.admission_proof || typeof request.admission_proof !== 'object') {
    throw new Error('ExecuteAdmittedRequest: admission_proof required');
  }
  if (request.admission_proof.admission_marker !== 'EXECUTION_CONTROL_ADMITTED_V1') {
    throw new Error('ExecuteAdmittedRequest: admission_marker must be EXECUTION_CONTROL_ADMITTED_V1');
  }
  if (!request.admission_proof.admission_path || typeof request.admission_proof.admission_path !== 'object') {
    throw new Error('ExecuteAdmittedRequest: admission_path required');
  }
  // Validate that structural evidence fields are booleans (not just present)
  const path = request.admission_proof.admission_path;
  if (typeof path.readiness_evaluated !== 'boolean' || typeof path.authorization_evaluated !== 'boolean' || typeof path.anti_fallback_evaluated !== 'boolean' || typeof path.routing_decided !== 'boolean' || typeof path.binding_explicit !== 'boolean') {
    throw new Error('ExecuteAdmittedRequest: admission_path fields must be boolean');
  }
  // Materialization input — semantic build_ref only, no fs_key
  if (!request.materialization_input || typeof request.materialization_input !== 'object') {
    throw new Error('ExecuteAdmittedRequest: materialization_input required');
  }
  if (typeof request.materialization_input.build_ref !== 'string' || request.materialization_input.build_ref.length === 0) {
    throw new Error('ExecuteAdmittedRequest: materialization_input.build_ref required');
  }
  if (request.materialization_input.build_ref !== request.execution_identity.build_ref) {
    throw new Error('ExecuteAdmittedRequest: materialization_input.build_ref must match execution_identity.build_ref');
  }
  // Must carry validated Resolver result/reference; Runtime verifies provenance, does not recompute
  if (!request.materialization_input.resolver_result_ref) {
    throw new Error('ExecuteAdmittedRequest: materialization_input.resolver_result_ref required');
  }
  if (request.execution_context !== undefined) {
    if (!request.client_identity || typeof request.client_identity !== 'object') {
      throw new Error('ExecuteAdmittedRequest: client_identity required when execution_context is provided');
    }
    if (typeof request.client_identity.client_slug !== 'string' || request.client_identity.client_slug.length === 0) {
      throw new Error('ExecuteAdmittedRequest: client_identity.client_slug required when execution_context is provided');
    }
    const contextCheck = validateExecutionContextBinding(request.execution_context);
    if (!contextCheck.ok) {
      throw new Error('ExecuteAdmittedRequest: execution_context invalid: ' + contextCheck.reason);
    }
    if (request.execution_context.client_slug !== request.client_identity.client_slug) {
      throw new Error('ExecuteAdmittedRequest: execution_context client_slug must match client_identity.client_slug');
    }
  }
  // Execution binding — explicit selected executor; must NOT infer adapter
  if (!request.execution_binding || typeof request.execution_binding !== 'object') {
    throw new Error('ExecuteAdmittedRequest: execution_binding required');
  }
  if (typeof request.execution_binding.executor !== 'string' || request.execution_binding.executor.length === 0) {
    throw new Error('ExecuteAdmittedRequest: execution_binding.executor required');
  }
  // Adapter is optional only when no adapter boundary needed; when provided, must be explicit
  if (request.execution_binding.adapter !== undefined && request.execution_binding.adapter !== null && (typeof request.execution_binding.adapter !== 'string' || request.execution_binding.adapter.length === 0)) {
    throw new Error('ExecuteAdmittedRequest: execution_binding.adapter must be non-empty string when provided');
  }
  // Session requirement preserved
  if (!request.session_requirement || typeof request.session_requirement !== 'object') {
    throw new Error('ExecuteAdmittedRequest: session_requirement required');
  }
  if (typeof request.session_requirement.session_needed !== 'boolean') {
    throw new Error('ExecuteAdmittedRequest: session_requirement.session_needed must be boolean');
  }
  // Retry correlation preserved
  if (!request.retry_correlation || typeof request.retry_correlation !== 'object') {
    throw new Error('ExecuteAdmittedRequest: retry_correlation required');
  }
  if (typeof request.retry_correlation.execution_id !== 'string' || request.retry_correlation.execution_id.length === 0) {
    throw new Error('ExecuteAdmittedRequest: retry_correlation.execution_id required');
  }
  if (request.retry_correlation.execution_id !== request.execution_identity.execution_id) {
    // Retry correlation mismatch is structural; propagate to caller.
    throw new Error('ExecuteAdmittedRequest: retry_correlation.execution_id must match execution_identity.execution_id');
  }
  if (typeof request.retry_correlation.idempotency_key !== 'string' || request.retry_correlation.idempotency_key.length === 0) {
    throw new Error('ExecuteAdmittedRequest: retry_correlation.idempotency_key required');
  }
  // Provenance constraints — Runtime must not independently authorize/select
  if (!request.provenance_constraints || typeof request.provenance_constraints !== 'object') {
    throw new Error('ExecuteAdmittedRequest: provenance_constraints required');
  }
  if (request.provenance_constraints.do_not_reauthorize !== true) {
    throw new Error('ExecuteAdmittedRequest: provenance_constraints.do_not_reauthorize must be true');
  }
  if (request.provenance_constraints.do_not_select_executor !== true) {
    throw new Error('ExecuteAdmittedRequest: provenance_constraints.do_not_select_executor must be true');
  }
  if (request.provenance_constraints.do_not_select_adapter !== true) {
    throw new Error('ExecuteAdmittedRequest: provenance_constraints.do_not_select_adapter must be true');
  }
  if (request.provenance_constraints.do_not_create_governance !== true) {
    throw new Error('ExecuteAdmittedRequest: provenance_constraints.do_not_create_governance must be true');
  }
  if (request.execution_context !== undefined) {
    if (request.provenance_constraints.context_read_only !== true) {
      throw new Error('ExecuteAdmittedRequest: provenance_constraints.context_read_only must be true');
    }
    if (request.provenance_constraints.do_not_promote_context !== true) {
      throw new Error('ExecuteAdmittedRequest: provenance_constraints.do_not_promote_context must be true');
    }
  }

  // Preserve execution_id correlation; keep fs_key fully internal
  const executionId = request.execution_identity.execution_id;
  const buildRef = request.execution_identity.build_ref;

  // Instance root is invocation-local Runtime operational context; must be non-empty
  const instanceRoot = options && typeof options.instanceRoot === 'string' ? options.instanceRoot : null;
  if (!instanceRoot || typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw new Error('executeAdmittedRequest: instanceRoot required as invocation-local Runtime operational context');
  }
  const executionNow = options?.now || new Date().toISOString();
  const claim = await claimExecution({ instanceRoot, request, now: executionNow });
  if ((claim.record.state === 'terminal' || claim.record.state === 'failed') && claim.record.result_snapshot) {
    return structuredClone(claim.record.result_snapshot);
  }
  await startExecutionAttempt({ instanceRoot, executionId, now: executionNow });
  // Consume explicit binder; must NOT infer adapter from Vertical/artifact/build_ref
  const executor = request.execution_binding.executor;
  const adapter = request.execution_binding.adapter;
  const stableMaterializationTime = claim.record.created_at || executionNow;
  const stableSessionId = request.session_requirement.session_needed
    ? (claim.record.session_id || `session-${executionId}`)
    : null;

  // We preserve session/retry semantics defined by accepted V1 contract
  // Structural admission errors (invalid admission_path, missing binding) must
  // be caught by caller; only runtime operational failures arrive here.

  let result = {
    interface_version: 'v1',
    execution_id: executionId,
    status: 'pending',
    build_ref: buildRef,
    session_id: null,
    executor_bound: executor,
    adapter_bound: adapter || null,
    materialization_status: 'not_materialized',
    allowed_output_references: [],
    provenance: {
      execution_id: executionId,
      admission_marker: request.admission_proof.admission_marker,
      materialization_input_verified: true,
      resolution_status: request.materialization_input.resolver_result_ref?.status || null,
      context_binding_id: request.execution_context?.binding_id || null,
      context_resolution_id: request.execution_context?.resolution_id || null,
      materializer_status: null,
      session_disposition: request.session_requirement.session_needed ? 'requested' : 'not_requested',
      failure_stage: null,
    },
    failure: null,
  };

  try {
    await runFaultHook(options, 'execution-claim-persisted', { execution_id: executionId });

    // Structural admission errors must propagate to caller; only materialization failures
    // are caught and shaped as operational provenance.
    // Materialize using semantic build_ref only; fs_key derived internally
    const matOptions = {
      request: request.materialization_input.resolver_result_ref?.request,
      now: stableMaterializationTime,
      session: Boolean(request.session_requirement.session_needed),
      sessionId: stableSessionId,
      adapterBinding: adapter || null,
      transitionHook: async (event, detail) => {
        if (event === 'session-persisted' && detail?.session_id) {
          await recordExecutionSession({
            instanceRoot,
            executionId,
            sessionId: detail.session_id,
            now: executionNow,
          });
        } else {
          await recordExecutionTransition({
            instanceRoot,
            executionId,
            event,
            phase: event,
            detail,
            now: executionNow,
          });
        }
        await runFaultHook(options, event, { execution_id: executionId, ...detail });
      },
    };
    if (adapter === 'opensquad') {
      matOptions.derivedOutputEmitter = async ({ materializedRoot, buildRef, generatedAt, materializerVersion }) => {
        const sideEffectClaim = await claimExecutionSideEffect({
          instanceRoot,
          executionId,
          now: executionNow,
        });
        if (sideEffectClaim.status === 'committed') {
          return sideEffectClaim.receipt;
        }
        if (sideEffectClaim.status === 'ambiguous') {
          const err = new Error('external adapter side effect has a durable claim without a receipt; automatic replay is refused');
          err.code = 'CREATIO_RUNTIME_SIDE_EFFECT_AMBIGUOUS';
          throw err;
        }

        await runFaultHook(options, 'side-effect-claim-persisted', { execution_id: executionId });
        const emitter = typeof options.derivedOutputEmitter === 'function'
          ? options.derivedOutputEmitter
          : emitLegacyCompatibilityArtifact;
        const receipt = await emitter({ materializedRoot, buildRef, generatedAt, materializerVersion });
        await runFaultHook(options, 'side-effect-invoked-before-receipt', { execution_id: executionId });
        await commitExecutionSideEffect({
          instanceRoot,
          executionId,
          receipt,
          now: executionNow,
        });
        await runFaultHook(options, 'side-effect-receipt-persisted', { execution_id: executionId });
        return receipt;
      };
    }

    const matResult = await materializeResolution(instanceRoot, request.materialization_input.resolver_result_ref, matOptions);

    result.status = matResult.ok ? 'completed' : 'failed';
    result.build_ref = matResult.build_ref || buildRef;
    result.materialization_status = matResult.ok ? 'materialized' : 'not_materialized';
    result.provenance.materializer_status = matResult.status || null;
    if (matResult.ok) {
      result.allowed_output_references.push({
        kind: 'runtime-materialized-build',
        build_ref: result.build_ref,
      });
    }
    // fs_key kept fully internal — must NOT be exposed as result identity
    // Session owned by Runtime when requested
    if (matResult.session) {
      result.session_id = matResult.session.session_id;
      result.provenance.session_disposition = 'created';
      result.allowed_output_references.push({
        kind: 'runtime-session',
        session_id: result.session_id,
      });
    } else if (request.session_requirement.session_needed) {
      result.provenance.session_disposition = 'not_created';
    }
  } catch (err) {
    result.status = 'failed';
    result.materialization_status = 'not_materialized';
    result.provenance.failure_stage = 'materialize';
    const internalFailureDetail = err.message || String(err);
    // Structured operational failure semantics — never business decision / governance
    result.failure = {
      failure_code: err.code || 'CREATIO_RUNTIME_EXECUTION_FAILURE',
      stage: 'materialize',
      detail: publicFailureDetail(err, { instanceRoot, buildRef }),
      execution_id: executionId,
    };
    // Failure provenance: operational only; session only when explicitly required
    if (request.session_requirement && request.session_requirement.session_needed) {
      try {
        const latestExecution = await readExecutionRecord(instanceRoot, executionId);
        const failureSessionId = latestExecution?.session_id || stableSessionId;
        const session = await openSession({
          instanceRoot,
          buildRef,
          now: executionNow,
          sessionId: failureSessionId,
        });
        await recordExecutionSession({
          instanceRoot,
          executionId,
          sessionId: session.session_id,
          now: executionNow,
        });
        await recordFailure({
          instanceRoot,
          sessionId: session.session_id,
          buildRef,
          failureCode: result.failure.failure_code,
          stage: result.failure.stage,
          detail: internalFailureDetail,
          now: executionNow,
        });
        result.session_id = session.session_id;
        result.provenance.session_disposition = 'created_after_failure';
        result.allowed_output_references.push({
          kind: 'runtime-session',
          session_id: result.session_id,
        });
      } catch (sessionErr) {
        // Best-effort provenance; do not manufacture session solely for failure storage
        result.provenance.session_disposition = 'not_created';
      }
    } else {
      // Session not required; do not manufacture session solely for failure recording
      try {
        await recordFailure({
          instanceRoot,
          sessionId: null,
          buildRef,
          failureCode: result.failure.failure_code,
          stage: result.failure.stage,
          detail: internalFailureDetail,
          now: executionNow,
        });
      } catch (failErr) {
        // Operational provenance best-effort
      }
    }
  }

  // Result must NOT become Deliverable/Review/QA/Governance authority
  // Result must NOT expose fs_key
  // Shape RUNTIME_EXECUTION_RESULT_V1 (minimal, semantic)
  const out = {
    interface_version: 'v1',
    execution_id: executionId,
    status: result.status,
    build_ref: result.build_ref,
    session_id: result.session_id,
    executor_bound: result.executor_bound,
    adapter_bound: result.adapter_bound,
    materialization_status: result.materialization_status,
    allowed_output_references: result.allowed_output_references,
    provenance: result.provenance,
  };
  if (result.status === 'failed' && result.failure) {
    out.failure = result.failure;
    const retryable = !TERMINAL_OPERATIONAL_FAILURES.has(result.failure.failure_code);
    await recordExecutionFailure({
      instanceRoot,
      executionId,
      failure: result.failure,
      retryable,
      resultSnapshot: out,
      now: executionNow,
    });
    return out;
  }

  await completeExecution({
    instanceRoot,
    executionId,
    resultSnapshot: out,
    now: executionNow,
  });
  await runFaultHook(options, 'terminal-result-persisted', { execution_id: executionId });
  return out;
}
