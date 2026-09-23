/**
 * Creatio Intelligence Loop Monitor
 * Strictly read-only.
 */

import * as vscode from 'vscode';
import * as path from 'node:path';
import {
  readFileSync,
  existsSync,
} from 'node:fs';

import {
  deriveMonitorSnapshot,
  isCurrentArtifact,
  isCurrentTask,
} from './main.js';

export function activate(context) {
  const provider = new LoopMonitorTreeProvider();

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider(
      'creatioLoopMonitor',
      provider
    ),

    vscode.commands.registerCommand(
      'creatioLoopMonitor.refresh',
      () => provider.refresh()
    ),

    vscode.commands.registerCommand(
      'creatioLoopMonitor.openState',
      () => openFile('.ai-loop/state.json')
    ),

    vscode.commands.registerCommand(
      'creatioLoopMonitor.openTask',
      () => openCurrentTask()
    ),

    vscode.commands.registerCommand(
      'creatioLoopMonitor.openCreatorResult',
      () =>
        openCurrentArtifact(
          '.ai-loop/claude-result.json'
        )
    ),

    vscode.commands.registerCommand(
      'creatioLoopMonitor.openCriticReview',
      () =>
        openCurrentArtifact(
          '.ai-loop/codex-review.json'
        )
    ),

    vscode.commands.registerCommand(
      'creatioLoopMonitor.openLiveLog',
      () => openFile('.ai-loop/live/events.jsonl')
    )
  );

  const root = workspaceRoot();

  if (!root) return;

  const watchPaths = [
    '.ai-loop/state.json',
    '.ai-loop/current-task.json',
    '.ai-loop/claude-result.json',
    '.ai-loop/codex-review.json',
    '.ai-loop/progress.md',
    '.ai-loop/live/events.jsonl',
    '.ai-loop/live/claude.log',
    '.ai-loop/live/codex.log',
  ];

  for (const rel of watchPaths) {
    const watcher =
      vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(root, rel)
      );

    watcher.onDidChange(() => provider.refresh());
    watcher.onDidCreate(() => provider.refresh());
    watcher.onDidDelete(() => provider.refresh());

    context.subscriptions.push(watcher);
  }
}

function workspaceRoot() {
  return vscode.workspace.workspaceFolders?.[0]
    ?.uri.fsPath ?? null;
}

function absolutePath(rel) {
  const root = workspaceRoot();

  if (!root) return null;

  return path.join(root, rel);
}

function openFile(rel) {
  const file = absolutePath(rel);

  if (!file || !existsSync(file)) {
    vscode.window.showInformationMessage(
      `Creatio Loop Monitor: ${rel} unavailable.`
    );
    return;
  }

  vscode.commands.executeCommand(
    'vscode.open',
    vscode.Uri.file(file)
  );
}

function openCurrentTask() {
  const state = readJson('.ai-loop/state.json');
  const task = readJson('.ai-loop/current-task.json');

  if (!isCurrentTask(task, state)) {
    vscode.window.showInformationMessage(
      'Creatio Loop Monitor: no task for the current run.'
    );
    return;
  }

  openFile('.ai-loop/current-task.json');
}

function openCurrentArtifact(rel) {
  const state = readJson('.ai-loop/state.json');
  const artifact = readJson(rel);

  if (!isCurrentArtifact(artifact, state)) {
    vscode.window.showInformationMessage(
      'Creatio Loop Monitor: artifact does not belong to the current run.'
    );
    return;
  }

  openFile(rel);
}

class LoopMonitorTreeProvider {
  constructor() {
    this._onDidChange =
      new vscode.EventEmitter();

    this.onDidChangeTreeData =
      this._onDidChange.event;
  }

  refresh() {
    this._onDidChange.fire();
  }

  getTreeItem(element) {
    return element;
  }

