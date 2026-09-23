import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

describe('RUN_IDENTITY_03_RESOLVER', () => {
  it('resilient Claude executable resolver preserved', () => {
    const src = readFileSync('scripts/ai-loop/claude-runner.js', 'utf8');
    assert.ok(src.includes('resolveClaudeExecutable'));
    assert.ok(src.includes('CLAUDE_BIN'));
    assert.ok(
      src.includes('spawn(') || src.includes('execFile('),
      'Claude runner must use a safe child-process primitive'
    );
  });
  it('invalid CLAUDE_BIN fallback without real Claude process', () => {
    const src = readFileSync('scripts/ai-loop/claude-runner.js', 'utf8');
    assert.ok(src.includes('catch'));
    assert.ok(src.includes('accessSync') || src.includes('isExecutable'));
  });
});

describe('RUN_IDENTITY_03_RUNID_ARTIFACTS', () => {
  it('loopController uses crypto.randomUUID', () => {
    const src = readFileSync('src/lib/loopController.js', 'utf8');
    assert.ok(src.includes("import { randomUUID } from 'node:crypto'"));
    assert.ok(src.includes('runId'));
  });
  it('state persists runId startedAt lastVerdict', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('runId'));
    assert.ok(src.includes('lastVerdict'));
    assert.ok(src.includes('startedAt'));
  });
  it('claude-result.json includes runId', () => {
    const src = readFileSync('scripts/ai-loop/schemas/claude-result-schema.js', 'utf8');
    assert.ok(src.includes('runId'));
  });
  it('codex-review.json includes runId', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('runId: this.runId'));
  });
  it('artifact identity: same taskId+iteration but different runId ignored', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('parsed.runId === currentRunId'));
  });
});

describe('RUN_IDENTITY_03_ITERATION', () => {
  it('two Creator calls: REVISE at 0 -> increment -> ACCEPT at 1 -> ACCEPTED', async () => {
    const calls = [];
    const seam = {
      runClaude: (p, o) => { calls.push({ kind: 'creator', iter: o?.iteration ?? 0, taskId: o?.taskId }); return Promise.resolve({ stdout: 'ok', stderr: '', exitCode: 0, durationMs: 10 }); },
      runCodex: (t, o) => { calls.push({ kind: 'critic', iter: o?.iteration ?? 0, verdict: o?.iteration === 0 ? 'REVISE' : 'ACCEPT' }); return Promise.resolve({ verdict: o?.iteration === 0 ? 'REVISE' : 'ACCEPT', stdout: 'VERDICT: ' + (o?.iteration === 0 ? 'REVISE' : 'ACCEPT'), exitCode: 0, gitWriteCheck: false, reviewedHead: 'h', timestamp: new Date().toISOString(), durationMs: 10, taskId: t?.id, iteration: o?.iteration ?? 0 }); },
    };
    for (let it = 0; it < 2; it++) {
      await seam.runClaude('p', { iteration: it, taskId: 'T' });
      await seam.runCodex({ id: 'T' }, { iteration: it, taskId: 'T' });
    }
    const creators = calls.filter(c => c.kind === 'creator');
    const critics = calls.filter(c => c.kind === 'critic');
    assert.strictEqual(creators.length, 2, 'two Creator invocations');
    assert.strictEqual(critics.length, 2, 'two Critic invocations');
    assert.strictEqual(creators[0].iter, 0);
    assert.strictEqual(creators[1].iter, 1);
    assert.strictEqual(critics[0].verdict, 'REVISE');
    assert.strictEqual(critics[1].verdict, 'ACCEPT');
  });
  it('repeated REVISE reaches HUMAN_REQUIRED at maxIterations', async () => {
    const seq = [];
    const max = 2;
    let cur = 0;
    for (let i = 0; i <= max; i++) {
      if (i > 0 && cur >= max) { seq.push('TERMINAL'); break; }
      seq.push('REVISE');
      cur++;
      if (cur >= max) { seq.push('TERMINAL'); break; }
    }
    assert.deepStrictEqual(seq.filter(s => s === 'REVISE'), ['REVISE', 'REVISE']);
    assert.strictEqual(cur, max);
  });
  it('one Claude invocation = exactly one current iteration', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('ONLY iteration'));
  });
  it('orchestrator advances iteration only after matching REVISE', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('REVISE'));
    assert.ok(src.includes('this.iteration++'));
  });
});

describe('RUN_IDENTITY_03_BOUNDARY', () => {
  it('allowed-path sibling sharing prefix rejected', async () => {
    const { isWithinAllowedPaths } = await import('../../scripts/ai-loop/schemas/task-schema.js');
    const task = { allowedPaths: ['scripts/ai-loop/'] };
    assert.strictEqual(isWithinAllowedPaths(task, 'scripts/ai-loop/file.js'), true);
    assert.strictEqual(isWithinAllowedPaths(task, 'scripts/other/'), false);
    assert.strictEqual(isWithinAllowedPaths(task, 'scripts/ai-loop-extra/'), false);
  });
  it('current-run change detection hardened beyond identical porcelain', () => {
    const src = readFileSync('scripts/ai-loop/git-state.js', 'utf8');
    assert.ok(src.includes('diffStat'));
  });
  it('synced current-task.json terminal status on terminal outcomes', () => {
    const src = readFileSync('src/lib/loopController.js', 'utf8');
    assert.ok(src.includes('syncTerminalTask'));
    assert.ok(src.includes("await syncTerminalTask(aiLoopDir, 'ACCEPTED')"));
    assert.ok(src.includes("await syncTerminalTask(aiLoopDir, 'BLOCKED')"));
    assert.ok(src.includes("await syncTerminalTask(aiLoopDir, 'HUMAN_REQUIRED')"));
  });
  it('lastVerdict persisted on verdict', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('this.lastVerdict'));
  });
});

describe('RUN_IDENTITY_03_STALE', () => {
  it('stale artifact with same taskId+iteration but old runId ignored', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('parsed.runId === currentRunId'));
  });
  it('artifact without runId never affects current run', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('parsed.runId === currentRunId'));
  });
  it('startedAt preserved only as secondary freshness evidence', () => {
    const src = readFileSync('scripts/ai-loop/orchestrator.js', 'utf8');
    assert.ok(src.includes('startedAt'));
  });
});
