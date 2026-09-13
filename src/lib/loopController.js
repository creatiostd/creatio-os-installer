// AI-LOOP-0R — src/lib/loopController.js
// ============================================================================
// Loop Controller — Task-scoped AI Loop lifecycle management
//
// Purpose:
//   Provide explicit control interface for the AI Loop (task start/status/stop)
//   without global activation or inheritance across tasks.
//
// Architectural role:
//   - Activates only when explicitly requested via `creatio-os loop start`
//   - Preserves audit trail on stop (task, results, history)
//   - Auto-deactivates on ACCEPT, BLOCK, MAX_ITERATIONS, HUMAN_REQUIRED, MANUAL_STOP
//   - Enforces Creator=Claude / Critic=Codex cognitive model
//
// ============================================================================

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateTask, isPathForbidden } from '../../scripts/ai-loop/schemas/task-schema.js';
import { DEFAULT_LOOP_STATE } from './aiLoopInstaller.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const AI_LOOP_DIR = join(__dirname, '..', '..', '.ai-loop');

// Error codes for loop controller
export const LOOP_CONTROLLER_ERROR_CODES = Object.freeze({
  DOUBLE_ACTIVE: 'CREATIO_AI_LOOP_DOUBLE_ACTIVE',
  INVALID_TASK: 'CREATIO_AI_LOOP_INVALID_TASK',
  NOT_ACTIVE: 'CREATIO_AI_LOOP_NOT_ACTIVE',
  WRITE_FAILED: 'CREATIO_AI_LOOP_INSTALL_WRITE_FAILED',
  INVALID_STATE: 'CREATIO_AI_LOOP_INVALID_STATE',
});

/**
 * Create an error with code
 */
function loopControllerError(code, message, extra) {
  const err = new Error(message);
  err.code = code;
  for (const k in extra) err[k] = extra[k];
  return err;
}

/**
 * Check if a status is considered "active" (loop is running)
 */
function isActiveStatus(status) {
  const activeStatuses = ['ACTIVATING', 'IMPLEMENTING', 'TESTING', 'REVIEWING', 'REVISE'];
  return activeStatuses.includes(status);
}

/**
 * Check if a status is a terminal state that auto-deactivates
 */
function isTerminalStatus(status) {
  const terminalStatuses = ['ACCEPTED', 'BLOCKED', 'HUMAN_REQUIRED', 'MAX_ITERATIONS', 'MANUAL_STOP', 'STOPPED'];
  return terminalStatuses.includes(status);
}

/**
 * Load state from state.json
 */
async function loadState(aiLoopDir) {
  const statePath = join(aiLoopDir, 'state.json');
  try {
    const raw = await readFile(statePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') {
      // Create fresh state
      await mkdir(aiLoopDir, { recursive: true });
      const now = new Date().toISOString();
      const state = Object.assign({}, DEFAULT_LOOP_STATE, { updatedAt: now });
      await writeFile(statePath, JSON.stringify(state, null, 2) + '\n', 'utf-8');
      return state;
    }
    throw err;
  }
}

/**
 * Save state to state.json
 */
async function saveState(aiLoopDir, state) {
  const statePath = join(aiLoopDir, 'state.json');
  await writeFile(statePath, JSON.stringify(state, null, 2) + '\n', 'utf-8');
}

/**
 * Start the loop for a specific task
 * @param {string} aiLoopDir - Path to .ai-loop directory
 * @param {object} task - Task definition with id, objective, scope, allowedPaths, forbiddenPaths
 * @returns {Promise<void>}
 */
export async function startLoop(aiLoopDir, task) {
  // Normalize task: CLI passes objective, schema expects title/status
  const normalized = {
    id: task.id,
    title: task.title || task.objective || '',
    objective: task.objective || '',
    scope: task.scope || {},
    allowedPaths: Array.isArray(task.allowedPaths) ? task.allowedPaths : (task.allowedPaths ? JSON.parse(String(task.allowedPaths)) : []),
    forbiddenPaths: Array.isArray(task.forbiddenPaths) ? task.forbiddenPaths : (task.forbiddenPaths ? JSON.parse(String(task.forbiddenPaths)) : []),
    status: 'active',
  };

  // Path safety: required by schema, must not be empty
  if (!normalized.allowedPaths || normalized.allowedPaths.length === 0) {
    throw loopControllerError(LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK, 'allowedPaths cannot be empty');
  }
  if (!normalized.forbiddenPaths || normalized.forbiddenPaths.length === 0) {
    throw loopControllerError(LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK, 'forbiddenPaths cannot be empty');
  }

  // Validate normalized task
  const validation = validateTask(normalized);
  if (!validation.valid) {
    throw loopControllerError(LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK, 'Task validation failed: ' + validation.errors.join('; '));
  }

  // Load current state
  let state = await loadState(aiLoopDir);

  // Check for conflicting/incompatible loop
  if (isActiveStatus(state.status)) {
    throw loopControllerError(
      LOOP_CONTROLLER_ERROR_CODES.DOUBLE_ACTIVE,
      'Incompatible loop already active with status: ' + state.status
    );
  }

  // Validate allowed/forbidden paths if provided
  if (task.allowedPaths && Array.isArray(task.allowedPaths)) {
    for (let i = 0; i < task.allowedPaths.length; i++) {
      const path = task.allowedPaths[i];
      if (task.forbiddenPaths && Array.isArray(task.forbiddenPaths)) {
        if (isPathForbidden({ forbiddenPaths: task.forbiddenPaths }, path)) {
          throw loopControllerError(LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK, 'Path ' + path + ' is both allowed and forbidden');
        }
      }
    }
  }

  // Activate loop
  const now = new Date().toISOString();
  state.status = 'ACTIVATING';
  state.taskId = task.id;
  state.taskDefinition = {
    id: normalized.id,
    title: normalized.title,
    objective: normalized.objective,
    scope: normalized.scope,
    allowedPaths: normalized.allowedPaths,
    forbiddenPaths: normalized.forbiddenPaths,
  };
  state.startedAt = now;
  state.iteration = 0;
  state.currentObjective = normalized.objective;
  state.maxIterations = (typeof task.maxIterations === 'number') ? task.maxIterations : (state.maxIterations ?? 3);

  // Materializa current-task.json exatamente com o objeto normalizado que passou no schema
  const currentTask = {
    id: normalized.id,
    title: normalized.title,
    objective: normalized.objective,
    scope: normalized.scope,
    allowedPaths: normalized.allowedPaths,
    forbiddenPaths: normalized.forbiddenPaths,
    status: normalized.status,
  };
  await writeFile(join(aiLoopDir, 'current-task.json'), JSON.stringify(currentTask, null, 2) + '\n', 'utf-8');

  await saveState(aiLoopDir, state);
}

