// AI-LOOP-0R — src/lib/aiLoopInstaller.js
// ============================================================================
// AI Loop Installer (Phase 1 — AI-LOOP-0R)
//
// Purpose:
//   Install the permanent AI Loop code and initialize runtime state
//   into a client instance during `creatio-os init`.
//
// Architectural role:
//   - Source of truth: scripts/ai-loop/ in the installer root.
//   - Installed destination: scripts/ai-loop/ in the client project root.
//   - Runtime state: .ai-loop/ in the client project root.
//
// Responsibilities:
//   A. Copy permanent AI Loop code (orchestrator, runners, schemas, git-state)
//      from the installer's scripts/ai-loop/ to the client project.
//      Uses drift-aware copying: if the destination exists and is identical to
//      the source, do nothing; if it exists and differs, throw a drift error.
//   B. Initialize .ai-loop/state.json with default IDLE state if it does not
//      already exist.
//   C. Never destroy valid runtime state on re-execution (idempotent).
//   D. Never touch client-owned content.
//
// Path contract:
//   The orchestrator resolves its AI_LOOP_DIR relative to __dirname:
//     join(__dirname, '..', '..', '.ai-loop')
//   When scripts/ai-loop/orchestrator.js is installed at
//     <client>/scripts/ai-loop/orchestrator.js
//   this resolves to <client>/.ai-loop — which is correct.
//
// ============================================================================

import { mkdir, readdir, readFile, writeFile, stat, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, relative, dirname } from 'node:path';
import { createHash } from 'node:crypto';

// Closed constants for AI Loop installer.
export const AI_LOOP_INSTALLER_VERSION = '0.1.0';

export const AI_LOOP_STATE_FILENAME = 'state.json';
export const AI_LOOP_DIR_NAME = '.ai-loop';
export const AI_LOOP_SCRIPTS_DIR_NAME = 'scripts';

// Default runtime state for a fresh project.
export const DEFAULT_LOOP_STATE = Object.freeze({
  status: 'IDLE',
  iteration: 0,
  maxIterations: 3,
  taskId: null,
  startedAt: null,
  updatedAt: null,
});

// Error codes for the AI Loop installer.
export const AI_LOOP_INSTALL_ERROR_CODES = Object.freeze({
  NULL_INPUT: 'CREATIO_AI_LOOP_INSTALL_NULL_INPUT',
  SOURCE_NOT_FOUND: 'CREATIO_AI_LOOP_INSTALL_SOURCE_NOT_FOUND',
  WRITE_FAILED: 'CREATIO_AI_LOOP_INSTALL_WRITE_FAILED',
  DRIFT_DETECTED: 'CREATIO_AI_LOOP_INSTALL_DRIFT',
  INVALID_STATE: 'CREATIO_AI_LOOP_INVALID_STATE',
});

function aiLoopError(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  for (const k of Object.keys(extra)) err[k] = extra[k];
  return err;
}

// ---------------------------------------------------------------------------
// Helper: deep directory equality check (used for drift detection)
// ---------------------------------------------------------------------------
/**
 * Recursively checks if two directories are identical (same file tree and contents).
 * @param {string} dir1 - First directory path.
 * @param {string} dir2 - Second directory path.
 * @returns {Promise<boolean>} True if directories are identical.
 */
