/**
 * AI-LOOP-0R installer tests — validates Phase 1 integration.
 * Uses node:test + node:assert. No external frameworks.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import {
  installAiLoopCode,
  initializeAiLoopState,
  installAiLoop,
  DEFAULT_LOOP_STATE,
  AI_LOOP_DIR_NAME,
  AI_LOOP_STATE_FILENAME,
  AI_LOOP_INSTALL_ERROR_CODES,
} from '../../src/lib/aiLoopInstaller.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const installerRoot = join(__dirname, '..', '..');

describe('installAiLoopCode', () => {
  test('copies scripts/ai-loop/ to client project', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-install-'));
    const result = await installAiLoopCode({ targetDir: dir, sourceDir: installerRoot });

    assert.equal(result.installed, true);
    assert.ok(result.fileCount > 0, 'should install at least one file');

    // Verify orchestrator.js exists in the target.
    await access(join(dir, 'scripts', 'ai-loop', 'orchestrator.js'));
    await access(join(dir, 'scripts', 'ai-loop', 'git-state.js'));
    await access(join(dir, 'scripts', 'ai-loop', 'schemas', 'task-schema.js'));
    await access(join(dir, 'scripts', 'ai-loop', 'schemas', 'codex-review-schema.js'));
    await access(join(dir, 'scripts', 'ai-loop', 'schemas', 'claude-result-schema.js'));
    await access(join(dir, 'scripts', 'ai-loop', 'claude-runner.js'));
    await access(join(dir, 'scripts', 'ai-loop', 'codex-runner.js'));
  });

  test('AI_LOOP_DIR resolution in orchestrator is correct for client project', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-path-'));
    await installAiLoopCode({ targetDir: dir, sourceDir: installerRoot });

    // Read orchestrator.js and verify it uses the correct relative path.
    const content = await readFile(join(dir, 'scripts', 'ai-loop', 'orchestrator.js'), 'utf-8');
    assert.ok(
      content.includes("join(__dirname, '..', '..', '.ai-loop')"),
      'orchestrator must resolve .ai-loop relative to __dirname going up two levels'
    );
  });

  test('throws when sourceDir is missing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-install-'));
    await assert.rejects(
      () => installAiLoopCode({ targetDir: dir }),
      /sourceDir is required/
    );
  });

  test('throws when targetDir is missing', async () => {
    await assert.rejects(
      () => installAiLoopCode({ sourceDir: installerRoot }),
      /targetDir is required/
    );
  });

  test('throws when source does not exist', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-install-'));
    await assert.rejects(
      () => installAiLoopCode({ targetDir: dir, sourceDir: '/nonexistent/path' }),
      /AI Loop source not found/
    );
  });

  test('throws drift error when target differs from source', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-drift-'));
    // First, install the code.
    await installAiLoopCode({ targetDir: dir, sourceDir: installerRoot });

    // Now, modify a file in the target to create drift.
    const orchestratorPath = join(dir, 'scripts', 'ai-loop', 'orchestrator.js');
    await writeFile(orchestratorPath, '// modified\n', 'utf-8');

    // Re-running installAiLoopCode should throw a drift error.
    await assert.rejects(
      () => installAiLoopCode({ targetDir: dir, sourceDir: installerRoot }),
      /AI Loop code drift detected/
    );
  });

  test('does nothing when target is identical to source', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-idempotent-'));
    // First install.
    const firstResult = await installAiLoopCode({ targetDir: dir, sourceDir: installerRoot });
    assert.equal(firstResult.installed, true);

    // Second install with same source should do nothing.
    const secondResult = await installAiLoopCode({ targetDir: dir, sourceDir: installerRoot });
    assert.equal(secondResult.installed, false);
    assert.equal(secondResult.fileCount, 0);
  });
});

describe('initializeAiLoopState', () => {
  test('creates .ai-loop/state.json with default IDLE state', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-state-'));
    const result = await initializeAiLoopState({ targetDir: dir });

    assert.equal(result.initialized, true);
    await access(result.statePath);

    const raw = await readFile(result.statePath, 'utf-8');
    const state = JSON.parse(raw);

    assert.equal(state.status, 'IDLE');
    assert.equal(state.iteration, 0);
    assert.equal(state.maxIterations, 3);
    assert.equal(state.taskId, null);
    assert.equal(state.startedAt, null);
    assert.ok(typeof state.updatedAt === 'string', 'updatedAt must be set');
  });

  test('does not overwrite existing valid state', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-state-'));
    await mkdir(join(dir, AI_LOOP_DIR_NAME), { recursive: true });

    const existingState = {
      status: 'IMPLEMENTING',
      iteration: 1,
      maxIterations: 3,
      taskId: 'task-123',
      startedAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    };
    await writeFile(
      join(dir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME),
      JSON.stringify(existingState, null, 2),
      'utf-8'
    );

    const result = await initializeAiLoopState({ targetDir: dir });
    assert.equal(result.initialized, false);

    // State must be unchanged.
    const raw = await readFile(result.statePath, 'utf-8');
    const state = JSON.parse(raw);
    assert.equal(state.status, 'IMPLEMENTING');
    assert.equal(state.iteration, 1);
  });

  test('throws when state file contains invalid JSON', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-state-'));
    await mkdir(join(dir, AI_LOOP_DIR_NAME), { recursive: true });
    await writeFile(
      join(dir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME),
      'NOT VALID JSON',
      'utf-8'
    );

    await assert.rejects(
      () => initializeAiLoopState({ targetDir: dir }),
      /Failed to parse AI Loop state file/
    );
  });

  test('throws when state file is missing required fields', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-state-'));
    await mkdir(join(dir, AI_LOOP_DIR_NAME), { recursive: true });
    const invalidState = { foo: 'bar' }; // missing status, iteration, maxIterations
    await writeFile(
      join(dir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME),
      JSON.stringify(invalidState, null, 2),
      'utf-8'
    );

    await assert.rejects(
      () => initializeAiLoopState({ targetDir: dir }),
      /AI Loop state file at .* is missing required fields or has invalid types/
    );
  });

  test('throws when targetDir is missing', async () => {
    await assert.rejects(
      () => initializeAiLoopState({}),
      /targetDir is required/
    );
  });
});

describe('installAiLoop (full)', () => {
  test('installs code and initializes state together', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-full-'));
    const result = await installAiLoop({ targetDir: dir, sourceDir: installerRoot });

    assert.equal(result.codeInstalled, true);
    assert.ok(result.fileCount > 0);
    assert.equal(result.stateInitialized, true);

    // Verify both code and state exist.
    await access(join(dir, 'scripts', 'ai-loop', 'orchestrator.js'));
    const raw = await readFile(result.statePath, 'utf-8');
    const state = JSON.parse(raw);
    assert.equal(state.status, 'IDLE');
  });

  test('idempotent: re-run does not destroy runtime state when code is up-to-date', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-full-'));

    // First install.
    await installAiLoop({ targetDir: dir, sourceDir: installerRoot });

    // Simulate runtime advancing the loop.
    const runningState = {
      status: 'REVIEWING',
      iteration: 2,
      maxIterations: 3,
      taskId: 'task-456',
      startedAt: '2026-09-10T10:00:00.000Z',
      updatedAt: '2026-09-10T10:05:00.000Z',
    };
    await writeFile(
      join(dir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME),
      JSON.stringify(runningState, null, 2),
      'utf-8'
    );

    // Write a fake Claude result.
    await writeFile(
      join(dir, AI_LOOP_DIR_NAME, 'claude-result.json'),
      JSON.stringify({ prompt: 'test', stdout: 'done', exitCode: 0 }, null, 2),
      'utf-8'
    );

    // Re-run install.
    const result = await installAiLoop({ targetDir: dir, sourceDir: installerRoot });
    // If the code is already identical to source, we do not reinstall it.
    assert.equal(result.codeInstalled, false);
    assert.equal(result.stateInitialized, false, 'state must not be re-initialized');

    // Runtime state must be preserved.
    const raw = await readFile(result.statePath, 'utf-8');
    const state = JSON.parse(raw);
    assert.equal(state.status, 'REVIEWING');
    assert.equal(state.iteration, 2);
    assert.equal(state.taskId, 'task-456');

    // Claude result must be preserved.
    await access(join(dir, AI_LOOP_DIR_NAME, 'claude-result.json'));
    const cr = JSON.parse(await readFile(join(dir, AI_LOOP_DIR_NAME, 'claude-result.json'), 'utf-8'));
    assert.equal(cr.stdout, 'done');
  });

  test('idempotent: re-run installs code if it has drifted', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-drift-test-'));

    // First install.
    await installAiLoop({ targetDir: dir, sourceDir: installerRoot });

    // Simulate runtime advancing the loop.
    const runningState = {
      status: 'REVIEWING',
      iteration: 2,
      maxIterations: 3,
      taskId: 'task-456',
      startedAt: '2026-09-10T10:00:00.000Z',
      updatedAt: '2026-09-10T10:05:00.000Z',
    };
    await writeFile(
      join(dir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME),
      JSON.stringify(runningState, null, 2),
      'utf-8'
    );

    // Write a fake Claude result.
    await writeFile(
      join(dir, AI_LOOP_DIR_NAME, 'claude-result.json'),
      JSON.stringify({ prompt: 'test', stdout: 'done', exitCode: 0 }, null, 2),
      'utf-8'
    );

    // Now, modify a file in the target to create drift.
    const orchestratorPath = join(dir, 'scripts', 'ai-loop', 'orchestrator.js');
    await writeFile(orchestratorPath, '// modified\n', 'utf-8');

    // Re-run install: should detect drift and throw.
    await assert.rejects(
      () => installAiLoop({ targetDir: dir, sourceDir: installerRoot }),
      /AI Loop code drift detected/
    );
  });

  test('throws on invalid state during re-run', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-loop-full-'));

    // First install.
    await installAiLoop({ targetDir: dir, sourceDir: installerRoot });

    // Corrupt the state file.
    await writeFile(
      join(dir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME),
      'CORRUPTED',
      'utf-8'
    );

    // Re-running installAiLoop should throw because state is invalid.
    await assert.rejects(
      () => installAiLoop({ targetDir: dir, sourceDir: installerRoot }),
      /Failed to parse AI Loop state file/
    );
  });

  test('install throws when sourceDir missing', async () => {
    await assert.rejects(
      () => installAiLoop({ targetDir: '/nonexistent', sourceDir: '/also-missing' }),
      /AI Loop source not found/
    );
  });
});
