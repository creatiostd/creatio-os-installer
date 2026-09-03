// PO6 — Learning / Operational Feedback shared internal primitives
// ============================================================================
// Internal helpers shared by feedbackModel.js and learningModel.js. NOT a
// public module surface — it is intentionally not exported from a public
// entrypoint. The two public semantic surfaces (Operational Feedback and
// Derived Learning) keep their distinction clear at the public API level.
//
// Reuses PO1/PO4/PO5 path-safety and atomic-write patterns verbatim so
// PO6 does not invent a parallel storage safety framework.

import { readFile, writeFile, rename, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, isAbsolute, join, sep } from 'node:path';
import { randomBytes } from 'node:crypto';

// ---------------------------------------------------------------------------
// Identifier validation — same regex as PO1/PO4/PO5 (kebab-case)
// ---------------------------------------------------------------------------
//
// Reusing the closed regex keeps PO6 from introducing a new identity
// framework. The regex permits 1- to 64-char kebab-case ids.

export const FEEDBACK_ID_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/;

export function isValidFeedbackId(id) {
  return typeof id === 'string' && FEEDBACK_ID_REGEX.test(id);
}

// ---------------------------------------------------------------------------
// Path safety (PO1 §31 / PO4 §16 / PO5 pattern, replicated verbatim)
// ---------------------------------------------------------------------------
//
// Confinement: a Feedback record belongs to exactly one Client Instance.
// No absolute external path, no ./ escape, no cross-instance lookup by
// arbitrary path.

export function safeJoinInstancePath(instanceRoot, ...parts) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('Feedback persistence requires an instanceRoot');
    e.code = 'CREATIO_OS_FEEDBACK_INVALID_INSTANCE';
    throw e;
  }
  const root = resolve(instanceRoot);
  const target = resolve(root, ...parts);
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  if (target !== root && !target.startsWith(rootWithSep)) {
    const e = new Error(
      `Feedback path '${target}' escapes instanceRoot '${root}'`
    );
    e.code = 'CREATIO_OS_FEEDBACK_INVALID_INSTANCE';
    throw e;
  }
  if (isAbsolute(parts[parts.length - 1] || '')) {
    const e = new Error('Feedback path components must be relative');
    e.code = 'CREATIO_OS_FEEDBACK_INVALID_INSTANCE';
    throw e;
  }
  return target;
}

export function feedbackFilePath(instanceRoot, rootDir, feedbackId, ext = '.json') {
  if (!isValidFeedbackId(feedbackId)) {
    const e = new Error(
      `Feedback id '${feedbackId}' is not a valid kebab-case id`
    );
    e.code = 'CREATIO_OS_FEEDBACK_INVALID_ID';
    e.detail = { feedbackId };
    throw e;
  }
  return safeJoinInstancePath(instanceRoot, rootDir, `${feedbackId}${ext}`);
}

export function feedbackDirPath(instanceRoot, rootDir) {
  return safeJoinInstancePath(instanceRoot, rootDir);
}

// ---------------------------------------------------------------------------
// Atomic write (PO4 atomicWriteJson pattern, replicated verbatim)
// ---------------------------------------------------------------------------

export async function atomicWriteJson(filePath, payload) {
  const dir = resolve(filePath, '..');
  const base = resolve(filePath).split(sep).pop();
  const tempPath = join(
    dir,
    `.${base}.tmp.${process.pid}.${Date.now()}.${randomBytes(2).toString('hex')}`
  );
  await writeFile(tempPath, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
  await rename(tempPath, filePath);
}

// ---------------------------------------------------------------------------
// Ensure dir (lazy mkdir) — PO4/PO5 ensureDir pattern
// ---------------------------------------------------------------------------

export async function ensureFeedbackDir(instanceRoot, rootDir) {
  const dir = feedbackDirPath(instanceRoot, rootDir);
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
}

// ---------------------------------------------------------------------------
// Read + parse a JSON record (PO4/PO5 readEvalFile pattern, adapted
// for the PO6 surface).
// ---------------------------------------------------------------------------
//
// onMissing(notFoundError): error code to throw when the file is absent.
// onCorrupt(corruptError): error code to throw on parse failure.

export async function readFeedbackFile(
  instanceRoot,
  rootDir,
  feedbackId,
  { notFoundCode, corruptCode, filenameExt = '.json' }
) {
  const filePath = feedbackFilePath(instanceRoot, rootDir, feedbackId, filenameExt);
  let raw;
  try {
    raw = await readFile(filePath, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const e = new Error(
        `Feedback record '${feedbackId}' not found in instance '${instanceRoot}'`
      );
      e.code = notFoundCode;
      e.detail = { feedbackId, instanceRoot, rootDir };
      throw e;
    }
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const e = new Error(
      `Feedback file for '${feedbackId}' is corrupt: ${err.message}`
    );
    e.code = corruptCode;
    e.detail = { feedbackId, filePath };
    throw e;
  }
  return { parsed, filePath };
}

// ---------------------------------------------------------------------------
// List ids (PO4/PO5 listEvalIds pattern, adapted).
// ---------------------------------------------------------------------------

export async function listFeedbackIds(
  instanceRoot,
  rootDir,
  filenameExt = '.json'
) {
  const dir = feedbackDirPath(instanceRoot, rootDir);
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const ids = [];
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    if (!ent.name.endsWith(filenameExt)) continue;
    if (ent.name.startsWith('.')) continue; // temp files
    const id = ent.name.slice(0, -filenameExt.length);
    if (isValidFeedbackId(id)) ids.push(id);
  }
  ids.sort();
  return ids;
}

// ---------------------------------------------------------------------------
// nowStamp (PO1 §19 / PO4 / PO5 pattern)
// ---------------------------------------------------------------------------

export function nowStamp(now) {
  if (typeof now === 'function') {
    const value = now();
    if (typeof value !== 'string' || value === '') {
      throw new Error('now() must return a non-empty string');
    }
    return value;
  }
  return new Date().toISOString();
}