async function dirsAreEqual(dir1, dir2) {
  try {
    const [stats1, stats2] = await Promise.all([stat(dir1), stat(dir2)]);
    if (!stats1.isDirectory() || !stats2.isDirectory()) {
      return false;
    }
  } catch (err) {
    // If either stat fails, they are not equal.
    return false;
  }

  const getRelativeFiles = async (dir) => {
    const entries = await readdir(dir, { withFileTypes: true });
    const files = new Set();
    for (const entry of entries) {
      const rel = relative(dir, join(dir, entry.name));
      if (entry.isDirectory()) {
        const subFiles = await getRelativeFiles(join(dir, entry.name));
        for (const f of subFiles) {
          files.add(join(rel, f));
        }
      } else {
        files.add(rel);
      }
    }
    return files;
  };

  const [files1, files2] = await Promise.all([
    getRelativeFiles(dir1),
    getRelativeFiles(dir2),
  ]);

  if (files1.size !== files2.size) {
    return false;
  }

  for (const rel of files1) {
    if (!files2.has(rel)) {
      return false;
    }
    const content1 = await readFile(join(dir1, rel));
    const content2 = await readFile(join(dir2, rel));
    if (!content1.equals(content2)) {
      return false;
    }
  }

  return true;
}

// ---------------------------------------------------------------------------
// Part A: Install permanent AI Loop code (with drift detection)
// ---------------------------------------------------------------------------
// Copy scripts/ai-loop/ from installer source to client project.
// If the destination does not exist, copy the source.
// If the destination exists and is identical to the source, do nothing.
// If the destination exists and differs from the source, throw a drift error.
// ---------------------------------------------------------------------------

/**
 * Install the permanent AI Loop scripts into the client project.
 * Copies scripts/ai-loop/ from the installer source root to the
 * client's scripts/ai-loop/ with drift detection.
 *
 * @param {object} args
 * @param {string} args.targetDir   Client project root.
 * @param {string} args.sourceDir   Installer source root (containing scripts/ai-loop/).
 * @returns {Promise<{ installed: boolean, fileCount: number }>}
 */
export async function installAiLoopCode({ targetDir, sourceDir } = {}) {
  if (!targetDir || typeof targetDir !== 'string') {
    throw aiLoopError(AI_LOOP_INSTALL_ERROR_CODES.NULL_INPUT, 'installAiLoopCode: targetDir is required');
  }
  if (!sourceDir || typeof sourceDir !== 'string') {
    throw aiLoopError(AI_LOOP_INSTALL_ERROR_CODES.NULL_INPUT, 'installAiLoopCode: sourceDir is required');
  }

  const sourceAiLoopDir = join(sourceDir, AI_LOOP_SCRIPTS_DIR_NAME, 'ai-loop');
  const targetAiLoopDir = join(targetDir, AI_LOOP_SCRIPTS_DIR_NAME, 'ai-loop');

  // Check that source exists.
  try {
    await readdir(sourceAiLoopDir);
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw aiLoopError(
        AI_LOOP_INSTALL_ERROR_CODES.SOURCE_NOT_FOUND,
        `AI Loop source not found at ${sourceAiLoopDir}`,
      );
    }
    throw err;
  }

  // If the target does not exist, we will copy the source.
  let targetExists = false;
  try {
    await stat(targetAiLoopDir);
    targetExists = true;
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw err;
    }
    // ENOENT means target does not exist -> we will copy.
  }

  if (!targetExists) {
    // Destination does not exist: copy the source.
    await mkdir(targetAiLoopDir, { recursive: true });
    await cp(sourceAiLoopDir, targetAiLoopDir, { recursive: true });

    // Count installed files for reporting.
    let fileCount = 0;
    async function countFiles(dir) {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          await countFiles(full);
        } else {
          fileCount++;
        }
      }
    }
    await countFiles(targetAiLoopDir);

    return { installed: true, fileCount };
  }

  // Destination exists: check if it is identical to the source.
  const identical = await dirsAreEqual(sourceAiLoopDir, targetAiLoopDir);
  if (identical) {
    // No drift: do nothing.
    return { installed: false, fileCount: 0 };
  }

  // Drift detected: the destination exists but differs from the source.
  throw aiLoopError(
    AI_LOOP_INSTALL_ERROR_CODES.DRIFT_DETECTED,
    `AI Loop code drift detected in ${targetAiLoopDir}. ` +
      'The installed Loop code has been modified and differs from the canonical source. ' +
      'To restore the canonical version, remove the directory and re-run `creatio-os init`.',
    { path: targetAiLoopDir }
  );
}