/**
 * Get current loop status (read-only)
 * @param {string} aiLoopDir - Path to .ai-loop directory
 * @returns {Promise<object>}
 */
export async function getLoopStatus(aiLoopDir) {
  const state = await loadState(aiLoopDir);
  const statePath = join(aiLoopDir, 'state.json');
  const currentTaskPath = join(aiLoopDir, 'current-task.json');

  let currentTask = null;
  try {
    const raw = await readFile(currentTaskPath, 'utf-8');
    currentTask = JSON.parse(raw);
  } catch (err) {
    // current-task.json doesn't exist yet or is invalid
  }

  const status = {
    active: isActiveStatus(state.status),
    status: state.status,
    taskId: state.taskId,
    currentTask: currentTask,
    objective: state.currentObjective,
    iteration: state.iteration,
    maxIterations: state.maxIterations,
    lastVerdict: state.lastVerdict || null,
    stoppedAt: state.stoppedAt || null,
    stopReason: state.stopReason || null,
    terminalReason: state.stopReason || null,
  };

  return status;
}

/**
 * Stop the loop, preserving audit trail
 * @param {string} aiLoopDir - Path to .ai-loop directory
 * @returns {Promise<void>}
 */
export async function stopLoop(aiLoopDir) {
  const statePath = join(aiLoopDir, 'state.json');
  let state = await loadState(aiLoopDir);

  if (state.status === 'IDLE') {
    return; // Already stopped
  }

  // Preserve audit trail - mark as STOPPED
  const now = new Date().toISOString();
  state.stoppedAt = now;
  state.status = 'STOPPED';
  state.updatedAt = now;

  await saveState(aiLoopDir, state);

  // Preserve audit for MANUAL STOP / terminal outcomes
  // Terminal audit (STOPPED/HUMAN_REQUIRED with reason) preserved in state history
  // Operational state volta a IDLE after audit saved
  // current-task.json preserved (not removed) for audit trail

  // Reset to IDLE for next task (audit preserved: lastVerdict / stoppedAt / stopReason NOT cleared)
  state.status = 'IDLE';
  state.taskId = null;
  state.taskDefinition = null;
  state.currentObjective = null;
  state.startedAt = null;
  state.iteration = 0;

  await saveState(aiLoopDir, state);
}

/**
 * Handle auto-deactivation based on verdict
 * @param {string} aiLoopDir - Path to .ai-loop directory
 * @param {string} verdict - One of 'ACCEPT', 'REVISE', 'BLOCK'
 * @param {number} iteration - Current iteration number
 * @returns {Promise<void>}
 */
export async function handleVerdict(aiLoopDir, verdict, iteration) {
  let state = await loadState(aiLoopDir);

  if (verdict === 'ACCEPT') {
    state.status = 'ACCEPTED';
    state.lastVerdict = 'ACCEPT';
    state.updatedAt = new Date().toISOString();
    await saveState(aiLoopDir, state);
    // Auto-deactivate
    await stopLoop(aiLoopDir);
    return;
  }

  if (verdict === 'BLOCK') {
    state.status = 'BLOCKED';
    state.lastVerdict = 'BLOCK';
    state.updatedAt = new Date().toISOString();
    await saveState(aiLoopDir, state);
    // Auto-deactivate
    await stopLoop(aiLoopDir);
    return;
  }

  if (verdict === 'REVISE') {
    state.iteration = iteration + 1;
    state.lastVerdict = 'REVISE';
    state.updatedAt = new Date().toISOString();
    if (state.iteration >= state.maxIterations) {
      // Terminal outcome: HUMAN_REQUIRED (operational); motivo = MAX_ITERATIONS
      state.status = 'HUMAN_REQUIRED';
      state.stopReason = 'MAX_ITERATIONS';
      await saveState(aiLoopDir, state);
      await stopLoop(aiLoopDir);
    } else {
      state.status = 'IMPLEMENTING';
      await saveState(aiLoopDir, state);
    }
    return;
  }

  // Unknown verdict
  throw new Error('Unknown verdict: ' + verdict);
}

/**
 * Check max iterations and auto-deactivate if needed
 * @param {string} aiLoopDir - Path to .ai-loop directory
 * @returns {Promise<boolean>} - true if deactivation happened
 */
export async function checkMaxIterations(aiLoopDir) {
  const state = await loadState(aiLoopDir);

  if (state.iteration >= state.maxIterations && isActiveStatus(state.status)) {
    state.status = 'HUMAN_REQUIRED';
    state.lastVerdict = 'MAX_ITERATIONS';
    state.stoppedAt = new Date().toISOString();
    await saveState(aiLoopDir, state);
    // Auto-deactivate
    await stopLoop(aiLoopDir);
    return true;
  }
  return false;
}