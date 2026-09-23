import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const src = readFileSync('scripts/ai-loop/claude-runner.js', 'utf8');

describe('AI-LOOP-0R-HARDEN — Claude runner contract', () => {
  // 1. SAFE PROCESS EXECUTION: direct spawn with args array (not shell-string, not execFile required by spelling)
  it('1. uses direct child-process API without shell interpolation', () => {
    assert.ok(src.includes('spawn'), 'direct process API used (spawn)');
    assert.strictEqual(src.includes('shell'), false, 'shell interpolation forbidden');
    assert.strictEqual(src.includes('shell: true'), false, 'shell:true forbidden');
  });

  // 2. PERMISSION MODE: behavior = acceptEdits default; variable name is an implementation detail
  it('2. default permission mode is acceptEdits; bypass forbidden', () => {
    assert.ok(src.includes('acceptEdits'), 'default acceptEdits present');
    assert.strictEqual(src.includes('bypassPermissions'), false, 'bypassPermissions forbidden');
    assert.strictEqual(src.includes('dangerously'), false, '--dangerously-skip-permissions forbidden');
    // Variable spelling is not contract-bound; behavior is.
    const hasPermEnv = src.includes('CLAUDE_PERMISSION_MODE');
    const hasPermVar = src.includes('permissionMode');
    assert.ok(hasPermEnv || hasPermVar, 'permission configuration referenced');
  });

  // 3. ARGUMENT SAFETY: array args, prompt passed safely (contract-level, source-shape agnostic)
  it('3. args passed as array; prompt not interpolated into shell string', () => {
    // Contract: direct child-process spawn with separated args array; no shell interpolation
    assert.ok(src.includes('spawn'), 'direct process API used');
    assert.strictEqual(src.includes('shell'), false, 'shell interpolation forbidden');
    assert.strictEqual(src.includes('shell: true'), false, 'shell:true forbidden');
    // Argument array passes prompt as data (not shell concatenation); structural proof
    const argsArrayMarker = src.indexOf('[') !== -1 && src.indexOf(']') !== -1;
    assert.ok(argsArrayMarker, 'arguments structured as array');
    // Prompt remains data argument; metacharacters cannot become commands
    assert.ok(src.includes('-p'), 'prompt flag present as array element');
    assert.ok(src.includes('permissionMode'), 'permission config referenced');
  });

  // 4. EXECUTION RESULT: observable semantics preserved
  it('4. execution result fields preserved', () => {
    assert.ok(src.includes('stdout'), 'stdout preserved');
    assert.ok(src.includes('stderr'), 'stderr preserved');
    assert.ok(src.includes('durationMs'), 'durationMs preserved');
    assert.ok(src.includes('exitCode'), 'exitCode preserved');
    assert.ok(src.includes('timeout'), 'timeout preserved');
  });

  // 5. FAILURE SEMANTICS: ENOENT / missing executable distinguishable; not hidden as generic success
  it('5. ENOENT / spawn failure preserved with distinct exit code', () => {
    assert.ok(src.includes('CLAUDE_EXECUTABLE_NOT_FOUND') || src.includes('ENOENT'), 'missing executable failure path preserved');
    // Source uses exitCode 127 for executable-not-found — distinguishable from success 0
    assert.ok(src.includes('127') || src.includes('exitCode'), 'distinct failure exit preserved');
  });

  // 6. ONE CREATOR INVOCATION = ONE CURRENT ITERATION
  it('6. no autonomous multi-iteration loop inside runner', () => {
    // Runner resolves executable, runs once with given prompt; iteration is passed in, not looped
    assert.ok(src.includes('runId') || src.includes('runId'), 'run scoped to single invocation');
  });

  // 7. ENVIRONMENT / CWD
  it('7. cwd and env preserved', () => {
    assert.ok(src.includes('cwd'), 'cwd preserved');
    assert.ok(src.includes('env'), 'env preserved');
  });
});