// ---------------------------------------------------------------------------
// Part B: Initialize runtime state
// ---------------------------------------------------------------------------
// Create .ai-loop/state.json with default IDLE state if it does not
// already exist. Never overwrites an existing valid state file.
// If the state file exists but is invalid (invalid JSON or missing required fields),
// throw an error instead of silently resetting.
// ---------------------------------------------------------------------------

/**
 * Initialize the .ai-loop/ runtime directory with a default state.json
 * if it does not already exist.
 *
 * @param {object} args
 * @param {string} args.targetDir   Client project root.
 * @returns {Promise<{ initialized: boolean, statePath: string }>}
 */
export async function initializeAiLoopState({ targetDir } = {}) {
  if (!targetDir || typeof targetDir !== 'string') {
    throw aiLoopError(AI_LOOP_INSTALL_ERROR_CODES.NULL_INPUT, 'initializeAiLoopState: targetDir is required');
  }

  const aiLoopDir = join(targetDir, AI_LOOP_DIR_NAME);
  const statePath = join(aiLoopDir, AI_LOOP_STATE_FILENAME);

  // Check if state already exists and is valid.
  let raw;
  try {
    raw = await readFile(statePath, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      // No state file yet -> proceed to create.
    } else {
      // Some other error (e.g., permission) -> let it bubble.
      throw err;
    }
  }

  if (raw !== undefined) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      // Invalid JSON -> throw an error.
      throw aiLoopError(
        AI_LOOP_INSTALL_ERROR_CODES.INVALID_STATE,
        `Failed to parse AI Loop state file at ${statePath}: ${err.message}`,
        { path: statePath, cause: err }
      );
    }

    // Validate the parsed state has the minimum required fields.
    if (
      parsed &&
      typeof parsed.status === 'string' &&
      typeof parsed.iteration === 'number' &&
      typeof parsed.maxIterations === 'number'
    ) {
      // Valid state: do not overwrite.
      return { initialized: false, statePath };
    }

    // State exists but is missing required fields or has wrong types.
    throw aiLoopError(
      AI_LOOP_INSTALL_ERROR_CODES.INVALID_STATE,
      `AI Loop state file at ${statePath} is missing required fields or has invalid types.`,
      { path: statePath, state: parsed }
    );
  }

  // Create the .ai-loop/ directory and write default state.
  await mkdir(aiLoopDir, { recursive: true });
  const now = new Date().toISOString();
  const defaultState = {
    ...DEFAULT_LOOP_STATE,
    updatedAt: now,
  };
  await writeFile(statePath, JSON.stringify(defaultState, null, 2) + '\n', 'utf-8');

  return { initialized: true, statePath };
}

// ---------------------------------------------------------------------------
// Part C: Validate AI Loop installation and state
// ---------------------------------------------------------------------------
// Checks:
//   - Presence of scripts/ai-loop/ and required files (orchestrator.js, git-state.js, and schemas)
//   - No drift in the installed code (identical to source)
//   - Presence of .ai-loop/state.json
//   - Valid JSON and minimal structure (status, iteration, maxIterations present and correct type)
// Does not modify any files.
// ---------------------------------------------------------------------------

/**
 * Validate the AI Loop installation and runtime state in the client project.
 *
 * @param {object} args
 * @param {string} args.targetDir   Client project root.
 * @returns {Promise<{ ok: boolean, issue?: string }>}
 */
