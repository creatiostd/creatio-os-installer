/**
 * Claude-runner.js — resilient launcher resolution for Claude Code.
 * Resolution order:
 *   1. opts.executable
 *   2. CLAUDE_BIN when valid
 *   3. claude available on PATH
 *   4. native Claude binary bundled with VS Code extension
 *
 * Uses execFile with separated args.
 */

import { spawn } from 'node:child_process';
import { emitEvent, writeActorLog } from './stream-observability.js';
import {
  accessSync,
  constants,
  readdirSync,
} from 'node:fs';
import { homedir } from 'node:os';
import {
  delimiter,
  join,
} from 'node:path';

function isExecutable(path) {
  if (!path) return false;

  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveFromPath(env = process.env) {
  const entries = String(env.PATH || '')
    .split(delimiter)
    .filter(Boolean);

  for (const dir of entries) {
    const candidate = join(dir, 'claude');
    if (isExecutable(candidate)) {
      return candidate;
    }
  }

  return null;
}

function resolveFromVsCode(home = homedir()) {
  const extensionRoots = [
    join(home, '.vscode', 'extensions'),
    join(home, '.vscode-insiders', 'extensions'),
  ];

  const candidates = [];

  for (const root of extensionRoots) {
    let entries;

    try {
      entries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (!entry.name.startsWith('anthropic.claude-code-')) continue;

      const candidate = join(
        root,
        entry.name,
        'resources',
        'native-binary',
        'claude'
      );

      if (isExecutable(candidate)) {
        candidates.push({
          name: entry.name,
          path: candidate,
        });
      }
    }
  }

  candidates.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  );

  return candidates.at(-1)?.path || null;
}

export function resolveClaudeExecutable(opts = {}) {
  const env = opts.env || process.env;

  if (isExecutable(opts.executable)) {
    return opts.executable;
  }

  if (isExecutable(env.CLAUDE_BIN)) {
    return env.CLAUDE_BIN;
  }

  const fromPath = resolveFromPath(env);
  if (fromPath) {
    return fromPath;
  }

  const fromVsCode = resolveFromVsCode(opts.homeDir || homedir());
  if (fromVsCode) {
    return fromVsCode;
  }

  return null;
}

export function runClaude(prompt, opts = {}) {
  const {
    timeoutMs = 300000,
    cwd = process.cwd(),
  } = opts;

  const executable = resolveClaudeExecutable(opts);
  const start = Date.now();

  if (!executable) {
    return Promise.resolve({
      stdout: '',
      stderr: 'CLAUDE_EXECUTABLE_NOT_FOUND',
      exitCode: 127,
      durationMs: Date.now() - start,
    });
  }

  return new Promise((resolve) => {
    const permissionMode =
      process.env.CLAUDE_PERMISSION_MODE || 'acceptEdits';
    const iteration = opts.iteration ?? 0;
    emitEvent({ runId: opts.runId || null, taskId: opts.taskId || null, iteration, actor: 'claude', event: 'actor_started', message: 'claude spawn start', status: 'running' });
    const child = spawn(
      executable,
      [ '--permission-mode', permissionMode, '-p', prompt ],
      { cwd, env: { ...process.env }, timeout: timeoutMs }
    );
    let stdout = '';
    let stderr = '';
    child.stdin?.end();

    child.stdout.on('data', (d) => { const s = d.toString(); stdout += s; process.stdout.write('[CLAUDE i' + iteration + '] ' + s); writeActorLog('claude', s); emitEvent({ runId: opts.runId || null, taskId: opts.taskId || null, iteration, actor: 'claude', event: 'stdout', message: s.substring(0, 200).replace(/\n/g, ' '), status: 'running' }); });
    child.stderr.on('data', (d) => { const s = d.toString(); stderr += s; process.stderr.write('[CLAUDE i' + iteration + '] ' + s); writeActorLog('claude', s); emitEvent({ runId: opts.runId || null, taskId: opts.taskId || null, iteration, actor: 'claude', event: 'stderr', message: s.substring(0, 200).replace(/\n/g, ' '), status: 'running' }); });
    child.on('close', (code, signal) => {
      const durationMs = Date.now() - start;
      const exitCode = code ?? (signal ? 1 : 0);
      emitEvent({ runId: opts.runId || null, taskId: opts.taskId || null, iteration, actor: 'claude', event: 'actor_finished', message: 'exit=' + exitCode, status: exitCode === 0 ? 'finished' : 'failed', exitCode });
      resolve({ stdout: (stdout || '').trim(), stderr: (stderr || '').trim() || (signal ? 'SIGTERM' : ''), exitCode, durationMs });
    });
    child.on('error', (e) => {
      const durationMs = Date.now() - start;
      emitEvent({ runId: opts.runId || null, taskId: opts.taskId || null, iteration, actor: 'claude', event: 'actor_finished', message: e.message, status: 'failed', exitCode: 1 });
      resolve({ stdout: (stdout || '').trim(), stderr: (stderr || '').trim() || e.message, exitCode: 1, durationMs });
    });
    const timer = setTimeout(() => { try { child.kill('SIGTERM'); } catch {} }, timeoutMs);
    child.on('close', () => clearTimeout(timer));
  });
}

export default {
  resolveClaudeExecutable,
  runClaude,
};
