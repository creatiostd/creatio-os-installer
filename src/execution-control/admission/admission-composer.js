// P5-WU2 — Execution Control admission composer
// ============================================================================
// The only production caller of `executeAdmittedRequest` (Runtime facade).
// Composes an ADMITTED_EXECUTION_REQUEST_V1 from authoritative Product
// Operations projections and calls the facade only after every
// protected-action requirement is satisfied. Fails closed on every gate.
//
// Frozen at P5-WU1 (docs/architecture/phase5-p5-wu1-orchestration-inventory-
// and-contract-freeze-001.md) rulings D1-D5:
//   D1 — this composer calls resolveResolution at admission time.
//   D2 — the Runtime result keeps the certified facade names (no rebuild).
//   D3 — client_identity, admission_proof.authorization_evidence_ref and
//        admission_proof.binding_status are additive V1 fields.
//   D4 — every admission_path flag must be true or the request is refused.
//   D5 — execution_id = exec-<uuid>, correlation_key = adm-<uuid>, distinct.
//
// Authorization (P5-WU3 boundary, not yet decomposed): the composer never
// derives a decision itself. The caller supplies `authorizationProvider`,
// an async function that returns evidence or null/undefined. A missing
// provider, a missing result, a non-human decider, or a stale work
// revision are all refused. The canonical mapping from reviewModel
// evidence to this shape remains P5-WU3's job, not this module's.
//
// This module is non-persistent except for the one write P5-WU2 owns: on
// a completed execution, it registers the result as a Deliverable with
// origin.kind='RUNTIME_BUILD' (the existing authorized record family —
// see deliverableModel.js). Execution Control keeps no state of its own.
// ============================================================================

import { randomUUID } from 'node:crypto';

import { getWork } from '../../product-operations/workModel.js';
import { evaluateWorkReadiness } from '../../product-operations/readiness.js';
import { readClientIdentity } from '../../lib/clientIdentity.js';
import { getAdaptiveLoopBindingStatus } from '../../product-operations/agencyAdaptiveBinding.js';
import { createDeliverable, listDeliverables } from '../../product-operations/deliverableModel.js';
import { resolveEngine } from '../routing/engine-resolver.js';
import { preventSilentHtmlFallback } from '../routing/anti-fallback.js';
import { resolveResolution } from '../../resolution/coordinator.js';
import { executeAdmittedRequest } from '../../runtime/execution-runtime.js';

export const ADMISSION_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'CREATIO_ADMISSION_INVALID_INPUT',
  WORK_NOT_READY: 'CREATIO_ADMISSION_WORK_NOT_READY',
  WRONG_CLIENT: 'CREATIO_ADMISSION_WRONG_CLIENT',
  MISSING_AUTHORIZATION: 'CREATIO_ADMISSION_MISSING_AUTHORIZATION',
  AUTHORIZATION_NOT_HUMAN: 'CREATIO_ADMISSION_AUTHORIZATION_NOT_HUMAN',
  STALE_EVIDENCE: 'CREATIO_ADMISSION_STALE_EVIDENCE',
  BINDING_UNBOUND: 'CREATIO_ADMISSION_BINDING_UNBOUND',
  ROUTING_BLOCKED: 'CREATIO_ADMISSION_ROUTING_BLOCKED',
  EXECUTOR_BINDING_MISMATCH: 'CREATIO_ADMISSION_EXECUTOR_BINDING_MISMATCH',
  RESOLUTION_NOT_MATERIALIZABLE: 'CREATIO_ADMISSION_RESOLUTION_NOT_MATERIALIZABLE',
  DUPLICATE_EXECUTION: 'CREATIO_ADMISSION_DUPLICATE_EXECUTION',
});

function admissionError(code, message, detail) {
  const err = new Error(message);
  err.code = code;
  if (detail !== undefined) err.detail = detail;
  return err;
}

