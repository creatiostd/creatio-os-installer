/**
 * Orchestrator.js — minimal state machine for AI-LOOP-0.
 * No workflow engine, no generic abstractions.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureState, stateChangedBeforeAfter, getChangedPathsRelative } from './git-state.js';
import { validateTask, isPathForbidden, isWithinAllowedPaths, validateRequiredArtifacts } from './schemas/task-schema.js';
import { parseVerdict } from './schemas/codex-review-schema.js';
import { createClaudeResult } from './schemas/claude-result-schema.js';
import { createTestResult } from './schemas/test-result-schema.js';
import { isAcceptanceEligible } from './schemas/acceptance-gate.js';
import { runClaude } from './claude-runner.js';
import { runCodexReviewer, buildReviewerPrompt } from './codex-runner.js';
import { runTests } from './test-runner.js';
import { emitEvent } from './stream-observability.js';

// Trusted-config command parsing for the required test gate. `entry` comes
// exclusively from task.scope.testGate.commands (operator/task config),
// never from Creator stdout/prose.
function normalizeTestGateCommand(entry) {
  if (typeof entry === 'string') {
    const parts = entry.trim().split(/\s+/).filter(Boolean);
    return { command: parts[0], args: parts.slice(1) };
  }
  if (entry && typeof entry === 'object' && typeof entry.command === 'string') {
    return { command: entry.command, args: Array.isArray(entry.args) ? entry.args : [] };
  }
  throw new Error(`Invalid testGate command entry: ${JSON.stringify(entry)}`);
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const AI_LOOP_DIR = join(__dirname, '..', '..', '.ai-loop');

const VALID_TRANSITIONS = {
  IDLE: ['IMPLEMENTING'],
  ACTIVATING: ['IMPLEMENTING'],
  IMPLEMENTING: ['TESTING'],
  TESTING: ['REVIEWING'],
  REVIEWING: ['ACCEPTED', 'REVISE', 'BLOCKED', 'HUMAN_REQUIRED'],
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
    const aiLoopDir = opts.aiLoopDir || join(__dirname, '..', '..', '.ai-loop');
    this.aiLoopDir = aiLoopDir;
    this.stateFile = join(aiLoopDir, 'state.json');
    this.taskFile = join(aiLoopDir, 'current-task.json');
    this.claudeResultFile = join(aiLoopDir, 'claude-result.json');
    this.codexReviewFile = join(aiLoopDir, 'codex-review.json');
    this.testResultFile = join(aiLoopDir, 'test-result.json');
    this.progressFile = join(aiLoopDir, 'progress.md');
    this.runClaude = opts.runClaude || runClaude;
    this.runCodexReviewer = opts.runCodexReviewer || runCodexReviewer;
    this.runTests = opts.runTests || runTests;
  }

  // ---- State persistence ----

  async loadState() {
    try {
      const raw = await readFile(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw);
      this.status = parsed.status ?? 'IDLE';
      this.iteration = parsed.iteration ?? 0;
      this.maxIterations = parsed.maxIterations ?? 3;
      this.runId = parsed.runId ?? null;
      this.startedAt = parsed.startedAt ?? null;
      this.lastVerdict = parsed.lastVerdict ?? null;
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
      runId: this.runId ?? null,
      lastVerdict: this.lastVerdict ?? null,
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

  async saveTestResult(result) {
    this.testResult = result;
    await writeFile(this.testResultFile, JSON.stringify(result, null, 2), 'utf8');
  }

  // ---- TESTING phase: run the real test suite and persist evidence ----
  // Evidence is persisted before the pass/fail gate is enforced, so a
  // failing run still leaves an audit trail (same contract as Claude/Codex).
  async runTestPhase() {
    const runResult = await this.runTests({
      cwd: process.cwd(),
      timeoutMs: Number(process.env.AI_LOOP_TEST_TIMEOUT_MS || 300000),
      iteration: this.iteration,
      taskId: this.task?.id ?? null,
      runId: this.runId ?? null,
    });
    const testResult = createTestResult({
      command: runResult.command,
      stdout: runResult.stdout,
      stderr: runResult.stderr,
      exitCode: runResult.exitCode,
      durationMs: runResult.durationMs,
      taskId: this.task?.id ?? null,
      iteration: this.iteration,
      runId: this.runId ?? null,
    });
    await this.saveTestResult(testResult);
    if (!testResult.passed) {
      throw new Error(
        `Test evidence gate failed (exit=${testResult.exitCode}): ${testResult.stderr || testResult.stdout || 'no output'}`
      );
    }
    return testResult;
  }

  async loadTestResult() {
    try {
      const raw = await readFile(this.testResultFile, 'utf8');
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  // ---- TESTING phase (REQUIRED GATE): trusted task.scope.testGate.commands ----
  // commands are never derived from opts.command / AI_LOOP_TEST_CMD / Creator
  // stdout — only from the trusted task config passed in as `testGateConfig`.
  // Evidence is persisted before the pass/fail gate is enforced (same
  // audit-preservation contract as the legacy runTestPhase()).
  async runRequiredTestGate(testGateConfig) {
    const commands = Array.isArray(testGateConfig.commands) ? testGateConfig.commands : [];
    const identity = {
      runId: this.runId ?? null,
      taskId: this.task?.id ?? null,
      iteration: this.iteration,
    };

    if (commands.length === 0) {
      const evidence = {
        required: true,
        executed: false,
        passed: false,
        commands: [],
        runId: identity.runId,
        taskId: identity.taskId,
        iteration: identity.iteration,
        timestamp: new Date().toISOString(),
      };
      await this.saveTestResult(evidence);
      throw new Error('Required test gate has no configured commands (scope.testGate.commands is empty)');
    }

    const commandResults = [];
    let allPassed = true;

    for (const entry of commands) {
      const { command, args } = normalizeTestGateCommand(entry);
      const runResult = await this.runTests({
        cwd: process.cwd(),
        timeoutMs: Number(process.env.AI_LOOP_TEST_TIMEOUT_MS || 300000),
        iteration: this.iteration,
        taskId: this.task?.id ?? null,
        runId: this.runId ?? null,
        command,
        args,
      });
      const passed = runResult.exitCode === 0;
      if (!passed) allPassed = false;
      commandResults.push({
        command: runResult.command ?? [command, ...(args || [])].join(' '),
        exitCode: runResult.exitCode,
        passed,
        stdout: runResult.stdout ?? '',
        stderr: runResult.stderr ?? '',
        durationMs: runResult.durationMs ?? null,
      });
    }

    const evidence = {
      required: true,
      executed: true,
      passed: allPassed,
      commands: commandResults,
      runId: identity.runId,
      taskId: identity.taskId,
      iteration: identity.iteration,
      timestamp: new Date().toISOString(),
    };
    await this.saveTestResult(evidence);

    if (!allPassed) {
      const failed = commandResults.filter((c) => !c.passed);
      throw new Error(
        `Required test gate failed: ${failed.map((c) => `${c.command} (exit=${c.exitCode})`).join('; ')}`
      );
    }

    return evidence;
  }

  async syncCurrentTask(status = this.status) {
    try {
      const raw = await readFile(this.taskFile, 'utf8');
      const task = JSON.parse(raw);

      task.status = status;
      task.runId = this.runId ?? task.runId ?? null;
      task.iteration = this.iteration;
      task.lastVerdict = this.lastVerdict ?? null;
      task.updatedAt = new Date().toISOString();

      await writeFile(
        this.taskFile,
        JSON.stringify(task, null, 2) + '\n',
        'utf8'
      );
    } catch {
      // Audit/state remain authoritative if task artifact is unavailable.
    }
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

    const entryStatus = this.status;
    const shouldEmitRunStarted =
      entryStatus === 'ACTIVATING' || entryStatus === 'IDLE';
    const shouldEmitIterationStarted =
      entryStatus === 'ACTIVATING' ||
      entryStatus === 'IDLE' ||
      entryStatus === 'REVISE';


    // --- VERDICT GATE: REVIEWING must process verdict before any further work ---
    if (this.status === 'REVIEWING') {
      // Check for existing verdict file (Codex review result)
      const verdictRaw = await (async () => {
        try { return await readFile(this.codexReviewFile, 'utf8'); } catch { return null; }
      })();
      if (verdictRaw) {
        const review = JSON.parse(verdictRaw);
        // Artifact identity: runId, taskId, and iteration must all match the
        // CURRENT resumed run — a persisted verdict from a different run
        // (e.g. after a crash/restart with a fresh runId) must never be
        // consumed. Read-only Critic evidence must also be authoritative
        // before it can drive a verdict: a write-violating artifact is kept
        // for audit but is never reusable.
        const currentRunId = this.runId ?? null;
        const sameRunId = review.runId === currentRunId;
        const sameTask = review.taskId === (this.task?.id ?? null);
        const sameIteration = review.iteration === this.iteration;
        const readOnlyValid = review.gitWriteCheck !== true;
        if (sameRunId && sameTask && sameIteration && readOnlyValid && review.verdict) {
          try {
            await this.processVerdict(review.verdict, {
              verdict: review.verdict,
              runId: review.runId ?? null,
              taskId: review.taskId ?? null,
              iteration: review.iteration,
              readOnlyValid,
            });
          } catch (err) {
            this.lastVerdict = review.verdict || null;
            await this.saveState();
            throw err;
          }
          this.lastVerdict = review.verdict || null;
          await this.saveState();
          return { status: this.status, iteration: this.iteration, verdictProcessed: review.verdict, dryRun: true };
        }
        // Stale/cross-run/write-violating artifact — never reusable; ignore safely
        return { status: 'REVIEWING', iteration: this.iteration, dryRun: true, awaitingVerdict: true, staleArtifact: true };
      }
      // No valid verdict yet: stay in REVIEWING (wait for Codex)
      return { status: 'REVIEWING', iteration: this.iteration, dryRun: true, awaitingVerdict: true };
    }

    // --- ACTIVATING hand-off from loop activation ---
    if (this.status === 'ACTIVATING') {
      // Consume the hand-off from the controller and begin execution
      this.startedAt = this.startedAt || new Date().toISOString();
      if (!this.runId) {
        const crypto = await import('node:crypto');
        this.runId = crypto.randomUUID();
      }
      this.transition('IMPLEMENTING');
    } else if (this.status === 'IDLE') {
      this.startedAt = new Date().toISOString();
      const crypto = await import('node:crypto');
      this.runId = crypto.randomUUID();
      this.transition('IMPLEMENTING');
    } else if (this.status === 'REVISE') {
      this.transition('IMPLEMENTING');
    }

    await this.saveState();

    if (shouldEmitRunStarted) {
      emitEvent({
        runId: this.runId,
        taskId: this.task?.id ?? null,
        iteration: this.iteration,
        actor: 'orchestrator',
        event: 'run_started',
        status: this.status,
      });
    }

    if (shouldEmitIterationStarted) {
      emitEvent({
        runId: this.runId,
        taskId: this.task?.id ?? null,
        iteration: this.iteration,
        actor: 'orchestrator',
        event: 'iteration_started',
        status: this.status,
      });
    }

    // Check iteration limit
    if (this.iteration >= this.maxIterations) {
      this.transition('HUMAN_REQUIRED');
      await this.saveState();

      emitEvent({
        runId: this.runId,
        taskId: this.task?.id ?? null,
        iteration: this.iteration,
        actor: 'orchestrator',
        event: 'run_finished',
        status: this.status,
        verdict: this.lastVerdict ?? null,
      });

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
      `You must execute ONLY iteration ${this.iteration}. Do NOT perform, simulate, anticipate, or complete any future iteration. After finishing this current iteration, return control to the orchestrator. Do NOT advance any counter. Do NOT produce future-iteration artifacts.`,
      `Return structured result.`,
    ].filter(Boolean).join('\n');

    let claudeRes;
    try {
      const runResult = await this.runClaude(cliPrompt, {
        timeoutMs: Number(process.env.CLAUDE_TIMEOUT_MS || 900000),
        cwd: process.cwd(),
        iteration: this.iteration,
        taskId: this.task?.id ?? null,
        runId: this.runId ?? null,
      });
      claudeRes = createClaudeResult({
        prompt: cliPrompt,
        stdout: runResult.stdout,
        stderr: runResult.stderr,
        exitCode: runResult.exitCode,
        durationMs: runResult.durationMs,
        taskId: this.task?.id ?? null,
        iteration: this.iteration,
        runId: this.runId ?? null,
      });
    } catch (err) {
      await this.saveState();
      throw new Error(`Claude execution failed: ${err.message}`);
    }

    // Capture Creator-visible Git state before persisting orchestrator-owned artifacts.
    const gitAfterClaude = captureState();
    await this.saveClaudeResult(claudeRes);

    if (claudeRes.exitCode !== 0) {
      // Non-zero exit — capture but do not hang
      await this.saveState();
      throw new Error(`Claude non-zero exit (${claudeRes.exitCode}): ${claudeRes.stderr}`);
    }

    // Boundary check: enforce deterministic path gate
    const changed = getChangedPathsRelative(gitBefore, gitAfterClaude);
    const allowed = Array.isArray(this.task?.allowedPaths) ? this.task.allowedPaths : [];
    const forbidden = Array.isArray(this.task?.forbiddenPaths) ? this.task.forbiddenPaths : [];
    const violations = [];
    for (const p of changed) {
      const relative = p;
      // Harden allowed-path containment: exact match or true child only (sibling-prefix must not pass)
      const inAllowed = allowed.some(ap => {
        if (relative === ap) return true;
        const apClean = ap.endsWith('/') ? ap.slice(0, -1) : ap;
        const childPrefix = apClean + '/';
        return relative.startsWith(childPrefix);
      });
      const inForbidden = forbidden.some(fp => {
        if (relative === fp) return true;
        const fpClean = fp.endsWith('/') ? fp.slice(0, -1) : fp;
        const childPrefix = fpClean + '/';
        return relative.startsWith(childPrefix);
      });
      if (!inAllowed && allowed.length > 0) violations.push(`outside allowedPaths: ${p}`);
      if (inForbidden) violations.push(`inside forbiddenPaths: ${p}`);
      if (relative.startsWith('clients/') && forbidden.some(fp => fp === 'clients/' || fp.startsWith('clients/'))) violations.push(`clients/ prohibited: ${p}`);
    }
    // Persist audit evidence
    await this.saveState();
    if (violations.length > 0) {
      throw new Error(`Creator boundary violation: ${violations.join('; ')}`);
    }

    // ---- Mutation policy enforcement ----
    const mutationPolicy = (this.task?.scope && this.task.scope.mutationPolicy) || 'optional';
    const mutationCount = changed.length;
    if (mutationPolicy === 'required') {
      if (mutationCount === 0) {
        await this.saveState();
        throw new Error('Mutation policy violation: mutationPolicy=required but zero observable current-Creator mutations');
      }
    } else if (mutationPolicy === 'forbidden') {
      if (mutationCount > 0) {
        await this.saveState();
        throw new Error('Mutation policy violation: mutationPolicy=forbidden but observable current-Creator mutation occurred');
      }
    }

    // ---- Required-artifact gate (before Codex) ----
    const required = (this.task?.scope && Array.isArray(this.task.scope.requiredArtifacts)) ? this.task.scope.requiredArtifacts : [];
    if (required && required.length > 0) {
      const artifacts = {};
      // Build current-run proof from changed artifacts (current iteration evidence)
      const currentRunProof = {};
      for (const p of changed) {
        try {
          const stat = await (await import('node:fs/promises')).stat(p);
          artifacts[p] = { exists: true, size: stat.size, isDirectory: stat.isDirectory(), content: '' };
          currentRunProof[p] = { currentIteration: true };
        } catch { /* not changed, not required */ }
      }
      // Also inspect required paths directly for existence/content
      for (const art of required) {
        if (art.includes('..') || art.startsWith('/')) {
          throw new Error(`Artifact traversal rejected: ${art}`);
        }
        try {
          const stat = await (await import('node:fs/promises')).stat(art);
          const isDir = stat.isDirectory();
          let content = '';
          if (!isDir) {
            try { content = await (await import('node:fs/promises')).readFile(art, 'utf8'); } catch { content = ''; }
          }
          artifacts[art] = { exists: true, size: stat.size, isDirectory: isDir, content };
        } catch {
          artifacts[art] = { exists: false, size: 0, isDirectory: false, content: '' };
        }
      }
      const artCheck = validateRequiredArtifacts(this.task, artifacts, currentRunProof);
      if (!artCheck.valid) {
        await this.saveState();
        throw new Error(`Required artifact gate failed: ${artCheck.errors.join('; ')}`);
      }
    }

    // ---- TESTING ----
    this.transition('TESTING');
    await this.saveState();
    const testGateConfig = (this.task?.scope && this.task.scope.testGate) || null;
    try {
      if (testGateConfig && testGateConfig.required === true) {
        await this.runRequiredTestGate(testGateConfig);
      } else {
        // Backward compatibility: no trusted required gate configured —
        // preserve the existing optional single-command behavior exactly.
        await this.runTestPhase();
      }
    } catch (err) {
      await this.saveState();
      throw err;
    }

    // ---- REVIEWING (CRITIC — Codex real) ----
    this.transition('REVIEWING');
    await this.saveState();

    // Check for current-iteration verdict (stale protection)
    let review = null;
    try {
      const raw = await readFile(this.codexReviewFile, 'utf8');
      const parsed = JSON.parse(raw);
      // Artifact identity: runId, taskId, and iteration must all match current execution
      const currentRunId = this.runId ?? null;
      if (parsed.runId === currentRunId && parsed.taskId === this.task?.id && parsed.iteration === this.iteration) {
        review = parsed;
      }
    } catch { /* no verdict yet */ }

    if (!review || !review.verdict) {
      // Dead / unused reviewerPrompt construction removed; Codex uses buildReviewerPrompt directly
      try {
        const codexResult = await this.runCodexReviewer(this.task, {
          timeoutMs: Number(process.env.CODEX_TIMEOUT_MS || 600000),
          cwd: process.cwd(),
          iteration: this.iteration,
          taskId: this.task?.id ?? null,
          runId: this.runId ?? null,
        });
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
          runId: this.runId ?? null,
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
    const reviewedIteration = this.iteration;

    try {
      await this.processVerdict(review.verdict, {
        verdict: review.verdict,
        runId: review.runId ?? null,
        taskId: review.taskId ?? null,
        iteration: review.iteration,
        readOnlyValid: review.gitWriteCheck !== true,
      });
    } catch (err) {
      this.lastVerdict = review.verdict || null;
      await this.saveState();
      throw err;
    }
    this.lastVerdict = review.verdict || null;

    emitEvent({
      runId: this.runId,
      taskId: this.task?.id ?? null,
      iteration: reviewedIteration,
      actor: 'codex',
      event: 'verdict',
      status: this.status,
      verdict: review.verdict,
    });

    if (review.verdict === 'REVISE') {
      emitEvent({
        runId: this.runId,
        taskId: this.task?.id ?? null,
        iteration: this.iteration,
        actor: 'orchestrator',
        event: 'iteration_advanced',
        status: this.status,
        verdict: review.verdict,
        fromIteration: reviewedIteration,
        toIteration: this.iteration,
      });
    }

    if (['ACCEPTED', 'BLOCKED', 'HUMAN_REQUIRED', 'FAILED'].includes(this.status)) {
      emitEvent({
        runId: this.runId,
        taskId: this.task?.id ?? null,
        iteration: this.iteration,
        actor: 'orchestrator',
        event: 'run_finished',
        status: this.status,
        verdict: review.verdict,
      });
    }

    await this.saveState();
    await this.syncCurrentTask(this.status);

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
  // REQUIRED-GATE INVARIANT: ACCEPT may reach ACCEPTED only through
  // isAcceptanceEligible(). `criticInfo` carries the identity/read-only
  // facts about the Critic artifact that produced this verdict (the caller
  // already has it in hand — fresh or resumed); test evidence is always
  // re-read from disk so a resumed run never relies on in-memory state.
  async processVerdict(verdict, criticInfo = null) {
    // Persist lastVerdict immediately on every actual Critic verdict
    this.lastVerdict = verdict || null;
    if (this.runId) {
      // Also persist into state file synchronously (best-effort; saveState called after)
    }
    switch (verdict) {
      case 'ACCEPT': {
        const testGate = (this.task?.scope && this.task.scope.testGate) || null;
        const testEvidence = await this.loadTestResult();
        const identity = {
          runId: this.runId ?? null,
          taskId: this.task?.id ?? null,
          iteration: this.iteration,
        };
        const gate = isAcceptanceEligible({ testGate, testEvidence, critic: criticInfo, identity });
        if (!gate.eligible) {
          throw new Error(`Acceptance gate rejected ACCEPT verdict: ${gate.reason}`);
        }
        this.transition('ACCEPTED');
        break;
      }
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
}

export default Orchestrator;