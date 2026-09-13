/**
 * Claude-runner.js — minimal wrapper for Claude -p.
 * No product logic. Just execution.
 */

import { execSync } from 'node:child_process';

/**
 * Run Claude with a prompt.
 * @param {string} prompt
 * @param {object} opts
 * @param {number} opts.timeoutMs
 * @param {string} opts.cwd
 * @returns {{ stdout: string, stderr: string, exitCode: number, durationMs: number }}
 */
export function runClaude(prompt, opts = {}) {
  const { timeoutMs = 120000, cwd = process.cwd() } = opts;

  const start = Date.now();

  try {
    const stdout = execSync(`claude -p "${prompt.replace(/"/g, '\\"')}"`, {
      cwd,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    });

    return {
      stdout: stdout.trim(),
      stderr: '',
      exitCode: 0,
      durationMs: Date.now() - start,
    };
  } catch (err) {
    return {
      stdout: err.stdout ? err.stdout.trim() : '',
      stderr: err.stderr ? err.stderr.trim() : err.message,
      exitCode: err.status ?? 1,
      durationMs: Date.now() - start,
    };
  }
}

export default { runClaude };