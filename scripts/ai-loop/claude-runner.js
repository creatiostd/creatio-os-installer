/**
 * Claude-runner.js — launcher resolution for REAL native binary.
 * Uses execFile (args separated, no quoting) + CLAUDE_BIN env.
 * Preserves timeout/stdout/stderr/exitCode/duration.
 */

import { execFile } from 'node:child_process';

export function runClaude(prompt, opts = {}) {
  const { timeoutMs = 300000, cwd = process.cwd() } = opts;
  const executable = process.env.CLAUDE_BIN || 'claude';
  const start = Date.now();

  return new Promise((resolve) => {
    const child = execFile(executable, ['-p', prompt], {
      cwd,
      env: { ...process.env },
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    }, (err, stdout, stderr) => {
      const durationMs = Date.now() - start;
      if (err) {
        resolve({
          stdout: (stdout || '').trim(),
          stderr: (stderr || '').trim() || err.message,
          exitCode: err.code ?? 1,
          durationMs,
        });
      } else {
        resolve({ stdout: (stdout || '').trim(), stderr: (stderr || '').trim(), exitCode: 0, durationMs });
      }
    });
    child.on('error', (e) => {
      if (e.code === 'ENOENT') {
        resolve({ stdout: '', stderr: 'CLAUDE_EXECUTABLE_NOT_FOUND: ' + executable, exitCode: 127, durationMs: Date.now() - start });
      }
    });
  });
}

export default { runClaude };
