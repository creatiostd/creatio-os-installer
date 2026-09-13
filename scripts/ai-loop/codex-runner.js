/**
 * Codex-runner.js — minimal wrapper for Codex as REVIEWER.
 * Enforces read-only behavior via Git state comparison.
 */

import { execSync } from 'node:child_process';
import { captureState, stateChangedBeforeAfter } from './git-state.js';
import { parseVerdict } from './schemas/codex-review-schema.js';

/**
 * Build the reviewer prompt.
 * @param {object} task
 * @returns {string}
 */
export function buildReviewerPrompt(task) {
  return [
    'You are a REVIEWER. You must NOT write any files.',
    'You must NOT implement anything.',
    'You must ONLY review the scope below.',
    '',
    `Task ID: ${task.id}`,
    `Title: ${task.title}`,
    `Objective: ${task.objective}`,
    `Scope: ${task.scope}`,
    `Allowed paths: ${task.allowedPaths.join(', ')}`,
    `Forbidden paths: ${task.forbiddenPaths.join(', ')}`,
    '',
    'Evaluate the following aspects:',
    '- Bugs and regressions',
    '- Contract compliance',
    '- Security issues',
    '- Architecture violations',
    '- Test coverage',
    '',
    'Your final line MUST be one of:',
    'VERDICT: ACCEPT',
    'VERDICT: REVISE',
    'VERDICT: BLOCK',
    '',
    'Do not modify any files.',
  ].join('\n');
}

/**
 * Run Codex as a reviewer.
 * @param {object} task
 * @param {object} opts
 * @param {number} opts.timeoutMs
 * @param {string} opts.cwd
 * @returns {{ verdict: string, stdout: string, stderr: string, exitCode: number, gitWriteCheck: boolean, reviewedHead: string, timestamp: string }}
 */
export function runCodexReviewer(task, opts = {}) {
  const { timeoutMs = 300000, cwd = process.cwd() } = opts;

  // Capture Git state BEFORE Codex runs
  const beforeState = captureState();
  const beforeHeadSha = beforeState.headSha;

  const prompt = buildReviewerPrompt(task);

  const start = Date.now();

  try {
    const stdout = execSync(
      `npx -y @openai/codex@0.154.0 exec "${prompt.replace(/"/g, '\\"')}"`,
      {
        cwd,
        encoding: 'utf8',
        timeout: timeoutMs,
        maxBuffer: 10 * 1024 * 1024,
      }
    );

    const stdoutStr = stdout.trim();
    const stderrStr = '';
    const exitCode = 0;

    // Capture Git state AFTER Codex runs
    const afterState = captureState();

    // Check if Codex wrote anything
    const writeCheck = stateChangedBeforeAfter(beforeState, afterState);

    // Parse verdict
    let verdict;
    try {
      verdict = parseVerdict(stdoutStr);
    } catch (e) {
      throw new Error(`Codex output failed verdict parsing: ${e.message}`);
    }

    return {
      verdict,
      stdout: stdoutStr,
      stderr: stderrStr,
      exitCode,
      gitWriteCheck: writeCheck.changed,
      reviewedHead: afterState.headSha,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    const stdoutStr = err.stdout ? err.stdout.trim() : '';
    const stderrStr = err.stderr ? err.stderr.trim() : err.message;

    // Capture Git state AFTER Codex runs (even on failure)
    const afterState = captureState();
    const writeCheck = stateChangedBeforeAfter(beforeState, afterState);

    // Try to parse verdict from stdout even on failure
    let verdict = null;
    try {
      verdict = parseVerdict(stdoutStr);
    } catch (e) {
      // No valid verdict found
    }

    return {
      verdict,
      stdout: stdoutStr,
      stderr: stderrStr,
      exitCode: err.status ?? 1,
      gitWriteCheck: writeCheck.changed,
      reviewedHead: afterState.headSha,
      timestamp: new Date().toISOString(),
    };
  }
}

export default { runCodexReviewer, buildReviewerPrompt };