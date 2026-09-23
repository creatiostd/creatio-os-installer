/**
 * Observability transport — owned by Loop runtime.
 * Append-only events.jsonl, claude.log, codex.log under .ai-loop/live/
 * Never mutates authoritative state.json.
 * Emits lifecycle events: run_started, iteration_started, actor_started,
 * stdout, stderr, actor_finished, verdict, iteration_advanced, run_finished.
 * Structured events include timestamp, runId, taskId, iteration, actor,
 * type and relevant status / message / verdict.
 * Best-effort: failures are caught and never change Loop result.
 */
import { appendFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LIVE_DIR = '.ai-loop/live';

function ensure() {
  try {
    mkdirSync(LIVE_DIR, { recursive: true });
  } catch {
    // best-effort isolation
  }
}

export function emitEvent(event) {
  ensure();
  const structured = {
    timestamp: new Date().toISOString(),
    ...event,
  };
  // Ensure required fields per contract
  const lineObj = {
    ts: structured.timestamp,
    runId: structured.runId !== undefined ? structured.runId : null,
    taskId: structured.taskId !== undefined ? structured.taskId : null,
    iteration: structured.iteration !== undefined ? structured.iteration : null,
    actor: structured.actor !== undefined ? structured.actor : null,
    type: structured.event || structured.type || 'unknown',
    status: structured.status !== undefined ? structured.status : null,
    message: structured.message !== undefined ? structured.message : null,
    verdict: structured.verdict !== undefined ? structured.verdict : null,
    ...structured,
  };
  const line = JSON.stringify(lineObj) + '\n';
  try {
    appendFileSync(join(LIVE_DIR, 'events.jsonl'), line);
  } catch {
    // best-effort isolation — never alter authoritative result
  }
}

function actorLogFile(actor) {
  if (actor === 'claude') return 'claude.log';
  if (actor === 'tests') return 'tests.log';
  return 'codex.log';
}

export function writeActorLog(actor, chunk) {
  ensure();
  const file = actorLogFile(actor);
  try {
    appendFileSync(join(LIVE_DIR, file), chunk);
  } catch {
    // best-effort isolation
  }
}

export function readLiveEvents() {
  try {
    if (!existsSync(join(LIVE_DIR, 'events.jsonl'))) return [];
    const data = readFileSync(join(LIVE_DIR, 'events.jsonl'), 'utf8');
    return data.split('\n').filter(Boolean).map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    }).filter(Boolean);
  } catch {
    return [];
  }
}

export function readLiveActorLog(actor) {
  try {
    const file = actorLogFile(actor);
    const pathFile = join(LIVE_DIR, file);
    if (!existsSync(pathFile)) return '';
    return readFileSync(pathFile, 'utf8');
  } catch {
    return '';
  }
}

export default { emitEvent, writeActorLog, readLiveEvents, readLiveActorLog };