// ---------------------------------------------------------------------------
// admitAndExecute — build an admitted request from authoritative inputs,
// enforce every fail-closed gate, and call the Runtime facade.
//
// Returns: {
//   execution_id, correlation_key, result,          // result: RUNTIME_EXECUTION_RESULT_V1
//   deliverable,                                     // Deliverable record, or null if result.status !== 'completed'
// }
//
// Throws (never partially admits): AdmissionError with one of
// ADMISSION_ERROR_CODES above, for any gate that fails before the facade
// is called. A Runtime/materializer failure is NOT thrown here — it is a
// structured operational result (result.status === 'failed'), returned
// like any other outcome, with no Deliverable created.
// ---------------------------------------------------------------------------
export async function admitAndExecute({
  instanceRoot,
  workId,
  clientSlug,
  requirements = [],
  inputs = null,
  verticalAdapter = null,
  resolverRequest,
  resolverOptions = {},
  routing: {
    deliverableCharacteristics = {},
    visualJudgmentRequired = false,
    availableExecutors = undefined,
  } = {},
  executor,
  adapter,
  adaptiveLoop = null, // { loopId, intelligenceRoot }
  authorizationProvider,
  sessionNeeded = false,
  now,
} = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw admissionError(ADMISSION_ERROR_CODES.INVALID_INPUT, 'admitAndExecute: instanceRoot is required');
  }
  if (typeof workId !== 'string' || workId.length === 0) {
    throw admissionError(ADMISSION_ERROR_CODES.INVALID_INPUT, 'admitAndExecute: workId is required');
  }
  if (typeof clientSlug !== 'string' || clientSlug.length === 0) {
    throw admissionError(ADMISSION_ERROR_CODES.INVALID_INPUT, 'admitAndExecute: clientSlug is required');
  }
  if (typeof executor !== 'string' || executor.length === 0) {
    throw admissionError(ADMISSION_ERROR_CODES.INVALID_INPUT, 'admitAndExecute: executor is required (explicit; never inferred)');
  }
  if (!resolverRequest || typeof resolverRequest !== 'object') {
    throw admissionError(ADMISSION_ERROR_CODES.INVALID_INPUT, 'admitAndExecute: resolverRequest is required');
  }

  // Gate 1 — readiness. Canonical evaluateWorkReadiness (DD1); the work
  // must exist and must not be BLOCKED. WORK_NOT_FOUND propagates as-is
  // (readiness.js's own error code) — a composer cannot admit a request
  // for a Work that does not exist.
  const readiness = await evaluateWorkReadiness({ instanceRoot, workId, requirements, inputs, verticalAdapter });
  if (readiness.status === 'BLOCKED') {
    throw admissionError(
      ADMISSION_ERROR_CODES.WORK_NOT_READY,
      `admitAndExecute: work '${workId}' is not ready for execution (BLOCKED)`,
      { workId, blocking: readiness.blocking },
    );
  }

  const work = await getWork(instanceRoot, workId);

  // Gate 2 — client identity. Never derived from instance.json; must
  // match the client the caller believes it is admitting for.
  const identity = await readClientIdentity(instanceRoot);
  if (!identity || identity.slug !== clientSlug) {
    throw admissionError(
      ADMISSION_ERROR_CODES.WRONG_CLIENT,
      `admitAndExecute: clientSlug '${clientSlug}' does not match the instance's client identity`,
      { expected: identity ? identity.slug : null, provided: clientSlug },
    );
  }

  // Gate 3 — authorization evidence. The composer never derives a
  // decision; it only validates what the caller-supplied provider
  // returns. Missing provider, missing evidence, non-human decider, or a
  // stale work revision are all refused (fail-closed default; the
  // canonical evidence mapping is P5-WU3's job).
  if (typeof authorizationProvider !== 'function') {
    throw admissionError(
      ADMISSION_ERROR_CODES.MISSING_AUTHORIZATION,
      'admitAndExecute: authorizationProvider is required and must be a function',
    );
  }
  const evidence = await authorizationProvider({ work, readiness });
  if (
    !evidence
    || typeof evidence.evidenceRef !== 'string' || evidence.evidenceRef.length === 0
    || evidence.decision !== 'APPROVED'
  ) {
    throw admissionError(
      ADMISSION_ERROR_CODES.MISSING_AUTHORIZATION,
      `admitAndExecute: no valid authorization evidence for work '${workId}'`,
      { workId },
    );
  }
  if (evidence.deciderKind !== 'human') {
    throw admissionError(
      ADMISSION_ERROR_CODES.AUTHORIZATION_NOT_HUMAN,
      'admitAndExecute: authorization evidence must be a human decision; agents cannot self-authorize',
      { workId, deciderKind: evidence.deciderKind },
    );
  }
  if (evidence.workRevision !== work.revision) {
    throw admissionError(
      ADMISSION_ERROR_CODES.STALE_EVIDENCE,
      `admitAndExecute: authorization evidence is stale (evidence revision ${evidence.workRevision}, current ${work.revision})`,
      { workId, evidenceRevision: evidence.workRevision, currentRevision: work.revision },
    );
  }

  // Gate 4 — adaptive loop binding. Required (and enforced) only when the
  // caller identifies this admission as belonging to an adaptive loop.
  // A Performance Learning live-metrics request with UNBOUND binding
  // fails here, before Runtime is ever invoked.
  let bindingStatus = null;
  if (adaptiveLoop) {
    if (typeof adaptiveLoop.loopId !== 'string' || adaptiveLoop.loopId.length === 0) {
      throw admissionError(ADMISSION_ERROR_CODES.INVALID_INPUT, 'admitAndExecute: adaptiveLoop.loopId is required when adaptiveLoop is provided');
    }
    bindingStatus = await getAdaptiveLoopBindingStatus({
      instanceRoot,
      intelligenceRoot: adaptiveLoop.intelligenceRoot,
      loopId: adaptiveLoop.loopId,
    });
    if (bindingStatus.status !== 'BOUND') {
      throw admissionError(
        ADMISSION_ERROR_CODES.BINDING_UNBOUND,
        `admitAndExecute: adaptive loop '${adaptiveLoop.loopId}' is UNBOUND; refusing execution before Runtime`,
        { loopId: adaptiveLoop.loopId, unsatisfiedRequirements: bindingStatus.unsatisfiedRequirements },
      );
    }
  }

  // Gate 5 — routing (DD2). resolveEngine is the canonical router;
  // preventSilentHtmlFallback runs only as a guard on its result, never
  // as a second router.
  const routingResult = resolveEngine({
    deliverableCharacteristics,
    visualJudgmentRequired,
    ...(availableExecutors !== undefined ? { available: availableExecutors } : {}),
  });
  if (routingResult.selected === 'BLOCKED') {
    throw admissionError(
      ADMISSION_ERROR_CODES.ROUTING_BLOCKED,
      `admitAndExecute: routing blocked — ${routingResult.reason}`,
      { routingResult },
    );
  }
  const guard = preventSilentHtmlFallback({
    deliverableType: deliverableCharacteristics.type,
    visualJudgmentRequired,
    availableExecutors: availableExecutors || [routingResult.selected],
  });
  if (guard.block) {
    throw admissionError(
      ADMISSION_ERROR_CODES.ROUTING_BLOCKED,
      `admitAndExecute: routing blocked — ${guard.reason}`,
      { guard },
    );
  }

  // Explicit binding must be the routing decision, not merely a caller
  // preference. Execution Control owns the selection and refuses any
  // contradictory executor before a Runtime request can be composed.
  if (executor !== routingResult.selected) {
    throw admissionError(
      ADMISSION_ERROR_CODES.EXECUTOR_BINDING_MISMATCH,
      `admitAndExecute: explicit executor '${executor}' does not match canonical routing selection '${routingResult.selected}'`,
      { executor, selected: routingResult.selected },
    );
  }

  // D1 — the composer calls resolveResolution at admission time.
  const resolverResult = await resolveResolution(instanceRoot, resolverRequest, resolverOptions);

  // A non-ok Resolver result is an admission/resolution failure, not a
  // malformed admitted Runtime request. Never manufacture build identity
  // for blocked/missing resolution results.
  if (
    resolverResult.status !== 'ok'
    || typeof resolverResult.build_ref !== 'string'
    || resolverResult.build_ref.length === 0
  ) {
    throw admissionError(
      ADMISSION_ERROR_CODES.RESOLUTION_NOT_MATERIALIZABLE,
      `admitAndExecute: resolver result is not materializable (status '${resolverResult.status}')`,
      {
        status: resolverResult.status,
        failureCode: resolverResult.failure_code || null,
      },
    );
  }

  // Gate 6 — duplicate execution. Refuse a second admission for a build
  // this Work already has a RUNTIME_BUILD Deliverable for. Full
  // idempotent-replay semantics (retry_correlation) are P5-WU4; this is
  // the non-persistent minimum the composer itself must guarantee.
  const existing = await listDeliverables(instanceRoot, { filters: { workId } });
  const duplicate = existing.find(
    (d) => d.origin && d.origin.kind === 'RUNTIME_BUILD' && d.origin.buildRef === resolverResult.build_ref,
  );
  if (duplicate) {
    throw admissionError(
      ADMISSION_ERROR_CODES.DUPLICATE_EXECUTION,
      `admitAndExecute: work '${workId}' already has a RUNTIME_BUILD deliverable for build_ref '${resolverResult.build_ref}'`,
      { workId, buildRef: resolverResult.build_ref, deliverableId: duplicate.id },
    );
  }

  // D5 — distinct, owned identifiers.
  const executionId = `exec-${randomUUID()}`;
  const correlationKey = `adm-${randomUUID()}`;

  // D4 — every admission_path flag is true; the composer is the sole
  // producer of this proof, and it only reaches this line once every
  // gate above has passed.
  const admissionPath = Object.freeze({
    readiness_evaluated: true,
    authorization_evaluated: true,
    anti_fallback_evaluated: true,
    routing_decided: true,
    binding_explicit: true,
  });

  const request = {
    interface_version: 'v1',
    execution_identity: {
      execution_id: executionId,
      build_ref: resolverResult.build_ref,
    },
    // D3 — additive V1 field, from client-identity.json, never derived
    // from instance.json.
    client_identity: { client_slug: identity.slug },
    admission_proof: {
      admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
      admission_path: admissionPath,
      correlation_key: correlationKey,
      // D3 — distinct from correlation_key by construction (evidence is
      // caller-supplied, correlationKey is generated here).
      authorization_evidence_ref: evidence.evidenceRef,
      ...(adaptiveLoop
        ? {
          binding_status: {
            loop_id: adaptiveLoop.loopId,
            status: bindingStatus.status,
            binding_ids: bindingStatus.bindings.map((b) => b.bindingId),
          },
        }
        : {}),
    },
    materialization_input: {
      build_ref: resolverResult.build_ref,
      resolver_result_ref: resolverResult,
    },
    execution_binding: {
      executor,
      ...(adapter !== undefined ? { adapter } : {}),
    },
    session_requirement: {
      session_needed: Boolean(sessionNeeded),
      session_correlation: correlationKey,
    },
    retry_correlation: {
      execution_id: executionId,
      idempotency_key: correlationKey,
    },
    provenance_constraints: {
      do_not_reauthorize: true,
      do_not_select_executor: true,
      do_not_select_adapter: true,
      do_not_create_governance: true,
    },
  };

  const result = await executeAdmittedRequest(request, { instanceRoot, now });

  let deliverable = null;
  if (result.status === 'completed') {
    deliverable = await createDeliverable(instanceRoot, {
      type: 'runtime-build',
      state: 'draft',
      created_at: now || new Date().toISOString(),
      payload_ref: `runtime-build:${result.build_ref}`,
      workId,
      content_identity: result.build_ref,
      origin: { kind: 'RUNTIME_BUILD', buildRef: result.build_ref },
      metadata: {
        execution_id: executionId,
        correlation_key: correlationKey,
        authorization_evidence_ref: evidence.evidenceRef,
      },
    }, { now });
  }

  return { execution_id: executionId, correlation_key: correlationKey, result, deliverable };
}
