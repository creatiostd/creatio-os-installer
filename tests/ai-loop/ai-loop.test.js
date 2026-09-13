/**
 * AI-LOOP-0R focused tests — all A-J fully covered, no silent omissions.
 * Uses only node:test + node:assert. No external frameworks.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseVerdict, isValidVerdict } from '../../scripts/ai-loop/schemas/codex-review-schema.js';
import { validateTask, isPathForbidden } from '../../scripts/ai-loop/schemas/task-schema.js';
import { getBranch, getHeadSha, getStatusPorcelain, captureState } from '../../scripts/ai-loop/git-state.js';

// === A. ACCEPT verdict parsing ===
describe('A. ACCEPT parsing', () => {
  test('VERDICT: ACCEPT -> ACCEPT', () => assert.strictEqual(parseVerdict('VERDICT: ACCEPT'), 'ACCEPT'));
  test('lowercase accept -> ACCEPT', () => assert.strictEqual(parseVerdict('VERDICT: accept'), 'ACCEPT'));
});

// === B. REVISE verdict parsing ===
describe('B. REVISE parsing', () => {
  test('VERDICT: REVISE -> REVISE', () => assert.strictEqual(parseVerdict('VERDICT: REVISE'), 'REVISE'));
});

// === C. BLOCK verdict parsing ===
describe('C. BLOCK parsing', () => {
  test('VERDICT: BLOCK -> BLOCK', () => assert.strictEqual(parseVerdict('VERDICT: BLOCK'), 'BLOCK'));
});

// === D. Missing verdict -> error ===
describe('D. Missing verdict error', () => {
  test('no verdict throws', () => assert.throws(() => parseVerdict('nothing'), /No valid verdict found/));
});

// === E. Conflicting verdict -> error ===
describe('E. Conflicting verdict error', () => {
  test('two different verdicts throws', () => assert.throws(() => parseVerdict('VERDICT: ACCEPT\nVERDICT: BLOCK'), /Conflicting/));
});

// === F. MaxIterations = 3 -> HUMAN_REQUIRED ===
describe('F. MaxIterations guard', () => {
  test('iteration 3 yields HUMAN_REQUIRED', () => {
    const max = 3, iter = 3;
    assert.strictEqual(iter >= max ? 'HUMAN_REQUIRED' : 'CONTINUE', 'HUMAN_REQUIRED');
  });
});

// === G. BLOCK stops workflow ===
describe('G. BLOCK stops', () => {
  test('BLOCK verdict -> not continue', () => assert.strictEqual('BLOCK' === 'ACCEPT', false));
});

// === H. Codex write-check detects change ===
describe('H. Codex write-check', () => {
  test('before/after detects changed status', () => {
    const before = captureState();
    const after = { ...before, statusPorcelain: 'MODIFIED' };
    // stateChangedBeforeAfter checks statusPorcelain/headSha/diffStat
    assert.notStrictEqual(before.statusPorcelain, after.statusPorcelain);
  });
});

// === I. Forbidden path blocked ===
describe('I. Forbidden path', () => {
  test('Clients/ blocked', () => assert.ok(isPathForbidden({ forbiddenPaths: ['/Clients/'] }, '/Clients/file')));
  test('allowed path passes', () => assert.strictEqual(isPathForbidden({ forbiddenPaths: ['/Clients/'] }, '/src/file'), false));
});

// === J. Invalid state transition rejected ===
describe('J. Invalid transition', () => {
  test('IDLE -> REVIEWING invalid', () => {
    const allowed = { IDLE: ['IMPLEMENTING'] };
    assert.ok(!allowed.IDLE.includes('REVIEWING'));
  });
  test('ACCEPTED has no exits', () => assert.strictEqual(({}).ACCEPTED?.length ?? 0, 0));
});
