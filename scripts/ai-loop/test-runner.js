/**
 * Test-runner.js — executes the project test suite as TESTING-phase evidence.
 * Uses spawn with a hard timeout. No shell interpolation of task input.
 */

import { spawn } from 'node:child_process';
import { emitEvent, writeActorLog } from './stream-observability.js';

function resolveCommand(opts) {
  if (opts.command) {
    return { command: opts.command, args: opts.args || [] };
  }
  const envCmd = process.env.AI_LOOP_TEST_CMD;
  if (envCmd) {
    const parts = envCmd.trim().split(/\s+/).filter(Boolean);
    return { command: parts[0], args: parts.slice(1) };
  }
  return { command: 'npm', args: ['test'] };
}

export function runTests(opts = {}) {
  const {
    timeoutMs = 300000,
    cwd = process.cwd(),
    iteration = 0,
    runId = null,
    taskId = null,
  } = opts;

  const { command, args } = resolveCommand(opts);
  const label = [command, ...args].join(' ');
  const start = Date.now();

  return new Promise((resolve) => {
    emitEvent({ runId, taskId, iteration, actor: 'tests', event: 'actor_started', message: 'test run start: ' + label, status: 'running' });

    let child;
    try {
      child = spawn(command, args, { cwd, env: { ...process.env }, timeout: timeoutMs });
    } catch (e) {
      const durationMs = Date.now() - start;
      emitEvent({ runId, taskId, iteration, actor: 'tests', event: 'actor_finished', message: e.message, status: 'failed', exitCode: 127 });
      resolve({ command: label, stdout: '', stderr: e.message, exitCode: 127, durationMs });
      return;
    }

    let stdout = '';
    let stderr = '';
    child.stdin?.end();

    child.stdout.on('data', (d) => {
      const s = d.toString();
      stdout += s;
      writeActorLog('tests', s);
      emitEvent({ runId, taskId, iteration, actor: 'tests', event: 'stdout', message: s.substring(0, 200).replace(/\n/g, ' '), status: 'running' });
    });
    child.stderr.on('data', (d) => {
      const s = d.toString();
      stderr += s;
      writeActorLog('tests', s);
      emitEvent({ runId, taskId, iteration, actor: 'tests', event: 'stderr', message: s.substring(0, 200).replace(/\n/g, ' '), status: 'running' });
    });
    child.on('close', (code, signal) => {
      const durationMs = Date.now() - start;
      const exitCode = code ?? (signal ? 1 : 0);
      emitEvent({ runId, taskId, iteration, actor: 'tests', event: 'actor_finished', message: 'exit=' + exitCode, status: exitCode === 0 ? 'finished' : 'failed', exitCode });
      resolve({ command: label, stdout: stdout.trim(), stderr: stderr.trim() || (signal ? 'SIGTERM' : ''), exitCode, durationMs });
    });
    child.on('error', (e) => {
      const durationMs = Date.now() - start;
      emitEvent({ runId, taskId, iteration, actor: 'tests', event: 'actor_finished', message: e.message, status: 'failed', exitCode: 1 });
      resolve({ command: label, stdout: stdout.trim(), stderr: stderr.trim() || e.message, exitCode: 1, durationMs });
    });
    const timer = setTimeout(() => { try { child.kill('SIGTERM'); } catch {} }, timeoutMs);
    child.on('close', () => clearTimeout(timer));
  });
}

export default {
  runTests,
};
