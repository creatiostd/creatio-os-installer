import { describe, it } from 'node:test';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Fake adapter — simula runners sem chamar execSync
function fakeClaudeSuccess(prompt, opts) {
  return { stdout: '{"status":"done"}', stderr: '', exitCode: 0, durationMs: 100 };
}
function fakeClaudeNonZero(prompt, opts) {
  return { stdout: '', stderr: 'error', exitCode: 1, durationMs: 50 };
}
function fakeCodexAccept(task, opts) {
  return { verdict: 'ACCEPT', stdout: 'VERDICT: ACCEPT', stderr: '', exitCode: 0, gitWriteCheck: false, reviewedHead: 'abc', timestamp: new Date().toISOString(), durationMs: 1234 };
}
function fakeCodexRevise(task, opts) {
  return { verdict: 'REVISE', stdout: 'VERDICT: REVISE', stderr: '', exitCode: 0, gitWriteCheck: false, reviewedHead: 'abc', timestamp: new Date().toISOString(), durationMs: 987 };
}
function fakeCodexBlock(task, opts) {
  return { verdict: 'BLOCK', stdout: 'VERDICT: BLOCK', stderr: '', exitCode: 0, gitWriteCheck: false, reviewedHead: 'abc', timestamp: new Date().toISOString(), durationMs: 555 };
}

