import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  rm,
  readFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  startLoop,
  getLoopStatus,
} from '../../src/lib/loopController.js';

import {
  runExecutionBridge,
} from '../../src/lib/loopExecution.js';

function makeCreator(calls) {
  return async (_prompt, opts = {}) => {
    calls.push({
      iteration: opts.iteration,
      taskId: opts.taskId,
      runId: opts.runId,
    });

    return {
      stdout: `creator iteration ${opts.iteration}`,
      stderr: '',
      exitCode: 0,
      durationMs: 1,
    };
  };
}

function makeCritic(verdicts, calls) {
  let index = 0;

  return async (task, opts = {}) => {
    const verdict = verdicts[index++];

    calls.push({
      iteration: opts.iteration,
      taskId: opts.taskId,
      runId: opts.runId,
      verdict,
    });

    return {
      verdict,
      stdout: `VERDICT: ${verdict}`,
      stderr: '',
      exitCode: 0,
      gitWriteCheck: false,
      reviewedHead: 'fake-head',
      timestamp: new Date().toISOString(),
      durationMs: 1,
      taskId: task.id,
      iteration: opts.iteration,
      runId: opts.runId,
    };
  };
}

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

describe('ITER-CONTRACT — real driver + injected actors', () => {
  let tmpDir;
  let aiLoopDir;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'creatio-iter-contract-'));
    aiLoopDir = join(tmpDir, '.ai-loop');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('one bridge call performs Creator0 -> REVISE -> Creator1 -> ACCEPT', async () => {
    await startLoop(aiLoopDir, {
      id: 'ITER-ACCEPT',
      title: 'Iteration contract accept',
      objective: 'Prove autonomous REVISE cycle',
      scope: {},
      allowedPaths: ['scripts/ai-loop/'],
      forbiddenPaths: ['clients/'],
      status: 'active',
      maxIterations: 2,
    });

    const creatorCalls = [];
    const criticCalls = [];

    const result = await runExecutionBridge(aiLoopDir, {
      maxIterations: 2,
      runClaude: makeCreator(creatorCalls),
      runCodexReviewer: makeCritic(
        ['REVISE', 'ACCEPT'],
        criticCalls
      ),
    });

    assert.equal(result.status, 'ACCEPTED');

    assert.equal(creatorCalls.length, 2);
    assert.equal(criticCalls.length, 2);

    assert.deepEqual(
      creatorCalls.map(x => x.iteration),
      [0, 1]
    );

    assert.deepEqual(
      criticCalls.map(x => x.iteration),
      [0, 1]
    );

    assert.deepEqual(
      criticCalls.map(x => x.verdict),
      ['REVISE', 'ACCEPT']
    );

    const state = await readJson(join(aiLoopDir, 'state.json'));
    const task = await readJson(join(aiLoopDir, 'current-task.json'));

    assert.ok(state.runId);
    assert.equal(task.runId, state.runId);

    for (const call of [...creatorCalls, ...criticCalls]) {
      assert.equal(call.runId, state.runId);
      assert.equal(call.taskId, 'ITER-ACCEPT');
    }

    assert.equal(state.status, 'ACCEPTED');
    assert.equal(state.iteration, 1);
    assert.equal(state.lastVerdict, 'ACCEPT');

    assert.equal(task.status, 'ACCEPTED');
    assert.equal(task.iteration, 1);
    assert.equal(task.lastVerdict, 'ACCEPT');

    const publicStatus = await getLoopStatus(aiLoopDir);
    assert.equal(publicStatus.active, false);
    assert.equal(publicStatus.status, 'ACCEPTED');
  });

  it('REVISE -> REVISE reaches HUMAN_REQUIRED at maxIterations', async () => {
    await startLoop(aiLoopDir, {
      id: 'ITER-HUMAN',
      title: 'Iteration contract max',
      objective: 'Prove bounded repeated REVISE',
      scope: {},
      allowedPaths: ['scripts/ai-loop/'],
      forbiddenPaths: ['clients/'],
      status: 'active',
      maxIterations: 2,
    });

    const creatorCalls = [];
    const criticCalls = [];

    const result = await runExecutionBridge(aiLoopDir, {
      maxIterations: 2,
      runClaude: makeCreator(creatorCalls),
      runCodexReviewer: makeCritic(
        ['REVISE', 'REVISE'],
        criticCalls
      ),
    });

    assert.equal(result.status, 'HUMAN_REQUIRED');

    assert.equal(creatorCalls.length, 2);
    assert.equal(criticCalls.length, 2);

    assert.deepEqual(
      creatorCalls.map(x => x.iteration),
      [0, 1]
    );

    assert.deepEqual(
      criticCalls.map(x => x.verdict),
      ['REVISE', 'REVISE']
    );

    const state = await readJson(join(aiLoopDir, 'state.json'));
    const task = await readJson(join(aiLoopDir, 'current-task.json'));

    assert.equal(state.status, 'HUMAN_REQUIRED');
    assert.equal(state.iteration, 2);
    assert.equal(state.lastVerdict, 'REVISE');

    assert.equal(task.status, 'HUMAN_REQUIRED');
    assert.equal(task.lastVerdict, 'REVISE');
    assert.equal(task.runId, state.runId);
  });
});
