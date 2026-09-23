export const TERMINAL_STATUSES = new Set([
  'ACCEPTED',
  'BLOCKED',
  'HUMAN_REQUIRED',
  'FAILED',
]);

export function normalizeEvent(event) {
  if (!event || typeof event !== 'object') return null;

  return {
    ...event,
    timestamp: event.timestamp ?? event.ts ?? null,
    type: event.type ?? event.event ?? 'unknown',
  };
}

export function isCurrentArtifact(artifact, state) {
  if (!artifact || !state?.runId || !state?.taskId) return false;

  return (
    artifact.runId === state.runId &&
    artifact.taskId === state.taskId &&
    artifact.iteration === state.iteration
  );
}

export function isCurrentTask(task, state) {
  if (!task || !state?.runId || !state?.taskId) return false;

  return (
    task.runId === state.runId &&
    task.id === state.taskId
  );
}

export function filterEventsForState(events, state) {
  if (!state?.runId) return [];

  return (Array.isArray(events) ? events : [])
    .map(normalizeEvent)
    .filter(Boolean)
    .filter((event) =>
      event.runId === state.runId &&
      (!state.taskId || event.taskId === state.taskId)
    );
}

function elapsedMs(startedAt, endAt, now) {
  if (!startedAt) return null;

  const start = Date.parse(startedAt);
  const end = endAt ? Date.parse(endAt) : now;

  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;

  return Math.max(0, end - start);
}

export function deriveMonitorSnapshot({
  state,
  task,
  claudeResult,
  codexReview,
  events,
  aiLoopExists = true,
  now = Date.now(),
}) {
  const status =
    state?.status ||
    (aiLoopExists ? 'MISSING_STATE' : 'MISSING_AI_LOOP');

  const hasCurrentRun = Boolean(state?.runId && state?.taskId);

  const currentTask =
    hasCurrentRun && isCurrentTask(task, state)
      ? task
      : null;

  const currentClaude =
    hasCurrentRun && isCurrentArtifact(claudeResult, state)
      ? claudeResult
      : null;

  const currentCodex =
    hasCurrentRun && isCurrentArtifact(codexReview, state)
      ? codexReview
      : null;

  const currentEvents = filterEventsForState(events, state);

  let activeActor = 'none';

  if (status === 'IMPLEMENTING' || status === 'TESTING') {
    activeActor = 'claude';
  } else if (status === 'REVIEWING') {
    activeActor = 'codex';
  }

  const creatorStatus =
    activeActor === 'claude'
      ? 'running'
      : currentClaude?.exitCode !== undefined
        ? currentClaude.exitCode === 0
          ? 'finished'
          : 'failed'
        : 'idle';

  const criticStatus =
    activeActor === 'codex'
      ? 'reviewing'
      : currentCodex?.verdict || 'idle';

  const lastVerdict =
    hasCurrentRun
      ? state?.lastVerdict || currentCodex?.verdict || 'none'
      : 'none';

  let outcome = 'running';

  if (status === 'IDLE') {
    outcome = 'idle';
  } else if (
    status === 'MISSING_STATE' ||
    status === 'MISSING_AI_LOOP'
  ) {
    outcome = 'unavailable';
  } else if (TERMINAL_STATUSES.has(status)) {
    outcome = status;
  }

  const endAt = TERMINAL_STATUSES.has(status)
    ? state?.updatedAt ?? null
    : null;

  return {
    status,
    runId: hasCurrentRun ? state.runId : null,
    taskId: hasCurrentRun ? state.taskId : null,
    taskTitle:
      currentTask?.title ||
      (hasCurrentRun ? state.taskId : 'none'),
    iteration: hasCurrentRun ? state.iteration : null,
    maxIterations: state?.maxIterations ?? null,
    activeActor,
    creatorStatus,
    criticStatus,
    lastVerdict,
    outcome,
    elapsedMs: hasCurrentRun
      ? elapsedMs(state?.startedAt, endAt, now)
      : null,
    events: currentEvents,
  };
}