  getChildren() {
    const root = workspaceRoot();

    if (!root) {
      return [
        new MonitorItem(
          'No workspace open',
          'loop-no-workspace'
        ),
      ];
    }

    const state =
      readJson('.ai-loop/state.json');

    const task =
      readJson('.ai-loop/current-task.json');

    const claudeResult =
      readJson('.ai-loop/claude-result.json');

    const codexReview =
      readJson('.ai-loop/codex-review.json');

    const events =
      readJsonLines('.ai-loop/live/events.jsonl');

    const snapshot = deriveMonitorSnapshot({
      state,
      task,
      claudeResult,
      codexReview,
      events,
      aiLoopExists:
        existsSync(path.join(root, '.ai-loop')),
    });

    const items = [];

    items.push(
      new MonitorItem(
        `Status: ${snapshot.status}`,
        'loop-status'
      )
    );

    items.push(
      new MonitorItem(
        `Task: ${snapshot.taskTitle}`,
        'loop-task'
      )
    );

    items.push(
      new MonitorItem(
        `Run: ${snapshot.runId || 'n/a'}`,
        'loop-run'
      )
    );

    items.push(
      new MonitorItem(
        `Iteration: ${
          snapshot.iteration ?? '-'
        }/${snapshot.maxIterations ?? '-'}`,
        'loop-iteration'
      )
    );

    items.push(
      new MonitorItem(
        `Active actor: ${snapshot.activeActor}`,
        'loop-actor'
      )
    );

    items.push(
      new MonitorItem(
        `Creator: ${snapshot.creatorStatus}`,
        'loop-creator'
      )
    );

    items.push(
      new MonitorItem(
        `Critic: ${snapshot.criticStatus}`,
        'loop-critic'
      )
    );

    items.push(
      new MonitorItem(
        `Last verdict: ${snapshot.lastVerdict}`,
        'loop-verdict'
      )
    );

    items.push(
      new MonitorItem(
        `Outcome: ${snapshot.outcome}`,
        'loop-outcome'
      )
    );

    items.push(
      new MonitorItem(
        `Elapsed: ${formatDuration(snapshot.elapsedMs)}`,
        'loop-elapsed'
      )
    );

    items.push(
      new MonitorItem(
        'Live activity',
        'loop-live',
        'creatioLoopMonitor.openLiveLog'
      )
    );

    for (
      const event of
      snapshot.events.slice(-12)
    ) {
      const time =
        formatEventTime(event.timestamp);

      const actor =
        event.actor || 'loop';

      const type =
        event.type || 'event';

      const detail =
        event.verdict ||
        event.status ||
        event.message ||
        '';

      items.push(
        new MonitorItem(
          `${time} ${actor} · ${type}${
            detail ? ` · ${truncate(detail, 72)}` : ''
          }`,
          `loop-event-${time}-${type}`
        )
      );
    }

    return items;
  }
}

function readJson(rel) {
  try {
    const file = absolutePath(rel);

    if (!file || !existsSync(file)) return null;

    return JSON.parse(
      readFileSync(file, 'utf8')
    );
  } catch {
    return null;
  }
}

function readJsonLines(rel) {
  try {
    const file = absolutePath(rel);

    if (!file || !existsSync(file)) return [];

    return readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function formatDuration(ms) {
  if (!Number.isFinite(ms)) return '-';

  const totalSeconds =
    Math.floor(ms / 1000);

  const minutes =
    Math.floor(totalSeconds / 60);

  const seconds =
    totalSeconds % 60;

  return `${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')}`;
}

function formatEventTime(value) {
  const d = new Date(value);

  if (!Number.isFinite(d.getTime())) {
    return '--:--:--';
  }

  return d.toLocaleTimeString([], {
    hour12: false,
  });
}

function truncate(value, max) {
  const text = String(value);

  return text.length > max
    ? `${text.slice(0, max - 1)}…`
    : text;
}

class MonitorItem extends vscode.TreeItem {
  constructor(
    label,
    id,
    command = null
  ) {
    super(
      label,
      vscode.TreeItemCollapsibleState.None
    );

    this.id = id;
    this.contextValue = id;

    if (command) {
      this.command = {
        command,
        title: 'Open',
      };
    }

    this.iconPath =
      new vscode.ThemeIcon(
        id.includes('status')
          ? 'pulse'
          : id.includes('actor')
            ? 'run'
            : id.includes('live') ||
                id.includes('event')
              ? 'output'
              : 'info'
      );
  }
}

export function deactivate() {}
