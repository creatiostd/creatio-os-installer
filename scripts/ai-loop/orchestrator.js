/**
 * Orchestrator.js — minimal state machine for AI-LOOP-0.
 * No workflow engine, no generic abstractions.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureState, stateChangedBeforeAfter } from './git-state.js';
import { validateTask, isPathForbidden } from './schemas/task-schema.js';
import { parseVerdict } from './schemas/codex-review-schema.js';
import { createClaudeResult } from './schemas/claude-result-schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const AI_LOOP_DIR = join(__dirname, '..', '..', '.ai-loop');

const VALID_TRANSITIONS = {
  IDLE: ['IMPLEMENTING'],
  IMPLEMENTING: ['TESTING'],
  TESTING: ['REVIEWING'],
  REVIEWING: ['ACCEPTED', 'REVISE', 'BLOCKED'],
  REVISE: ['IMPLEMENTING'],
  ACCEPTED: [],
  BLOCKED: [],
  HUMAN_REQUIRED: [],
  FAILED: [],
};

export class Orchestrator {
  constructor(opts = {}) {
    this.maxIterations = opts.maxIterations ?? 3;
    this.iteration = 0;
    this.status = 'IDLE';
    this.task = null;
    this.claudeResult = null;
    this.codexReview = null;
    this.stateFile = join(AI_LOOP_DIR, 'state.json');
    this.taskFile = join(AI_LOOP_DIR, 'current-task.json');
    this.claudeResultFile = join(AI_LOOP_DIR, 'claude-result.json');
    this.codexReviewFile = join(AI_LOOP_DIR, 'codex-review.json');
    this.progressFile = join(AI_LOOP_DIR, 'progress.md');
  }

  // ---- State persistence ----

  async loadState() {
    try {
      const raw = await readFile(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw);
      this.status = parsed.status ?? 'IDLE';
      this.iteration = parsed.iteration ?? 0;
      this.maxIterations = parsed.maxIterations ?? 3;
    } catch {
      // No state file yet — start fresh
    }
  }

  async saveState() {
    const state = {
      status: this.status,
      iteration: this.iteration,
      maxIterations: this.maxIterations,
      taskId: this.task?.id ?? null,
      startedAt: this.startedAt ?? null,
      updatedAt: new Date().toISOString(),
    };
    await writeFile(this.stateFile, JSON.stringify(state, null, 2), 'utf8');
  }

  async loadTask() {
    try {
      const raw = await readFile(this.taskFile, 'utf8');
      this.task = JSON.parse(raw);
    } catch {
      this.task = null;
    }
  }

  async saveClaudeResult(result) {
    this.claudeResult = result;
    await writeFile(this.claudeResultFile, JSON.stringify(result, null, 2), 'utf8');
  }

  async saveCodexReview(review) {
    this.codexReview = review;
    await writeFile(this.codexReviewFile, JSON.stringify(review, null, 2), 'utf8');
  }

  // ---- State machine ----

  transition(to) {
    const allowed = VALID_TRANSITIONS[this.status] || [];
    if (!allowed.includes(to)) {
      throw new Error(
        `Invalid state transition: ${this.status} → ${to}. Allowed: ${allowed.join(', ')}`
      );
    }
    this.status = to;
  }

  // ---- Validation ----

  validateTaskPaths() {
    if (!this.task) {
      throw new Error('No task loaded');
    }
    const validation = validateTask(this.task);
    if (!validation.valid) {
      throw new Error(`Task validation failed: ${validation.errors.join('; ')}`);
    }
  }

  // ---- Main loop ----

  async run() {
    await this.loadState();
    await this.loadTask();

    if (this.status === 'IDLE') {
      this.startedAt = new Date().toISOString();
      this.transition('IMPLEMENTING');
    }

    await this.saveState();

    // Check iteration limit
    if (this.iteration >= this.maxIterations) {
      this.transition('HUMAN_REQUIRED');
      await this.saveState();
      return { status: 'HUMAN_REQUIRED', iteration: this.iteration };
    }

    // Check task paths
    this.validateTaskPaths();

    // Capture Git state before implementation
    const gitBefore = captureState();

    // ---- IMPLEMENTING ----
    this.transition('TESTING');
    await this.saveState();

    // ---- TESTING ----
    this.transition('REVIEWING');
    await this.saveState();

    // ---- REVIEWING ----
    // In this wave, we do NOT actually run Claude/Codex.
    // The orchestrator supports a safe dry-run mode.
    return {
      status: this.status,
      iteration: this.iteration,
      gitBefore,
      dryRun: true,
    };
  }

  // ---- Dry-run / smoke mode ----

  async dryRun() {
    await this.loadState();
    await this.loadTask();

    if (this.status === 'IDLE') {
      this.startedAt = new Date().toISOString();
      this.transition('IMPLEMENTING');
    }

    await this.saveState();

    if (this.iteration >= this.maxIterations) {
      this.transition('HUMAN_REQUIRED');
      await this.saveState();
      return { status: 'HUMAN_REQUIRED', iteration: this.iteration };
    }

    this.validateTaskPaths();

    this.transition('TESTING');
    await this.saveState();

    this.transition('REVIEWING');
    await this.saveState();

    return {
      status: this.status,
      iteration: this.iteration,
      dryRun: true,
    };
  }

  // ---- Process a verdict ----

  processVerdict(verdict) {
    switch (verdict) {
      case 'ACCEPT':
        this.transition('ACCEPTED');
        break;
      case 'REVISE':
        this.iteration++;
        if (this.iteration >= this.maxIterations) {
          this.transition('HUMAN_REQUIRED');
        } else {
          this.transition('REVISE');
        }
        break;
      case 'BLOCK':
        this.transition('BLOCKED');
        break;
      default:
        this.transition('FAILED');
    }
  }

  // ---- Check Codex write protection ----

  checkCodexWriteProtection(review) {
    if (review.gitWriteCheck) {
      throw new Error('Codex modified the repository — write protection failed');
    }
  }
}

export default Orchestrator;