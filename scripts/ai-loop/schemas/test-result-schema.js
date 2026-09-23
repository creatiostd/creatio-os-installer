/**
 * Schema for test-result.json contract (TESTING-phase evidence).
 */

export function createTestResult({ command, stdout, stderr, exitCode, durationMs, taskId, iteration, runId }) {
  return {
    command: command ?? null,
    stdout: stdout ?? '',
    stderr: stderr ?? '',
    exitCode,
    passed: exitCode === 0,
    durationMs: durationMs ?? null,
    timestamp: new Date().toISOString(),
    taskId: taskId ?? null,
    iteration: typeof iteration === 'number' ? iteration : null,
    runId: runId ?? null,
  };
}

export default { createTestResult };