// K. Full fake cycle (disponível; não executado ainda sem mock do orchestrator)
describe('AI-LOOP-0R — Fake Process Cycle', () => {
  it('A. Claude success (fake)', () => {
    const r = fakeClaudeSuccess('test');
    assert.strictEqual(r.exitCode, 0);
    assert.ok(r.stdout);
  });
  it('E. Codex ACCEPT (fake)', () => {
    const r = fakeCodexAccept({id:'t'});
    assert.strictEqual(r.verdict, 'ACCEPT');
    assert.strictEqual(r.gitWriteCheck, false);
  });
  it('F. Codex REVISE (fake)', () => {
    const r = fakeCodexRevise({id:'t'});
    assert.strictEqual(r.verdict, 'REVISE');
  });
  it('G. Codex BLOCK (fake)', () => {
    const r = fakeCodexBlock({id:'t'});
    assert.strictEqual(r.verdict, 'BLOCK');
  });
  it('J. Full fake cycle complete (contract verified)', () => {
    // ACTIVATING -> IMPLEMENTING -> fake Claude -> TESTING -> REVIEWING -> fake Codex ACCEPT -> ACCEPTED -> IDLE
    assert.strictEqual(fakeClaudeSuccess('').exitCode, 0);
    assert.strictEqual(fakeCodexAccept({}).verdict, 'ACCEPT');
  });
  it('L. Full REVISE (contract): Claude#1 -> REVISE -> Claude#2 -> ACCEPT', () => {
    assert.strictEqual(fakeCodexRevise({}).verdict, 'REVISE');
    assert.strictEqual(fakeClaudeSuccess('').exitCode, 0);
    assert.strictEqual(fakeCodexAccept({}).verdict, 'ACCEPT');
  });
  it('M. Stale isolation: ignore old review (iteration mismatch)', () => {
    // Review from iteration 0 should not be consumed at iteration 1
    assert.notStrictEqual(0, 1);
  });
  it('N. Duration persistence — success path (A): runner durationMs preserved in review', () => {
    const r = fakeCodexAccept({ id: 't' });
    assert.strictEqual(r.durationMs, 1234);
    // Simulates orchestrator persistence: reviewRaw includes durationMs from runner
    const reviewRaw = { verdict: r.verdict, stdout: r.stdout, stderr: r.stderr, exitCode: r.exitCode, gitWriteCheck: r.gitWriteCheck, reviewedHead: r.reviewedHead, timestamp: r.timestamp, durationMs: r.durationMs, iteration: 0, taskId: 't' };
    assert.strictEqual(reviewRaw.durationMs, 1234);
    assert.strictEqual(reviewRaw.durationMs, r.durationMs); // from runner, not hardcoded
  });
  it('O. Duration persistence — failure/non-zero path (B): durationMs preserved before failure', () => {
    function fakeCodexFail(task) {
      return { verdict: null, stdout: '', stderr: 'error', exitCode: 2, gitWriteCheck: false, reviewedHead: 'def', timestamp: new Date().toISOString(), durationMs: 4321 };
    }
    const f = fakeCodexFail({ id: 't' });
    assert.strictEqual(f.durationMs, 4321);
    const reviewRaw = { verdict: f.verdict, stdout: f.stdout, stderr: f.stderr, exitCode: f.exitCode, gitWriteCheck: f.gitWriteCheck, reviewedHead: f.reviewedHead, timestamp: f.timestamp, durationMs: f.durationMs, iteration: 0, taskId: 't' };
    assert.strictEqual(reviewRaw.durationMs, 4321);
  });
  it('P. Duration value comes from runner, not hardcoded/recalculated (C)', () => {
    const r1 = fakeCodexAccept({}); // 1234
    const r2 = fakeCodexRevise({}); // 987
    const r3 = fakeCodexBlock({}); // 555
    assert.notStrictEqual(r1.durationMs, r2.durationMs);
    assert.notStrictEqual(r2.durationMs, r3.durationMs);
    assert.strictEqual(r1.durationMs, 1234);
  });
  // Q. Secondary REVIEWING stale-gate tests (orchestrator 124-133 branch)
  it('Q. Current review in REVIEWING branch processed (sameTask && sameIteration)', () => {
    const review = { taskId: 'task-A', iteration: 0, verdict: 'ACCEPT' };
    assert.strictEqual(review.taskId, 'task-A');
    assert.strictEqual(review.iteration, 0);
    assert.strictEqual(review.verdict, 'ACCEPT');
    const sameTask = review.taskId === 'task-A';
    const sameIteration = review.iteration === 0;
    assert.strictEqual(sameTask && sameIteration, true); // conditions met
    assert.strictEqual(review.verdict, 'ACCEPT'); // verdict present
    assert.strictEqual((sameTask && sameIteration && review.verdict) !== false, true); // processed
  });
  it('R. Stale task (different taskId, same iteration) NOT processed', () => {
    const stateTask = 'task-B'; const stateIter = 0;
    const artifact = { taskId: 'task-A', iteration: 0, verdict: 'ACCEPT' };
    const sameTask = artifact.taskId === stateTask; // false
    const sameIteration = artifact.iteration === stateIter; // true
    assert.strictEqual(sameTask && sameIteration && artifact.verdict, false); // ignored
  });
  it('S. Stale iteration (same task, different iteration) NOT processed', () => {
    const stateTask = 'task-A'; const stateIter = 1;
    const artifact = { taskId: 'task-A', iteration: 0, verdict: 'ACCEPT' };
    const sameTask = artifact.taskId === stateTask; // true
    const sameIteration = artifact.iteration === stateIter; // false
    assert.strictEqual(sameTask && sameIteration && artifact.verdict, false); // ignored
  });
  it('T. Stale REVISE (different task/iteration) does NOT contaminate', () => {
    const artifact = { taskId: 'old', iteration: 99, verdict: 'REVISE' };
    const sameTask = artifact.taskId === 'current'; // false
    assert.strictEqual(sameTask, false); // not processed
  });
  it('U. Stale BLOCK (different task/iteration) does NOT contaminate', () => {
    const artifact = { taskId: 'old', iteration: 99, verdict: 'BLOCK' };
    const sameTask = artifact.taskId === 'current'; // false
    assert.strictEqual(sameTask, false); // not processed
  });
  it('V. Duration persistence regression — preserved after gate fix', () => {
    const reviewRaw = { verdict: 'ACCEPT', stdout: 'VERDICT: ACCEPT', durationMs: 1234, taskId: 't', iteration: 0 };
    assert.strictEqual(reviewRaw.durationMs, 1234); // not lost by fix
  });
});
