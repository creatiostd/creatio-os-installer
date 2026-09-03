// PO5 — Review / QA shared internal primitives
// ============================================================================
// Internal helpers shared by reviewModel.js and qaModel.js. NOT a public
// module surface — it is intentionally not exported from a public
// entrypoint. The two public semantic surfaces (Review and QA) keep
// their distinction clear at the public API level.
//
// Reuses PO1/PO4 path-safety and atomic-write patterns (PO4 §16, PO1 §31)
// so PO5 does not invent a parallel storage safety framework.

import { readFile, writeFile, rename, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, isAbsolute, join, sep } from 'node:path';
import { randomBytes } from 'node:crypto';

// ---------------------------------------------------------------------------
// Identifier validation — same regex as PO1/PO4 (kebab-case 3-64 chars)
// ---------------------------------------------------------------------------
//
// Reusing the closed regex keeps PO5 from introducing a new identity
// framework (directive §20/§21: "Reuse existing identity conventions.
// No new global identity framework.").

export const EVAL_ID_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/;

export function isValidEvalId(id) {
  return typeof id === 'string' && EVAL_ID_REGEX.test(id);
}

// ---------------------------------------------------------------------------
// Path safety (PO1 §31 / PO4 §16 pattern, replicated verbatim)
// ---------------------------------------------------------------------------
//
// Confinement: a Review/QA record belongs to exactly one Client Instance.
// No absolute external path, no ./ escape, no cross-instance lookup by
// arbitrary path.

export function safeJoinInstancePath(instanceRoot, ...parts) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('Review/QA persistence requires an instanceRoot');
    e.code = 'CREATIO_OS_REVIEW_QA_INVALID_INSTANCE';
    throw e;
  }
  const root = resolve(instanceRoot);
  const target = resolve(root, ...parts);
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  if (target !== root && !target.startsWith(rootWithSep)) {
    const e = new Error(
      `Review/QA path '${target}' escapes instanceRoot '${root}'`
    );
    e.code = 'CREATIO_OS_REVIEW_QA_INVALID_INSTANCE';
    throw e;
  }
  if (isAbsolute(parts[parts.length - 1] || '')) {
    const e = new Error('Review/QA path components must be relative');
    e.code = 'CREATIO_OS_REVIEW_QA_INVALID_INSTANCE';
    throw e;
  }
  return target;
}

export function evalFilePath(instanceRoot, rootDir, evalId, ext = '.json') {
  if (!isValidEvalId(evalId)) {
    const e = new Error(`Review/QA id '${evalId}' is not a valid kebab-case id`);
    e.code = 'CREATIO_OS_REVIEW_QA_INVALID_ID';
    e.detail = { evalId };
    throw e;
  }
  return safeJoinInstancePath(instanceRoot, rootDir, `${evalId}${ext}`);
}

export function evalDirPath(instanceRoot, rootDir) {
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
// Ensure dir (lazy mkdir) — PO4 ensureDeliverableDir pattern
// ---------------------------------------------------------------------------

export async function ensureEvalDir(instanceRoot, rootDir) {
  const dir = evalDirPath(instanceRoot, rootDir);
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
}

// ---------------------------------------------------------------------------
// Read + parse a JSON record (PO4 readDeliverableFile pattern, adapted
// for the Review/QA surface).
// ---------------------------------------------------------------------------
//
// onMissing(notFoundError): error code to throw when the file is absent.
// onCorrupt(corruptError): error code to throw on parse failure.
// onUnsupported(unsupportedError): error code to throw on bad schema.
//
// Caller passes error codes that match the public error code set of the
// owning surface (REVIEW_ERROR_CODES.* or QA_ERROR_CODES.*).

export async function readEvalFile(
  instanceRoot,
  rootDir,
  evalId,
  {
    notFoundCode,
    corruptCode,
    unsupportedCode,
    filenameExt = '.json',
  }
) {
  const filePath = evalFilePath(instanceRoot, rootDir, evalId, filenameExt);
  let raw;
  try {
    raw = await readFile(filePath, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const e = new Error(
        `Review/QA record '${evalId}' not found in instance '${instanceRoot}'`
      );
      e.code = notFoundCode;
      e.detail = { evalId, instanceRoot, rootDir };
      throw e;
    }
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const e = new Error(
      `Review/QA file for '${evalId}' is corrupt: ${err.message}`
    );
    e.code = corruptCode;
    e.detail = { evalId, filePath };
    throw e;
  }
  return { parsed, filePath };
}

// ---------------------------------------------------------------------------
// List ids (PO4 listDeliverableIds pattern, adapted).
// ---------------------------------------------------------------------------

export async function listEvalIds(instanceRoot, rootDir, filenameExt = '.json') {
  const dir = evalDirPath(instanceRoot, rootDir);
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const ids = [];
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    if (!ent.name.endsWith(filenameExt)) continue;
    if (ent.name.startsWith('.')) continue; // temp files
    const id = ent.name.slice(0, -filenameExt.length);
    if (isValidEvalId(id)) ids.push(id);
  }
  ids.sort();
  return ids;
}

// ---------------------------------------------------------------------------
// nowStamp (PO1 §19 / PO4 § pattern)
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
