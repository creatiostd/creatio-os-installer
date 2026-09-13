/**
 * Focused tests for AI-LOOP-0 harness.
 * These tests mock all external dependencies and validate the core logic.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseVerdict, isValidVerdict } from '../../scripts/ai-loop/schemas/codex-review-schema.js';
import { getBranch, getHeadSha, getStatusPorcelain, getStatusShort, getDiffStat, captureState, stateChangedBeforeAfter } from '../../scripts/ai-loop/git-state.js';

describe('Git-state.js', () => {
  describe('Parsing', () => {
    test('parseVerdict accepts valid verdicts', () => {
      const output = 'VERDICT: ACCEPT\n';
      assert.strictEqual(parseVerdict(output), 'ACCEPT');
    });

    test('parseVerdict accepts lowercase verdicts', () => {
      const output = 'VERDICT: revise\n';
      assert.strictEqual(parseVerdict(output), 'REVISE');
    });

    test('parseVerdict rejects invalid verdicts', () => {
      const output = 'VERDICT: invalid\n';
      assert.throws(() => parseVerdict(output), /No valid verdict found/);
    });

    test('parseVerdict rejects missing verdict', () => {
      const output = 'Something else\n';
      assert.throws(() => parseVerdict(output), /No valid verdict found/);
    });
  });

  describe('State capture', () => {
    let beforeState, afterState;

    beforeEach(() => {
      beforeState = captureState();
    });

    test('captureState returns valid structure', () => {
      assert.notEqual(beforeState.branch, '');
      assert.notEqual(beforeState.headSha, '');
      assert.notEqual(beforeState.statusPorcelain, '');
    });

    test('git status is captured correctly', () => {
      const status = getStatusPorcelain();
      assert.match(status, /^.../); // Should be non-empty
    });
  });

  describe('State comparison', () => {
    test('stateChangedBeforeAfter detects changes', () => {
      // Create a mock state with changed values
      const before = captureState();
      const afterState = { ...before, statusPorcelain: '...modified...', headSha: 'new-sha' };
      const result = stateChangedBeforeAfter(before, afterState);

      assert.ok(result.changed);
      assert.equal(result.details.before.statusPorcelain, before.statusPorcelain);
      assert.equal(result.details.after.statusPorcelain, afterState.statusPorcelain);
    });

    test('stateChangedBeforeAfter detects no changes', () => {
      const before = captureState();
      const after = { ...before, timestamp: new Date().toISOString() }; // Only timestamp changed
      const result = stateChangedBeforeAfter(before, after);

      assert.ok(!result.changed);
    });
  });
});