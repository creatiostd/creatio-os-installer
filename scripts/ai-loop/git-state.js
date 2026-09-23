/**
 * Git-state.js — ONLY Git facts. No semantic interpretation.
 */

import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';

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
  return exec("git status --porcelain --untracked-files=all -- . ':(exclude).ai-loop/live/**'").trim();
}

export function getStatusShort() {
  return exec("git status --short --untracked-files=all -- . ':(exclude).ai-loop/live/**'").trim();
}

export function getDiffStat() {
  try {
    return exec("git diff --stat -- . ':(exclude).ai-loop/live/**'").trim();
  } catch {
    return '';
  }
}

function fingerprintFile(p) {
  try {
    const content = fs.readFileSync(p);
    return crypto.createHash('sha256').update(content).digest('hex');
  } catch {
    return 'MISSING';
  }
}

function captureFingerprints(porcelain) {
  const fp = {};
  if (!porcelain) return fp;
  for (const line of porcelain.split('\n').filter(Boolean)) {
    const status = line.slice(0, 2);
    let rest = (line.indexOf(' ') >= 0) ? line.slice(line.indexOf(' ') + 1) : line;
    const arrowIdx = rest.indexOf(' -> ');
    if (arrowIdx >= 0) rest = rest.slice(arrowIdx + 4);
    if (rest.startsWith('"') && rest.endsWith('"')) rest = rest.slice(1, -1);
    const stripped = rest.replace(/^(M|D|A|R|C|\?)\s+/, '').trim();
    if (!stripped) continue;
    const dirtyOrUntracked = (status === '??') || (status[0] === 'M') || (status[0] === 'A') || (status[0] === 'D') || (status[0] === 'R') || (status[0] === 'C') || (status[1] === 'M') || (status[1] === 'A') || (status[1] === 'D') || (status[1] === 'R') || (status[1] === 'C');
    if (dirtyOrUntracked) {
      try {
        fp[stripped] = fingerprintFile(stripped);
      } catch {
        fp[stripped] = 'ERROR';
      }
    }
  }
  return fp;
}

/**
 * Capture full git state as a snapshot.
 */
export function captureState() {
  const porcelain = getStatusPorcelain();
  return {
    branch: getBranch(),
    headSha: getHeadSha(),
    statusPorcelain: porcelain,
    statusShort: getStatusShort(),
    diffStat: getDiffStat(),
    fingerprints: captureFingerprints(porcelain),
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

/**
 * Compute changed file paths between two porcelain snapshots,
 * excluding pre-existing dirty/untracked files unrelated to this run.
 */
export function changedPaths(beforePorcelain, afterPorcelain) {
  const beforeSet = new Set((beforePorcelain || '').split('\n').filter(Boolean));
  const afterSet = new Set((afterPorcelain || '').split('\n').filter(Boolean));
  const changed = [];
  for (const line of afterSet) {
    if (!beforeSet.has(line)) changed.push(line);
  }
  for (const line of beforeSet) {
    if (!afterSet.has(line)) changed.push(line);
  }
  // Deduplicate and normalize
  return [...new Set(changed)].map(l => {
    // porcelain format: XY PATH (with possible renames like "XY OLD -> NEW")
    // Strip XY tag (two-char status + space), then path may contain spaces for untracked? No, paths don't contain leading spaces.
    // For lines with status tag at start, skip exactly the first two chars if they are status codes followed by space.
    // Actual porcelain: two-letter XY followed by space, then path (quoted if special). We just split on first space after XY.
    let rest = (l.indexOf(' ') >= 0) ? l.slice(l.indexOf(' ') + 1) : l;
    // For renamed entries the format may include old path quoted; take after last ' -> ' if present (new path right side).
    const arrowIdx = rest.indexOf(' -> ');
    if (arrowIdx >= 0) {
      rest = rest.slice(arrowIdx + 4);
    }
    // Strip optional quotes around path (git quotes paths with spaces/unusual chars)
    if (rest.startsWith('"') && rest.endsWith('"')) rest = rest.slice(1, -1);
    // Canonical: trim and remove any leading status remnants (e.g. "M ", "D ", "? ")
    // Status is exactly two chars + space at line start; already stripped via rest.
    // For cases where rest still starts with a status word (porcelain edge), strip leading status token.
    const stripped = rest.replace(/^(M|D|A|R|C|\?)\s+/, '');
    return stripped.trim();
  }).filter(p => p.length > 0);
}

export function getChangedPathsRelative(before, after) {
  const beforeP = (before && before.statusPorcelain) || '';
  const afterP = (after && after.statusPorcelain) || '';
  const changedPorcelain = changedPaths(beforeP, afterP);
  const beforeFp = (before && before.fingerprints) || {};
  const afterFp = (after && after.fingerprints) || {};
  const fingerprintChanged = [];
  for (const p of Object.keys(afterFp)) {
    if (Object.prototype.hasOwnProperty.call(beforeFp, p)) {
      if (beforeFp[p] !== afterFp[p]) {
        fingerprintChanged.push(p);
      }
    }
  }
  for (const p of Object.keys(beforeFp)) {
    if (!Object.prototype.hasOwnProperty.call(afterFp, p)) {
      fingerprintChanged.push(p);
    }
  }
  const union = new Set([...changedPorcelain, ...fingerprintChanged]);
  return [...union];
}

export default { captureState, getBranch, getHeadSha, getStatusPorcelain, getStatusShort, getDiffStat, stateChangedBeforeAfter, getChangedPathsRelative, changedPaths };
