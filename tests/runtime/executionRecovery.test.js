// P5-WU4 — durable idempotency, interruption and recovery acceptance tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { executeAdmittedRequest } from '../../src/runtime/execution-runtime.js';
import {
  readExecutionRecord,
  reconcileExecution,
} from '../../src/runtime/execution-journal.js';

function admittedRequest({
  executionId = 'exec-wu4-recovery',
  buildRef = `sha256:${'b'.repeat(64)}`,
  adapter,
  sessionNeeded = false,
} = {}) {
  return {
    interface_version: 'v1',
    execution_identity: {
      execution_id: executionId,
      build_ref: buildRef,
      work_id: 'work-wu4-recovery',
      work_revision: 1,
    },
    client_identity: { client_slug: 'wu4-client' },
    admission_proof: {
      admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
      admission_path: {
        readiness_evaluated: true,
        authorization_evaluated: true,
        anti_fallback_evaluated: true,
        routing_decided: true,
        binding_explicit: true,
      },
      correlation_key: 'adm-wu4-recovery',
      authorization_evidence_ref: 'auth-wu4-recovery',
    },
    materialization_input: {
      build_ref: buildRef,
      resolver_result_ref: {
        status: 'ok',
        build_ref: buildRef,
        resolved_artifacts: [],
        unmet_requirements: [],
        unresolved_artifacts: [],
        conflicts: [],
        diagnostics: { layout_id: 'creatio-client-instance-v1' },
      },
    },
    execution_binding: {
      executor: 'CLAUDE_CODE',
      ...(adapter ? { adapter } : {}),
    },
    session_requirement: {
      session_needed: sessionNeeded,
      session_correlation: 'adm-wu4-recovery',
    },
    retry_correlation: {
      execution_id: executionId,
      idempotency_key: `idem-${executionId}`,
    },
    provenance_constraints: {
      do_not_reauthorize: true,
      do_not_select_executor: true,
      do_not_select_adapter: true,
      do_not_create_governance: true,
    },
  };
}

async function tempInstance() {
  return mkdtemp(join(tmpdir(), 'creatio-p5wu4-'));
}

function failOnceAt(targetPoint, message = `injected interruption at ${targetPoint}`) {
  let fired = false;
  return async (point) => {
    if (!fired && point === targetPoint) {
      fired = true;
      const err = new Error(message);
      err.code = 'CREATIO_RUNTIME_TEST_INTERRUPTION';
      throw err;
    }
  };
}

for (const point of [
  'execution-claim-persisted',
  'build-record-persisted',
  'manifest-persisted',
  'materialized-tree-persisted',
]) {
  test(`P5-WU4 [recovery] resumes after ${point}`, async () => {
    const instanceRoot = await tempInstance();
    try {
      const request = admittedRequest({ executionId: `exec-${point}` });
      const first = await executeAdmittedRequest(request, {
        instanceRoot,
        now: '2026-09-24T15:00:00.000Z',
        faultInjection: failOnceAt(point),
      });
      assert.equal(first.status, 'failed');

      const retried = await executeAdmittedRequest(request, {
        instanceRoot,
        now: '2026-09-24T15:01:00.000Z',
      });
      assert.equal(retried.status, 'completed');
      assert.equal(retried.execution_id, request.execution_identity.execution_id);
      assert.equal(JSON.stringify(retried).includes('fs_key'), false);
      assert.equal(JSON.stringify(retried).includes(instanceRoot), false);

      const record = await readExecutionRecord(instanceRoot, request.execution_identity.execution_id);
      assert.equal(record.state, 'terminal');
      assert.equal(record.attempts.length, 2);
      assert.equal(record.attempts[0].outcome, 'retryable');
      assert.equal(record.attempts[1].outcome, 'completed');
      assert.equal(record.first_failure.failure_code, 'CREATIO_RUNTIME_TEST_INTERRUPTION');
      assert.ok(record.history.length >= 4);
    } finally {
      await rm(instanceRoot, { recursive: true, force: true });
    }
  });
}

