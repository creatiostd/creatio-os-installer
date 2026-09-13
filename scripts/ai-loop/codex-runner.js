/**
 * Codex-runner.js — launcher resolution via OmniRoute.
 * Uses execFile (args separated); OMNIROUTE_BIN + CODEX_PROFILE env.
 */

import { execFile } from 'node:child_process';
import { captureState, stateChangedBeforeAfter } from './git-state.js';
import { parseVerdict } from './schemas/codex-review-schema.js';

export function buildReviewerPrompt(task) {
  return [
    'You are a REVIEWER (CRITIC / READ-ONLY). You must NOT write any files.',
    'Only review. Do NOT implement.',
    'You are ONLY the Critic; Claude (CREATOR) must not start you.',
    'The orchestrator alone calls you; do NOT produce verdict in Claude name.',
    '',
    `Task ID: ${task.id}`,
    `Title: ${task.title}`,
    `Objective: ${task.objective}`,
    `Scope: ${JSON.stringify(task.scope || {})}`,
    `Allowed paths: ${JSON.stringify(task.allowedPaths || [])}`,
    `Forbidden paths: ${JSON.stringify(task.forbiddenPaths || [])}`,
    '',
    'Check: bugs, contract, security, architecture, tests.',
    '',
    'Final line MUST be: VERDICT: ACCEPT | REVISE | BLOCK',
    '',
    'Do NOT modify files.',
  ].join('\n');
}

export function runCodexReviewer(task, opts = {}) {
  const { timeoutMs = 300000, cwd = process.cwd() } = opts;
  const executable = process.env.OMNIROUTE_BIN || 'omniroute';
  const profile = process.env.CODEX_PROFILE || 'modelos-gratuitos';

  const beforeState = captureState();
  const beforeHeadSha = beforeState.headSha;
  const prompt = buildReviewerPrompt(task);
  const start = Date.now();

  return new Promise((resolve) => {
    // Launch via OmniRoute: executable args separated (not shell string)
    const args = [
      'launch-codex',
      '--profile', profile,
      '--',
      'exec',
      '--sandbox', 'read-only',
      prompt,
    ];
    const child = execFile(executable, args, {
      cwd,
      env: { ...process.env },
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    }, (err, stdout, stderr) => {
      const durationMs = Date.now() - start;
      const stdoutStr = (stdout || '').trim();
      const stderrStr = (stderr || '').trim() || (err ? err.message : '');
      const exitCode = err ? (err.code ?? 1) : 0;

      const afterState = captureState();
      const writeCheck = stateChangedBeforeAfter(beforeState, afterState);

      let verdict = null;
      try {
        verdict = parseVerdict(stdoutStr);
      } catch (e) {
        // No valid verdict found — allowed on failure
      }

      resolve({
        verdict,
        stdout: stdoutStr,
        stderr: stderrStr,
        exitCode,
        gitWriteCheck: writeCheck.changed,
        reviewedHead: afterState.headSha,
        timestamp: new Date().toISOString(),
        durationMs,
      });
    });
    child.stdin?.end();
    child.on('error', (e) => {
      const durationMs = Date.now() - start;
      const afterState = captureState();
      resolve({
        stdout: '',
        stderr: 'OMNIROUTE_EXECUTABLE_NOT_FOUND: ' + executable,
        exitCode: 127,
        verdict: null,
        gitWriteCheck: stateChangedBeforeAfter(beforeState, afterState).changed,
        reviewedHead: afterState.headSha,
        timestamp: new Date().toISOString(),
        durationMs,
      });
    });
  });
}

export default { runCodexReviewer, buildReviewerPrompt };
