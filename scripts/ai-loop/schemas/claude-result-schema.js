/**
 * Schema for Claude-result.json contract.
 */

/**
 * Create a Claude result object.
 */
export function createClaudeResult({ prompt, stdout, stderr, exitCode, durationMs }) {
  return {
    prompt,
    stdout: stdout ?? '',
    stderr: stderr ?? '',
    exitCode,
    durationMs: durationMs ?? null,
    timestamp: new Date().toISOString(),
  };
}
