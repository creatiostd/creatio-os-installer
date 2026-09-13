/**
 * Git-state.js — ONLY Git facts. No semantic interpretation.
 */

import { execSync } from 'node:child_process';

function exec(cmd, opts = {}) {
  return execSync(cmd, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, ...opts });
}

export function getBranch() {
  return exec('git rev-parse --abbrev-ref HEAD').trim();
}

export function getHeadSha() {
  return exec('git rev-parse HEAD').trim();
}

export function getStatusPorcelain() {
  return exec('git status --porcelain').trim();
}

export function getStatusShort() {
  return exec('git status --short').trim();
}

export function getDiffStat() {
  try {
    return exec('git diff --stat').trim();
  } catch {
    return '';
  }
}

/**
 * Capture full git state as a snapshot.
 */
export function captureState() {
  return {
    branch: getBranch(),
    headSha: getHeadSha(),
    statusPorcelain: getStatusPorcelain(),
    statusShort: getStatusShort(),
    diffStat: getDiffStat(),
    timestamp: new Date().toISOString(),
  };
}

/**
 * Before/after comparison for read-only enforcement.
 */
export function stateChangedBeforeAfter(before, after) {
  const changed =
    before.statusPorcelain !== after.statusPorcelain ||
    before.headSha !== after.headSha ||
    before.diffStat !== after.diffStat;
  return { changed, details: { before, after } };
}

export default { captureState, getBranch, getHeadSha, getStatusPorcelain, getStatusShort, getDiffStat, stateChangedBeforeAfter };
