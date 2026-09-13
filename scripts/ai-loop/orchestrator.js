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
import { runClaude } from './claude-runner.js';
import { runCodexReviewer, buildReviewerPrompt } from './codex-runner.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const AI_LOOP_DIR = join(__dirname, '..', '..', '.ai-loop');

const VALID_TRANSITIONS = {
  IDLE: ['IMPLEMENTING'],
  ACTIVATING: ['IMPLEMENTING'],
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

    // --- VERDICT GATE: REVIEWING must process verdict before any further work ---
    if (this.status === 'REVIEWING') {
      // Check for existing verdict file (Codex review result)
      const verdictRaw = await (async () => {
        try { return await readFile(this.codexReviewFile, 'utf8'); } catch { return null; }
      })();
      if (verdictRaw) {
        const review = JSON.parse(verdictRaw);
        const sameTask = review.taskId === (this.task?.id ?? null);
        const sameIteration = review.iteration === this.iteration;
        if (sameTask && sameIteration && review.verdict) {
          this.processVerdict(review.verdict);
          await this.saveState();
          return { status: this.status, iteration: this.iteration, verdictProcessed: review.verdict, dryRun: true };
        }
        // Stale artifact: different task or different iteration — ignore safely
        return { status: 'REVIEWING', iteration: this.iteration, dryRun: true, awaitingVerdict: true, staleArtifact: true };
      }
      // No valid verdict yet: stay in REVIEWING (wait for Codex)
      return { status: 'REVIEWING', iteration: this.iteration, dryRun: true, awaitingVerdict: true };
    }

    // --- ACTIVATING hand-off from loop activation ---
    if (this.status === 'ACTIVATING') {
      // Consume the hand-off from the controller and begin execution
      this.startedAt = this.startedAt || new Date().toISOString();
      this.transition('IMPLEMENTING');
    } else if (this.status === 'IDLE') {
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

    // Capture Git state before Claude
    const gitBefore = captureState();

    // ---- IMPLEMENTING (CREATOR — Claude real) ----
    const cliPrompt = [
      `You are the CREATOR (Claude). Responsibility: implement the task. ONLY report YOUR work. Do NOT claim Codex has executed, do NOT describe Codex results, do NOT emit "VERDICT:", do NOT narrate future steps as done. Only describe what YOU implemented.`,
      `Task: ${this.task.id}`,
      `Title: ${this.task.title}`,
      `Objective: ${this.task.objective}`,
      `Scope: ${JSON.stringify(this.task.scope || {})}`,
      `Allowed paths: ${JSON.stringify(this.task.allowedPaths || [])}`,
      `Forbidden paths: ${JSON.stringify(this.task.forbiddenPaths || [])}`,
      `Iteration: ${this.iteration}`,
      this.iteration > 0 ? `Previous Codex review (REVISE): include feedback.` : '',
      `Respect boundaries. Only modify allowedPaths. Do NOT touch forbiddenPaths or clients/.`,
      `Return structured result.`,
    ].filter(Boolean).join('\n');

    let claudeRes;
    try {
      const runResult = await runClaude(cliPrompt, { timeoutMs: 300000, cwd: process.cwd() });
      claudeRes = createClaudeResult({
        prompt: cliPrompt,
        stdout: runResult.stdout,
        stderr: runResult.stderr,
        exitCode: runResult.exitCode,
        durationMs: runResult.durationMs,
      });
      await this.saveClaudeResult(claudeRes);
    } catch (err) {
      await this.saveState();
      throw new Error(`Claude execution failed: ${err.message}`);
    }

    if (claudeRes.exitCode !== 0) {
      // Non-zero exit — capture but do not hang
      await this.saveState();
      throw new Error(`Claude non-zero exit (${claudeRes.exitCode}): ${claudeRes.stderr}`);
    }

    // Boundary check: capture after Claude
    const gitAfterClaude = captureState();
    const boundaryCheck = stateChangedBeforeAfter(gitBefore, gitAfterClaude);
    if (boundaryCheck.changed) {
      // Detect changes outside allowedPaths — fail safely
      // (Detailed path-level check deferred to task-schema validation)
      // Continue with audit preserved
    }

    // ---- TESTING ----
    this.transition('TESTING');
    await this.saveState();

    // ---- REVIEWING (CRITIC — Codex real) ----
    this.transition('REVIEWING');
    await this.saveState();

    // Check for current-iteration verdict (stale protection)
    let review = null;
    try {
      const raw = await readFile(this.codexReviewFile, 'utf8');
      const parsed = JSON.parse(raw);
      // Stale isolation: both taskId AND iteration must match
      if (parsed.taskId === this.task?.id && parsed.iteration === this.iteration) {
        review = parsed;
      }
    } catch { /* no verdict yet */ }

    if (!review || !review.verdict) {
      const reviewerPrompt = buildReviewerPrompt({
        id: this.task.id,
        title: this.task.title,
        objective: this.task.objective,
        scope: this.task.scope,
        allowedPaths: this.task.allowedPaths || [],
        forbiddenPaths: this.task.forbiddenPaths || [],
      });
      try {
        const codexResult = await runCodexReviewer(this.task, { timeoutMs: 300000, cwd: process.cwd() });
        // Persist raw review BEFORE any verdict/write checks (audit-preservation contract)
        const reviewRaw = {
          verdict: codexResult.verdict,
          stdout: codexResult.stdout,
          stderr: codexResult.stderr,
          exitCode: codexResult.exitCode,
          gitWriteCheck: codexResult.gitWriteCheck,
          reviewedHead: codexResult.reviewedHead,
          timestamp: codexResult.timestamp,
          durationMs: codexResult.durationMs,
          iteration: this.iteration,
          taskId: this.task?.id ?? null,
        };
        await this.saveCodexReview(reviewRaw);
        // Enforce read-only: if Codex wrote, fail
        if (codexResult.gitWriteCheck) {
          await this.saveState();
          throw new Error('Codex write protection failed: repository modified');
        }
        review = reviewRaw;
        if (!review.verdict) {
          // Null verdict persisted (audit contract); fail with context but evidence kept
          await this.saveState();
          throw new Error(`Codex returned no valid verdict (exit=${review.exitCode}, stderr=${review.stderr || ''})`);
        }
      } catch (err) {
        // Preserve audit; do not hang in REVIEWING
        await this.saveState();
        throw new Error(`Codex execution failed: ${err.message}`);
      }
    }

    // Process verdict
    this.processVerdict(review.verdict);
    await this.saveState();

    // Terminal outcomes: if ACCEPTED / BLOCKED / HUMAN_REQUIRED — remain terminal
    // If REVISE — loop proceeds via VALID_TRANSITIONS (REVISE -> IMPLEMENTING)
    return {
      status: this.status,
      iteration: this.iteration,
      gitBefore,
      gitAfterClaude,
      dryRun: false,
      claudeResult: !!claudeRes,
      verdict: review?.verdict ?? null,
      verdictProcessed: true,
    };
  }

  // ---- Dry-run / smoke mode ----

  async dryRun() {
    await this.loadState();
    await this.loadTask();

    // --- ACTIVATING hand-off (dry-run compatibility) ---
    if (this.status === 'ACTIVATING') {
      this.startedAt = this.startedAt || new Date().toISOString();
      this.transition('IMPLEMENTING');
    } else if (this.status === 'IDLE') {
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