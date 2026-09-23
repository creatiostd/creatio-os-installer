import {
  describe,
  it,
} from 'node:test';

import assert from 'node:assert';

import {
  deriveMonitorSnapshot,
  filterEventsForState,
  isCurrentArtifact,
} from '../../extensions/creatio-loop-monitor/src/main.js';

describe('Creatio Loop Monitor contract', () => {
  const state = {
    status: 'REVIEWING',
    runId: 'run-new',
    taskId: 'task-new',
    iteration: 1,
    maxIterations: 3,
    startedAt: '2026-09-14T13:00:00.000Z',
  };

  it('ignores stale artifacts from another run', () => {
    const stale = {
      runId: 'run-old',
      taskId: 'task-old',
      iteration: 1,
      verdict: 'ACCEPT',
      exitCode: 0,
    };

    assert.equal(
      isCurrentArtifact(stale, state),
      false
    );

    const snapshot =
      deriveMonitorSnapshot({
        state,
        task: null,
        claudeResult: stale,
        codexReview: stale,
        events: [],
        now: Date.parse(
          '2026-09-14T13:01:00.000Z'
        ),
      });

    assert.equal(
      snapshot.criticStatus,
      'reviewing'
    );

    assert.equal(
      snapshot.lastVerdict,
      'none'
    );
  });

  it('accepts only current-run events', () => {
    const events = [
      {
        ts: '2026-09-14T13:00:01.000Z',
        runId: 'run-old',
        taskId: 'task-old',
        event: 'verdict',
        verdict: 'ACCEPT',
      },
      {
        timestamp:
          '2026-09-14T13:00:02.000Z',
        runId: 'run-new',
        taskId: 'task-new',
        type: 'actor_started',
        actor: 'codex',
      },
    ];

    const filtered =
      filterEventsForState(events, state);

    assert.equal(filtered.length, 1);

    assert.equal(
      filtered[0].runId,
      'run-new'
    );

    assert.equal(
      filtered[0].type,
      'actor_started'
    );
  });

  it('IDLE state cannot expose stale active task or verdict', () => {
    const snapshot =
      deriveMonitorSnapshot({
        state: {
          status: 'IDLE',
          runId: null,
          taskId: null,
          iteration: 0,
          maxIterations: 3,
          lastVerdict: 'ACCEPT',
        },
        task: {
          id: 'old',
          runId: 'old-run',
          status: 'active',
        },
        claudeResult: {
          runId: 'old-run',
          taskId: 'old',
          iteration: 0,
          exitCode: 0,
        },
        codexReview: {
          runId: 'old-run',
          taskId: 'old',
          iteration: 0,
          verdict: 'ACCEPT',
        },
        events: [],
      });

    assert.equal(snapshot.taskTitle, 'none');
    assert.equal(snapshot.activeActor, 'none');
    assert.equal(snapshot.lastVerdict, 'none');
    assert.equal(snapshot.outcome, 'idle');
  });
});
