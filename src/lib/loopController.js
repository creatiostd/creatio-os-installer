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
import { isAcceptanceEligible, summarizeAcceptanceState } from '../../scripts/ai-loop/schemas/acceptance-gate.js';
import { DEFAULT_LOOP_STATE } from './aiLoopInstaller.js';
import { randomUUID } from 'node:crypto';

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
  const terminalStatuses = ['ACCEPTED', 'BLOCKED', 'HUMAN_REQUIRED', 'MAX_ITERATIONS', 'MANUAL_STOP', 'STOPPED', 'FAILED'];
  return terminalStatuses.includes(status);
}

async function syncTerminalTask(aiLoopDir, status) {
  const path = join(aiLoopDir, 'current-task.json');
  try {
    const raw = await readFile(path, 'utf-8');
    const task = JSON.parse(raw);
    if (task && typeof task === 'object') {
      task.status = status;
      await writeFile(path, JSON.stringify(task, null, 2) + '\n', 'utf-8');
    }
  } catch {
    // ignore
  }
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
 * Read a JSON artifact, returning null if missing/invalid instead of throwing.
 * Used to load untrusted-but-persisted test/critic evidence for the
 * acceptance gate — a missing or corrupt artifact must never crash the
 * controller, it must simply fail the gate.
 */
async function readJsonSafe(path) {
  try {
    const raw = await readFile(path, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Assemble the acceptance-gate inputs from persisted, identity-scoped
 * artifacts (never from Creator prose). `iteration` is the iteration the
 * verdict under consideration applies to.
 */
async function buildAcceptanceInputs(aiLoopDir, state, iteration) {
  const testGate = (state.taskDefinition && state.taskDefinition.scope && state.taskDefinition.scope.testGate) || null;
  const identity = {
    runId: state.runId ?? null,
    taskId: state.taskId ?? null,
    iteration: typeof iteration === 'number' ? iteration : null,
  };
  const testEvidence = await readJsonSafe(join(aiLoopDir, 'test-result.json'));
  const criticRaw = await readJsonSafe(join(aiLoopDir, 'codex-review.json'));
  const critic = criticRaw
    ? {
        verdict: criticRaw.verdict ?? null,
        runId: criticRaw.runId ?? null,
        taskId: criticRaw.taskId ?? null,
        iteration: typeof criticRaw.iteration === 'number' ? criticRaw.iteration : null,
        readOnlyValid: criticRaw.gitWriteCheck !== true,
      }
    : null;
  return { testGate, testEvidence, critic, identity };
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
  state.runId = randomUUID();
  state.iteration = 0;
  state.lastVerdict = null;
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
    runId: state.runId,
    iteration: state.iteration,
    startedAt: state.startedAt,
    lastVerdict: null,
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

  const acceptanceInputs = await buildAcceptanceInputs(aiLoopDir, state, state.iteration);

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
    testGate: summarizeAcceptanceState(acceptanceInputs),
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

  const now = new Date().toISOString();
  // Only mark STOPPED for active loops; terminal states (ACCEPTED, BLOCKED, HUMAN_REQUIRED, FAILED) keep audit
  if (!isActiveStatus(state.status)) {
    // Terminal state (ACCEPTED, BLOCKED, HUMAN_REQUIRED, FAILED): preserve audit, do not reset
    state.stoppedAt = now;
    state.updatedAt = now;
    await saveState(aiLoopDir, state);
    return;
  }
  state.status = 'STOPPED';
  state.stoppedAt = now;
  state.updatedAt = now;
  await saveState(aiLoopDir, state);

  // Preserve the terminal task audit state before clearing the operational
  // loop state back to IDLE. Without this synchronization, state.json can
  // become IDLE while current-task.json incorrectly remains active.
  await syncTerminalTask(aiLoopDir, 'STOPPED');

  // Only reset operational fields for active loops that completed
  state.status = 'IDLE';
  state.taskId = null;
  state.taskDefinition = null;
  state.currentObjective = null;
  state.startedAt = null;
  state.runId = null;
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
    // REQUIRED-GATE INVARIANT: when the task's trusted testGate.required is
    // true, ACCEPTED is reachable ONLY through isAcceptanceEligible(). When
    // testGate is absent/optional, this is a no-op pass-through (backward
    // compatible with the pre-existing Codex-ACCEPT-only behavior).
    const acceptanceInputs = await buildAcceptanceInputs(aiLoopDir, state, iteration);
    const gate = isAcceptanceEligible(acceptanceInputs);
    if (!gate.eligible) {
      throw loopControllerError(
        LOOP_CONTROLLER_ERROR_CODES.INVALID_STATE,
        `ACCEPT rejected by acceptance gate: ${gate.reason}`,
        { reason: gate.reason }
      );
    }

    state.status = 'ACCEPTED';
    state.lastVerdict = 'ACCEPT';
    await syncTerminalTask(aiLoopDir, 'ACCEPTED');
    state.updatedAt = new Date().toISOString();
    await saveState(aiLoopDir, state);
    // Auto-deactivate
    await stopLoop(aiLoopDir);
    return;
  }

  if (verdict === 'BLOCK') {
    state.status = 'BLOCKED';
    state.lastVerdict = 'BLOCK';
    await syncTerminalTask(aiLoopDir, 'BLOCKED');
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
      await syncTerminalTask(aiLoopDir, 'HUMAN_REQUIRED');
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
    await syncTerminalTask(aiLoopDir, 'HUMAN_REQUIRED');
    state.stoppedAt = new Date().toISOString();
    await saveState(aiLoopDir, state);
    // Auto-deactivate
    await stopLoop(aiLoopDir);
    return true;
  }
  return false;
}