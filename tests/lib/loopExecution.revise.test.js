import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  startLoop,
  getLoopStatus,
  stopLoop,
} from '../../src/lib/loopController.js';

import {
  runExecutionBridge,
} from '../../src/lib/loopExecution.js';

function fakeCreator(calls = []) {
  return async (_prompt, opts = {}) => {
    calls.push({
      iteration: opts.iteration,
      taskId: opts.taskId,
      runId: opts.runId,
    });

    return {
      stdout: 'fake creator',
      stderr: '',
      exitCode: 0,
      durationMs: 1,
    };
  };
}

function fakeCritic(verdicts, calls = []) {
  let i = 0;

  return async (task, opts = {}) => {
    const verdict = verdicts[i++];

    calls.push({
      verdict,
      iteration: opts.iteration,
      taskId: opts.taskId,
      runId: opts.runId,
    });

    return {
      verdict,
      stdout: `VERDICT: ${verdict}`,
      stderr: '',
      exitCode: 0,
      gitWriteCheck: false,
      reviewedHead: 'fake',
      timestamp: new Date().toISOString(),
      durationMs: 1,
      taskId: task.id,
      iteration: opts.iteration,
      runId: opts.runId,
    };
  };
}

function fakeTests(exitCode = 0, calls = []) {
  return async (opts = {}) => {
    calls.push({
      iteration: opts.iteration,
      taskId: opts.taskId,
      runId: opts.runId,
    });

    return {
      command: 'fake test command',
      stdout: exitCode === 0 ? 'fake tests green' : 'fake tests failing',
      stderr: exitCode === 0 ? '' : 'assertion failed',
      exitCode,
      durationMs: 1,
    };
  };
}

async function json(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

describe('AI-LOOP-0R — isolated real bridge + fake actors', () => {
  let tmpDir;
  let aiLoopDir;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'loop-revise-'));
    aiLoopDir = join(tmpDir, '.ai-loop');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('F: real bridge uses injected actors and reaches ACCEPTED', async () => {
    await startLoop(aiLoopDir, {
      id: 'BRIDGE-ACCEPT',
      title: 'Bridge accept',
      objective: 'Test injected bridge',
      scope: {},
      allowedPaths: ['scripts/ai-loop/'],
      forbiddenPaths: ['clients/'],
      status: 'active',
      maxIterations: 2,
    });

    const creators = [];
    const critics = [];

    const result = await runExecutionBridge(aiLoopDir, {
      runClaude: fakeCreator(creators),
      runCodexReviewer: fakeCritic(['ACCEPT'], critics),
      runTests: fakeTests(0),
      maxIterations: 2,
    });

    assert.equal(result.status, 'ACCEPTED');
    assert.equal(creators.length, 1);
    assert.equal(critics.length, 1);

    const status = await getLoopStatus(aiLoopDir);
    assert.equal(status.status, 'ACCEPTED');
    assert.equal(status.active, false);
  });

  it('G: one bridge invocation performs REVISE then ACCEPT', async () => {
    await startLoop(aiLoopDir, {
      id: 'BRIDGE-REVISE',
      title: 'Bridge revise',
      objective: 'Test autonomous revision',
      scope: {},
      allowedPaths: ['scripts/ai-loop/'],
      forbiddenPaths: ['clients/'],
      status: 'active',
      maxIterations: 2,
    });

    const creators = [];
    const critics = [];

    const result = await runExecutionBridge(aiLoopDir, {
      runClaude: fakeCreator(creators),
      runCodexReviewer: fakeCritic(
        ['REVISE', 'ACCEPT'],
        critics
      ),
      runTests: fakeTests(0),
      maxIterations: 2,
    });

    assert.equal(result.status, 'ACCEPTED');

    assert.deepEqual(
      creators.map(x => x.iteration),
      [0, 1]
    );

    assert.deepEqual(
      critics.map(x => x.verdict),
      ['REVISE', 'ACCEPT']
    );

    const state = await json(join(aiLoopDir, 'state.json'));
    const task = await json(join(aiLoopDir, 'current-task.json'));

    assert.equal(state.lastVerdict, 'ACCEPT');
    assert.equal(task.status, 'ACCEPTED');
    assert.equal(task.runId, state.runId);
  });

  it('H: repeated REVISE reaches HUMAN_REQUIRED', async () => {
    await startLoop(aiLoopDir, {
      id: 'BRIDGE-HUMAN',
      title: 'Bridge human',
      objective: 'Test bounded revisions',
      scope: {},
      allowedPaths: ['scripts/ai-loop/'],
      forbiddenPaths: ['clients/'],
      status: 'active',
      maxIterations: 2,
    });

    const result = await runExecutionBridge(aiLoopDir, {
      runClaude: fakeCreator(),
      runCodexReviewer: fakeCritic(['REVISE', 'REVISE']),
      runTests: fakeTests(0),
      maxIterations: 2,
    });

    assert.equal(result.status, 'HUMAN_REQUIRED');

    const status = await getLoopStatus(aiLoopDir);
    assert.equal(status.status, 'HUMAN_REQUIRED');
    assert.equal(status.active, false);
    assert.equal(status.lastVerdict, 'REVISE');

    const task = await json(join(aiLoopDir, 'current-task.json'));
    assert.equal(task.status, 'HUMAN_REQUIRED');
  });

  it('J: failing test-evidence gate blocks Critic and preserves audit evidence', async () => {
    await startLoop(aiLoopDir, {
      id: 'BRIDGE-TEST-GATE',
      title: 'Bridge test gate',
      objective: 'Failing tests must block Codex review',
      scope: {},
      allowedPaths: ['scripts/ai-loop/'],
      forbiddenPaths: ['clients/'],
      status: 'active',
      maxIterations: 2,
    });

    const critics = [];

    await assert.rejects(
      () => runExecutionBridge(aiLoopDir, {
        runClaude: fakeCreator(),
        runCodexReviewer: fakeCritic(['ACCEPT'], critics),
        runTests: fakeTests(1),
        maxIterations: 2,
      }),
      /Test evidence gate failed/
    );

    // Critic must never run when test evidence fails the gate.
    assert.equal(critics.length, 0);

    const testResult = await json(join(aiLoopDir, 'test-result.json'));
    assert.equal(testResult.exitCode, 1);
    assert.equal(testResult.passed, false);
  });

  it('I: explicit stop of active loop returns operational state to IDLE', async () => {
    await startLoop(aiLoopDir, {
      id: 'STOP',
      title: 'Stop',
      objective: 'Test explicit stop',
      scope: {},
      allowedPaths: ['scripts/ai-loop/'],
      forbiddenPaths: ['clients/'],
      status: 'active',
    });

    await stopLoop(aiLoopDir);

    const status = await getLoopStatus(aiLoopDir);

    assert.equal(status.active, false);
    assert.equal(status.status, 'IDLE');
    assert.ok(status.stoppedAt);

    const task = await json(join(aiLoopDir, 'current-task.json'));
    assert.equal(task.status, 'STOPPED');
  });
});
