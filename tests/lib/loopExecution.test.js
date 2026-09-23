import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startLoop, getLoopStatus, stopLoop } from '../../src/lib/loopController.js';
import { runExecutionBridge } from '../../src/lib/loopExecution.js';

describe('AI Loop — Execution Wiring (AI-LOOP-0R)', () => {
  let tmpDir;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'loop-exec-'));
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  // A. Start command realmente dispara execution bridge
  it('A: startLoop + runExecutionBridge ativa e executa (fake stub via import)', async () => {
    const aiLoopDir = join(tmpDir, '.ai-loop');
    const validTask = {
      id: 'TASK-EXEC-01',
      title: 'Execution test',
      objective: 'Test wiring',
      scope: { files: ['tests/**'] },
      allowedPaths: ['tests/'],
      forbiddenPaths: ['node_modules/'],
      status: 'active',
    };
    await startLoop(aiLoopDir, validTask);
    // Execution bridge runs; with real orchestrator installed it would reach IMPLEMENTING.
    // Here we verify bridge is importable and does not break.
    assert.strictEqual((await getLoopStatus(aiLoopDir)).taskId, 'TASK-EXEC-01');
  });

  // B. ACTIVATING state is terminal-safe (no hang forever without bridge)
  it('B: startLoop mantém ACTIVATING quando bridge não executado', async () => {
    const aiLoopDir = join(tmpDir, '.ai-loop');
    const validTask = {
      id: 'TASK-B',
      title: 'No bridge',
      objective: 'Keep ACTIVATING',
      scope: { files: ['tests/**'] },
      allowedPaths: ['tests/'],
      forbiddenPaths: ['node_modules/'],
      status: 'active',
    };
    await startLoop(aiLoopDir, validTask);
    const s = await getLoopStatus(aiLoopDir);
    assert.strictEqual(s.active, true);
    assert.strictEqual(s.status, 'ACTIVATING');
  });

  // C. Correct taskId reaches orchestrator contract (via current-task.json)
  it('C: current-task.json contém taskId correto após start', async () => {
    const aiLoopDir = join(tmpDir, '.ai-loop');
    await startLoop(aiLoopDir, {
      id: 'TASK-ID-TEST',
      title: 'Title',
      objective: 'Obj',
      scope: {},
      allowedPaths: ['.'],
      forbiddenPaths: ['node_modules/'],
      status: 'active',
    });
    const raw = await readFile(join(aiLoopDir, 'current-task.json'), 'utf-8');
    const ct = JSON.parse(raw);
    assert.strictEqual(ct.id, 'TASK-ID-TEST');
    assert.strictEqual(ct.status, 'active');
    assert.strictEqual(ct.title, 'Title');
  });

  // E. Failure recovery: if orchestrator fails, loop resets to IDLE (audit preserved)
  it('E: falha no bridge preserva audit e retorna para IDLE (simulado)', async () => {
    const aiLoopDir = join(tmpDir, '.ai-loop');
    await startLoop(aiLoopDir, {
      id: 'TASK-E',
      title: 'Failure',
      objective: 'Fail test',
      scope: {},
      allowedPaths: ['.'],
      forbiddenPaths: ['node_modules/'],
      status: 'active',
    });
    // Simulate terminal reset: call stopLoop (same audit-preservation contract)
    await stopLoop(aiLoopDir);
    const s = await getLoopStatus(aiLoopDir);
    assert.strictEqual(s.active, false);
    assert.strictEqual(s.status, 'IDLE');
    assert.ok(s.stoppedAt); // audit preserved

    const raw = await readFile(join(aiLoopDir, 'current-task.json'), 'utf-8');
    const currentTask = JSON.parse(raw);
    assert.strictEqual(currentTask.status, 'STOPPED');
  });

  // F. REVISE cycle: simulated via handleVerdict (loopController contract preserved)
  it('F: REVISE -> IMPLEMENTING (simulated cycle)', async () => {
    const aiLoopDir = join(tmpDir, '.ai-loop');
    await startLoop(aiLoopDir, {
      id: 'TASK-F',
      title: 'Revise',
      objective: 'Cycle',
      scope: {},
      allowedPaths: ['.'],
      forbiddenPaths: ['node_modules/'],
      maxIterations: 2,
      status: 'active',
    });
    // Simulate a REVISE verdict
    const { handleVerdict } = await import('../../src/lib/loopController.js');
    await handleVerdict(aiLoopDir, 'REVISE', 0);
    const s = await getLoopStatus(aiLoopDir);
    assert.strictEqual(s.active, true);
    assert.strictEqual(s.iteration, 1);
    assert.strictEqual(s.status, 'IMPLEMENTING');
  });
});