export async function validateAiLoop({ targetDir } = {}) {
  if (!targetDir || typeof targetDir !== 'string') {
    return { ok: false, issue: 'validateAiLoop: targetDir is required' };
  }

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  const installerRoot = join(__dirname, '..', '..');
  const sourceAiLoopDir = join(installerRoot, AI_LOOP_SCRIPTS_DIR_NAME, 'ai-loop');
  const targetAiLoopDir = join(targetDir, AI_LOOP_SCRIPTS_DIR_NAME, 'ai-loop');
  const statePath = join(targetDir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME);

  // 1. Check that the AI Loop code directory exists in the target.
  let targetAiLoopDirExists = false;
  try {
    await stat(targetAiLoopDir);
    targetAiLoopDirExists = true;
  } catch (err) {
    if (err.code !== 'ENOENT') {
      return { ok: false, issue: `Failed to check AI Loop code directory: ${err.message}` };
    }
    // ENOENT means it does not exist.
  }

  if (!targetAiLoopDirExists) {
    return { ok: false, issue: 'AI Loop code directory missing' };
  }

  // 2. Check that the source directory exists.
  let sourceAiLoopDirExists = false;
  try {
    await stat(sourceAiLoopDir);
    sourceAiLoopDirExists = true;
  } catch (err) {
    if (err.code !== 'ENOENT') {
      return { ok: false, issue: `Failed to check AI Loop source directory: ${err.message}` };
    }
  }

  if (!sourceAiLoopDirExists) {
    return { ok: false, issue: 'AI Loop source directory not found in installer' };
  }

  // 3. Check for drift: if target exists and differs from source.
  const identical = await dirsAreEqual(sourceAiLoopDir, targetAiLoopDir);
  if (!identical) {
    return { ok: false, issue: 'AI Loop code drift detected' };
  }

  // 4. Check that the state file exists.
  let stateFileExists = false;
  try {
    await stat(statePath);
    stateFileExists = true;
  } catch (err) {
    if (err.code !== 'ENOENT') {
      return { ok: false, issue: `Failed to check AI Loop state file: ${err.message}` };
    }
  }

  if (!stateFileExists) {
    return { ok: false, issue: 'AI Loop state file missing' };
  }

  // 5. Read and parse the state file.
  let raw;
  try {
    raw = await readFile(statePath, 'utf-8');
  } catch (err) {
    return { ok: false, issue: `Failed to read AI Loop state file: ${err.message}` };
  }

  let state;
  try {
    state = JSON.parse(raw);
  } catch (err) {
    return { ok: false, issue: 'AI Loop state file contains invalid JSON' };
  }

  // 6. Validate the state structure.
  if (
    typeof state.status !== 'string' ||
    typeof state.iteration !== 'number' ||
    typeof state.maxIterations !== 'number'
  ) {
    return { ok: false, issue: 'AI Loop state file is missing required fields or has invalid types' };
  }

  // All checks passed.
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Part D: Full install (code + state)
// ---------------------------------------------------------------------------
// Convenience function that installs both permanent code and runtime state.
// Called from runInit().
// ---------------------------------------------------------------------------

/**
 * Install the AI Loop into the client project: permanent code + initial state.
 *
 * @param {object} args
 * @param {string} args.targetDir   Client project root.
 * @param {string} args.sourceDir   Installer source root.
 * @returns {Promise<{ codeInstalled: boolean, fileCount: number, stateInitialized: boolean }>}
 */
export async function installAiLoop({ targetDir, sourceDir } = {}) {
  if (!targetDir || typeof targetDir !== 'string') {
    throw aiLoopError(AI_LOOP_INSTALL_ERROR_CODES.NULL_INPUT, 'installAiLoop: targetDir is required');
  }
  if (!sourceDir || typeof sourceDir !== 'string') {
    throw aiLoopError(AI_LOOP_INSTALL_ERROR_CODES.NULL_INPUT, 'installAiLoop: sourceDir is required');
  }

  const code = await installAiLoopCode({ targetDir, sourceDir });
  const state = await initializeAiLoopState({ targetDir });

  return {
    codeInstalled: code.installed,
    fileCount: code.fileCount,
    stateInitialized: state.initialized,
    statePath: state.statePath,
  };
}