test('P5-WU4 [session recovery] preserves one stable Runtime session across retry', async () => {
  const instanceRoot = await tempInstance();
  try {
    const request = admittedRequest({ executionId: 'exec-session-recovery', sessionNeeded: true });
    const first = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:10:00.000Z',
      faultInjection: failOnceAt('session-persisted'),
    });
    assert.equal(first.status, 'failed');
    assert.equal(first.session_id, 'session-exec-session-recovery');

    const retried = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:11:00.000Z',
    });
    assert.equal(retried.status, 'completed');
    assert.equal(retried.session_id, first.session_id);

    const record = await readExecutionRecord(instanceRoot, request.execution_identity.execution_id);
    assert.equal(record.session_id, first.session_id);
    assert.equal(record.attempts.length, 2);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU4 [terminal replay] returns the durable terminal result without repeating an external side effect', async () => {
  const instanceRoot = await tempInstance();
  try {
    const request = admittedRequest({ executionId: 'exec-side-effect-once', adapter: 'opensquad' });
    let effectCount = 0;
    const derivedOutputEmitter = async () => {
      effectCount += 1;
      return {
        path: 'opensquad/test-receipt.json',
        source: 'derived',
        content_identity: `sha256:${'c'.repeat(64)}`,
        bytes: 1,
      };
    };

    const first = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:20:00.000Z',
      derivedOutputEmitter,
    });
    const replay = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:21:00.000Z',
      derivedOutputEmitter,
    });

    assert.equal(first.status, 'completed');
    assert.deepEqual(replay, first);
    assert.equal(effectCount, 1);
    const record = await readExecutionRecord(instanceRoot, request.execution_identity.execution_id);
    assert.equal(record.side_effect.status, 'committed');
    assert.equal(record.attempts.length, 1);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU4 [ambiguous side effect] refuses automatic replay after invocation without durable receipt', async () => {
  const instanceRoot = await tempInstance();
  try {
    const request = admittedRequest({ executionId: 'exec-side-effect-ambiguous', adapter: 'opensquad' });
    let effectCount = 0;
    const emitter = async () => {
      effectCount += 1;
      return {
        path: 'opensquad/test-receipt.json',
        source: 'derived',
        content_identity: `sha256:${'d'.repeat(64)}`,
        bytes: 1,
      };
    };

    const first = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:30:00.000Z',
      derivedOutputEmitter: emitter,
      faultInjection: failOnceAt('side-effect-invoked-before-receipt'),
    });
    assert.equal(first.status, 'failed');
    assert.equal(effectCount, 1);

    const reconciliation = await reconcileExecution(instanceRoot, request.execution_identity.execution_id);
    assert.equal(reconciliation.resumable, false);
    assert.equal(reconciliation.blocked_reason, 'ambiguous-side-effect');

    const replay = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:31:00.000Z',
      derivedOutputEmitter: emitter,
    });
    assert.equal(replay.status, 'failed');
    assert.equal(replay.failure.failure_code, 'CREATIO_RUNTIME_SIDE_EFFECT_AMBIGUOUS');
    assert.equal(effectCount, 1, 'ambiguous recovery must not invoke the external effect twice');

    const record = await readExecutionRecord(instanceRoot, request.execution_identity.execution_id);
    assert.equal(record.side_effect.status, 'claimed');
    assert.equal(record.attempts.length, 2);
    assert.equal(record.first_failure.failure_code, 'CREATIO_RUNTIME_TEST_INTERRUPTION');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU4 [first failure] preserves first_failure while attempts and history append', async () => {
  const instanceRoot = await tempInstance();
  try {
    const request = admittedRequest({ executionId: 'exec-first-failure' });
    const first = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:40:00.000Z',
      faultInjection: failOnceAt('execution-claim-persisted', 'first interruption'),
    });
    assert.equal(first.status, 'failed');

    const second = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:41:00.000Z',
      faultInjection: failOnceAt('execution-claim-persisted', 'second interruption'),
    });
    assert.equal(second.status, 'failed');

    const record = await readExecutionRecord(instanceRoot, request.execution_identity.execution_id);
    assert.equal(record.attempts.length, 2);
    assert.equal(record.first_failure.detail, 'first interruption');
    assert.ok(record.history.filter((entry) => entry.event === 'retryable-failure').length >= 2);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU4 [terminal persistence] retry after post-commit interruption returns the committed result', async () => {
  const instanceRoot = await tempInstance();
  try {
    const request = admittedRequest({ executionId: 'exec-terminal-persisted' });
    await assert.rejects(
      () => executeAdmittedRequest(request, {
        instanceRoot,
        now: '2026-09-24T15:50:00.000Z',
        faultInjection: failOnceAt('terminal-result-persisted'),
      }),
      /terminal-result-persisted/,
    );

    const reconciliation = await reconcileExecution(instanceRoot, request.execution_identity.execution_id);
    assert.equal(reconciliation.terminal, true);
    assert.equal(reconciliation.result_available, true);

    const retried = await executeAdmittedRequest(request, {
      instanceRoot,
      now: '2026-09-24T15:51:00.000Z',
    });
    assert.equal(retried.status, 'completed');
    const record = await readExecutionRecord(instanceRoot, request.execution_identity.execution_id);
    assert.equal(record.attempts.length, 1);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
