/**
 * Schema for Claude-result.json contract.
 */

/**
 * Create a Claude result object.
 */
export function createClaudeResult({ prompt, stdout, stderr, exitCode, durationMs, taskId, iteration, runId }) {
  return {
    prompt,
    stdout: stdout ?? '',
    stderr: stderr ?? '',
    exitCode,
    durationMs: durationMs ?? null,
    timestamp: new Date().toISOString(),
    taskId: taskId ?? null,
    iteration: typeof iteration === 'number' ? iteration : null,
    runId: runId ?? null,
  };
}
