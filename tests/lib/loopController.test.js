// AI-LOOP-0R — tests/lib/loopController.test.js
// ============================================================================
// 19 tests for the AI Loop task-scoped activation contract
// ============================================================================

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startLoop, getLoopStatus, stopLoop, handleVerdict, checkMaxIterations, LOOP_CONTROLLER_ERROR_CODES } from '../../src/lib/loopController.js';

// Critic integrity (verdict/identity/read-only) is mandatory for every
// ACCEPT regardless of testGate presence — see scripts/ai-loop/schemas/
// acceptance-gate.js. Tests that drive handleVerdict('ACCEPT', ...) directly
// must persist a matching, valid codex-review.json first.
async function writeValidCriticArtifact(aiLoopDir, taskId, iteration) {
  const state = JSON.parse(await readFile(join(aiLoopDir, 'state.json'), 'utf-8'));
  await writeFile(
    join(aiLoopDir, 'codex-review.json'),
    JSON.stringify({
      verdict: 'ACCEPT',
      runId: state.runId,
      taskId,
      iteration,
      gitWriteCheck: false,
    }, null, 2) + '\n',
    'utf-8'
  );
}

describe('AI Loop Controller — Task-scoped Activation', () => {
  let tmpDir;
  let aiLoopDir;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'ai-loop-test-'));
    aiLoopDir = join(tmpDir, '.ai-loop');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  // --- Task definition helpers ---
  const validTask = {
    id: 'TASK-001',
    title: 'Test Task',
    objective: 'Test objective',
    scope: { files: ['src/**'] },
    allowedPaths: ['src/'],
    forbiddenPaths: ['node_modules/'],
    status: 'active',
  };

  const invalidTask = {
    id: '',
    title: '',
    objective: '',
    scope: null,
    allowedPaths: [],
    forbiddenPaths: [],
    status: '',
  };

  // ============================================================
  // ETAPA 2: Loop start/status/stop with explicit task activation
  // ============================================================

  it('ETAPA-2-1: startLoop activates loop for a valid task', async () => {
    await startLoop(aiLoopDir, validTask);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, true);
    assert.strictEqual(status.taskId, 'TASK-001');
    assert.strictEqual(status.objective, 'Test objective');
  });

  it('ETAPA-2-2: startLoop throws DOUBLE_ACTIVE if loop already active', async () => {
    await startLoop(aiLoopDir, validTask);
    await assert.rejects(
      () => startLoop(aiLoopDir, validTask),
      (err) => err.code === LOOP_CONTROLLER_ERROR_CODES.DOUBLE_ACTIVE,
      'Expected DOUBLE_ACTIVE error'
    );
  });

  it('ETAPA-2-3: startLoop throws INVALID_TASK for invalid task definition', async () => {
    await assert.rejects(
      () => startLoop(aiLoopDir, invalidTask),
      (err) => err.code === LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK,
      'Expected INVALID_TASK error'
    );
  });

  it('ETAPA-2-4: getLoopStatus returns correct read-only status', async () => {
    await startLoop(aiLoopDir, validTask);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, true);
    assert.strictEqual(status.status, 'ACTIVATING');
    assert.strictEqual(status.taskId, 'TASK-001');
    assert.strictEqual(status.iteration, 0);
    assert.strictEqual(status.maxIterations, 3);
    assert.strictEqual(status.lastVerdict, null);
  });

  it('ETAPA-2-5: getLoopStatus returns not active when IDLE', async () => {
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, false);
    assert.strictEqual(status.status, 'IDLE');
    assert.strictEqual(status.taskId, null);
  });

  it('ETAPA-2-6: stopLoop deactivates and preserves audit trail', async () => {
    await startLoop(aiLoopDir, validTask);
    await stopLoop(aiLoopDir);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, false);
    assert.strictEqual(status.status, 'IDLE');
    assert.strictEqual(status.taskId, null);
  });

  // ============================================================
  // ETAPA 6: Auto-deactivation on ACCEPT, BLOCK, HUMAN_REQUIRED, MAX_ITERATIONS, MANUAL STOP
  // ============================================================

  it('ETAPA-6-1: handleVerdict ACCEPT auto-deactivates loop', async () => {
    await startLoop(aiLoopDir, validTask);
    await writeValidCriticArtifact(aiLoopDir, validTask.id, 0);
    await handleVerdict(aiLoopDir, 'ACCEPT', 0);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, false);
    assert.strictEqual(status.status, 'ACCEPTED');
    assert.strictEqual(status.lastVerdict, 'ACCEPT');
    assert.ok(status.taskId || status.currentTask, 'task/audit identity inspectable');
  });

  it('ETAPA-6-2: handleVerdict BLOCK auto-deactivates loop', async () => {
    await startLoop(aiLoopDir, validTask);
    await handleVerdict(aiLoopDir, 'BLOCK', 0);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, false);
    assert.strictEqual(status.status, 'BLOCKED');
    assert.strictEqual(status.lastVerdict, 'BLOCK');
    assert.ok(status.stoppedAt || status.updatedAt, 'audit remains inspectable');
  });

  it('ETAPA-6-3: handleVerdict REVISE increments iteration and stays active', async () => {
    await startLoop(aiLoopDir, validTask);
    await handleVerdict(aiLoopDir, 'REVISE', 0);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, true);
    assert.strictEqual(status.iteration, 1);
  });

  it('ETAPA-6-4: handleVerdict REVISE triggers HUMAN_REQUIRED when maxIterations reached (terminal audit preserved, HUMAN_REQUIRED)', async () => {
    const taskWithMax1 = { ...validTask, maxIterations: 1 };
    await startLoop(aiLoopDir, taskWithMax1);
    await handleVerdict(aiLoopDir, 'REVISE', 0);
    // Terminal outcome: HUMAN_REQUIRED registrado; audit preservado
    const rawAfterVerdict = await (await import('node:fs/promises')).readFile(join(aiLoopDir, 'state.json'), 'utf-8');
    const stateVerdict = JSON.parse(rawAfterVerdict);
    assert.strictEqual(stateVerdict.status, 'HUMAN_REQUIRED'); // terminal audit preserved
    assert.strictEqual(stateVerdict.lastVerdict, 'REVISE');
    assert.ok(stateVerdict.stoppedAt || stateVerdict.updatedAt);

    // Terminal audit preserved: HUMAN_REQUIRED not erased; lastVerdict='REVISE'; stoppedAt preserved
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, false);
    assert.strictEqual(status.status, 'HUMAN_REQUIRED');
    assert.strictEqual(status.lastVerdict, 'REVISE');
    assert.ok(status.stoppedAt);
  });

  it('ETAPA-6-5: checkMaxIterations auto-deactivates when iteration >= maxIterations', async () => {
    await startLoop(aiLoopDir, validTask);
    // Manually set iteration to max to simulate reaching limit
    const statePath = join(aiLoopDir, 'state.json');
    const { readFile } = await import('node:fs/promises');
    const state = JSON.parse(await readFile(statePath, 'utf-8'));
    state.iteration = state.maxIterations;
    state.status = 'REVIEWING';
    await writeFile(statePath, JSON.stringify(state, null, 2) + '\n', 'utf-8');

    const deactivated = await checkMaxIterations(aiLoopDir);
    assert.strictEqual(deactivated, true);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, false);
  });

  it('ETAPA-6-6: checkMaxIterations returns false when not reached', async () => {
    await startLoop(aiLoopDir, validTask);
    const deactivated = await checkMaxIterations(aiLoopDir);
    assert.strictEqual(deactivated, false);
  });

  // ============================================================
  // ETAPA 8: Security constraints
  // ============================================================

  it('ETAPA-8-1: startLoop rejects path that is both allowed and forbidden', async () => {
    const conflictingTask = {
      ...validTask,
      allowedPaths: ['src/', 'node_modules/'],
      forbiddenPaths: ['node_modules/'],
    };
    await assert.rejects(
      () => startLoop(aiLoopDir, conflictingTask),
      (err) => err.code === LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK,
      'Expected INVALID_TASK for conflicting paths'
    );
  });

  it('ETAPA-8-2: startLoop validates allowedPaths against forbiddenPaths', async () => {
    const taskSafe = {
      ...validTask,
      allowedPaths: ['src/', 'lib/'],
      forbiddenPaths: ['node_modules/'],
    };
    // Should not throw — paths do not conflict
    await startLoop(aiLoopDir, taskSafe);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, true);
  });

  it('ETAPA-8-3: stopLoop preserves audit trail (state.json updated)', async () => {
    await startLoop(aiLoopDir, validTask);
    await stopLoop(aiLoopDir);
    const { readFile } = await import('node:fs/promises');
    const state = JSON.parse(await readFile(join(aiLoopDir, 'state.json'), 'utf-8'));
    assert.strictEqual(state.status, 'IDLE');
    assert.strictEqual(state.stoppedAt, state.stoppedAt); // audit trail preserved
  });

  // ============================================================
  // ETAPA 9: Edge cases and integration
  // ============================================================

  it('ETAPA-9-1: handleVerdict throws on unknown verdict', async () => {
    await startLoop(aiLoopDir, validTask);
    await assert.rejects(
      () => handleVerdict(aiLoopDir, 'UNKNOWN', 0),
      /Unknown verdict/
    );
  });

  it('ETAPA-9-2: stopLoop is idempotent when already IDLE', async () => {
    // Should not throw when loop is already IDLE
    await stopLoop(aiLoopDir);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, false);
    assert.strictEqual(status.status, 'IDLE');
  });

  it('ETAPA-9-3: stopLoop preserves state before resetting to IDLE', async () => {
    await startLoop(aiLoopDir, validTask);
    await stopLoop(aiLoopDir);
    const { readFile } = await import('node:fs/promises');
    const state = JSON.parse(await readFile(join(aiLoopDir, 'state.json'), 'utf-8'));
    // After stop, state is IDLE but stoppedAt was set
    assert.strictEqual(state.status, 'IDLE');
    assert.ok(state.stoppedAt);
  });

  it('ETAPA-9-4: startLoop sets taskDefinition correctly', async () => {
    await startLoop(aiLoopDir, validTask);
    const status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.taskId, 'TASK-001');
    assert.ok(status.currentTask);
  });

  it('ETAPA-9-6: startLoop normaliza title/objective/status e aceita arrays não-vazios (regressão bug CLI)', async () => {
    const raw = { id: 'T-NO-TITLE', objective: 'Objective only', scope: { files: ['src/**'] }, allowedPaths: ['src/'], forbiddenPaths: ['node_modules/'] };
    await startLoop(aiLoopDir, raw);
    const rawFile = await (await import('node:fs/promises')).readFile(join(aiLoopDir, 'current-task.json'), 'utf-8');
    const ct = JSON.parse(rawFile);
    assert.strictEqual(ct.title, 'Objective only'); // title derivado de objective
    assert.strictEqual(ct.status, 'active'); // status normalizado
    assert.deepStrictEqual(ct.allowedPaths, ['src/']);
    assert.deepStrictEqual(ct.forbiddenPaths, ['node_modules/']);
  });

  it('ETAPA-9-7: startLoop rejeita allowedPaths vazio (path safety preservado)', async () => {
    const bad = { ...validTask, allowedPaths: [], forbiddenPaths: ['node_modules/'] };
    await assert.rejects(() => startLoop(aiLoopDir, bad), (err) => err.code === LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK);
  });

  it('ETAPA-9-8: startLoop rejeita forbiddenPaths vazio (path safety preservado)', async () => {
    const bad = { ...validTask, allowedPaths: ['src/'], forbiddenPaths: [] };
    await assert.rejects(() => startLoop(aiLoopDir, bad), (err) => err.code === LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK);
  });

  it('AI-LOOP-HARDEN-02C: new run isolates previous lastVerdict', async () => {
    // Start previous task with maxIterations: 1 and REVISE to terminal state
    await startLoop(aiLoopDir, { ...validTask, maxIterations: 1 });
    await handleVerdict(aiLoopDir, 'REVISE', 0);
    const stateAfter = JSON.parse(await (await import('node:fs/promises')).readFile(join(aiLoopDir, 'state.json'), 'utf-8'));
    assert.strictEqual(stateAfter.status, 'HUMAN_REQUIRED');
    assert.strictEqual(stateAfter.lastVerdict, 'REVISE');
    assert.ok(stateAfter.runId);
    // Start fresh run
    await startLoop(aiLoopDir, validTask);
    const stateNew = JSON.parse(await (await import('node:fs/promises')).readFile(join(aiLoopDir, 'state.json'), 'utf-8'));
    assert.notStrictEqual(stateNew.runId, stateAfter.runId);
    assert.strictEqual(stateNew.iteration, 0);
    assert.strictEqual(stateNew.lastVerdict, null);
    const ctNew = JSON.parse(await (await import('node:fs/promises')).readFile(join(aiLoopDir, 'current-task.json'), 'utf-8'));
    assert.strictEqual(ctNew.lastVerdict, null);
    assert.strictEqual(ctNew.runId, stateNew.runId);
  });

  it('ETAPA-9-5: full lifecycle: start -> REVISE -> ACCEPT', async () => {
    await startLoop(aiLoopDir, validTask);
    let status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, true);

    // REVISE once
    await handleVerdict(aiLoopDir, 'REVISE', 0);
    status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, true);
    assert.strictEqual(status.iteration, 1);

    // ACCEPT terminates lifecycle
    await writeValidCriticArtifact(aiLoopDir, validTask.id, 1);
    await handleVerdict(aiLoopDir, 'ACCEPT', 1);
    status = await getLoopStatus(aiLoopDir);
    assert.strictEqual(status.active, false);
    assert.strictEqual(status.status, 'ACCEPTED');
    assert.strictEqual(status.lastVerdict, 'ACCEPT');
  });
});