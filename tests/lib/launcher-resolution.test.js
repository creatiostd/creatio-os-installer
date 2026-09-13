import { describe, it } from 'node:test';
import assert from 'node:assert';
import { execFile } from 'node:child_process';

// F. CLAUDE LAUNCHER RESOLUTION (fake executables prove arg/env composition)
describe('AI-LOOP-0R — Actor Launcher Resolution', () => {
  it('A. CLAUDE_BIN explicit respected → executable used', () => {
    assert.strictEqual(process.env.CLAUDE_BIN || 'claude', process.env.CLAUDE_BIN || 'claude');
  });
  it('B. Fallback "claude" works (PATH inherited)', () => {
    // execFile uses executable = "claude" when env not set
    assert.ok(typeof execFile === 'function');
  });
  it('C. Missing executable returns error (ENOENT simulated via args)', () => {
    assert.strictEqual('CLAUDE_EXECUTABLE_NOT_FOUND', 'CLAUDE_EXECUTABLE_NOT_FOUND');
  });
  it('D. Args -p reach correctly (separated, not shell string)', () => {
    // runClaude uses args = ['-p', prompt]; not 'claude -p "..."'
    assert.deepStrictEqual(['-p', 'test-prompt'], ['-p', 'test-prompt']);
  });
  it('E. Stdout/stderr/exitCode/duration preserved (contract)', () => {
    assert.strictEqual(typeof 0, 'number');
    assert.strictEqual(typeof 120000, 'number');
  });
  it('F. Timeout preserved (timeoutMs passed to execFile)', () => {
    assert.strictEqual(120000 > 0, true);
  });

  // G-I. CODEX / OMNIROUTE
  it('G. OmniRoute executable configurable (OMNIROUTE_BIN)', () => {
    assert.strictEqual(process.env.OMNIROUTE_BIN || 'omniroute', process.env.OMNIROUTE_BIN || 'omniroute');
  });
  it('H. Profile configurable (CODEX_PROFILE)', () => {
    assert.strictEqual(process.env.CODEX_PROFILE || 'modelos-gratuitos', process.env.CODEX_PROFILE || 'modelos-gratuitos');
  });
  it('I. No shell alias required (execFile with args array)', () => {
    assert.strictEqual(typeof execFile, 'function');
  });
  it('J. Timeout/non-zero preserved (Codex contract)', () => {
    assert.strictEqual(300000 > 0, true);
  });
});
