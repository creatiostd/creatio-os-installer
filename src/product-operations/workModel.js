// PO1 — Work Operational Model
// ============================================================================
// PO1 implements the first Product Operations production surface: WORK.
//
// A Work is an operational coordination unit for a concrete piece of work
// undertaken for a Client toward a Need / Objective. PO1 makes Work usable
// through a real Product-side API:
//
//   - createWork(.)
//   - getWork(.)
//   - listWorks(.)
//   - updateWork(.)
//   - transitionWork(.)
//
// PO1 deliberately implements NOTHING ELSE.
//
// WHAT WORK OWNS (per PO0 §7.3, PO0 §25, directive §6):
//   - its own identity
//   - its own operational intent (title, description)
//   - its own Work-local Need
//   - its own Work-local Objective(s)
//   - its own operational status
//   - its own explicit Project / Campaign references (referential only)
//   - timestamps / revision metadata
//
// WHAT WORK DOES NOT OWN (per PO0 §7.6, Foundation §3, directive §6):
//   - canonical Client Context (Foundation §7 / W10)
//   - Evidence (Foundation §13 / W9)
//   - Governance records (Foundation §7 / W10)
//   - Project canonical truth
//   - Campaign canonical truth
//   - Vertical identity
//   - Capability definition
//   - Runtime identity
//   - Deliverable identity
//   - automatic execution trigger
//
// WHAT THIS MODULE MUST NOT DO (per directive §40 + PO0 §26):
//   - import from platform-core/internal/**
//   - import from src/runtime/**
//   - import from src/governance/**
//   - import from src/intake/  (intake execution surface)
//   - import any Vertical execution / install / upgrade / integrity
//     module (the vertical surface is consumed by Foundation only)
//   - import the OpenSquad adapter
//   - call any Vertical execution path
//   - resolve a Vertical
//   - open a Runtime Session
//   - create a Runtime Build
//   - promote a Context-Candidate
//   - mutate managed/<packageId>/
//   - mutate runtime/builds/, runtime/manifests/, runtime/materialized/
//
// Work is a coordination object, not an authority object. Authority
// for Client Context, Evidence, Governance, Vertical, and Runtime
// remains Foundation's.

import { mkdir, readdir, readFile, writeFile, rm, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, sep, isAbsolute } from 'node:path';
import { randomBytes } from 'node:crypto';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// PO1 storage root: under domain/works/ (Client-owned durable
// operational/business state — PO0 §6.12 / §6.13 + directive §7 rule).
// Lazy-created on first Work creation (directive §42 / §43).
export const WORK_STORAGE_DIR = 'domain/works';
export const WORK_FILENAME_EXTENSION = '.json';
export const WORK_SCHEMA_VERSION = 1;

// Closed Work operational state set (directive §15).
// Distinct from Foundation artifact lifecycle (Foundation §16:
// {draft, proposed, approved, archived}) and from process phases
// (PO0 §11: DISCOVER/AUDIT/PROPOSE/DECIDE/MATERIALIZE/REVIEW/LEARN).
export const WORK_STATES = Object.freeze([
  'planned',
  'active',
  'paused',
  'completed',
  'cancelled',
]);

// Terminal states cannot transition further (directive §26). Same-state
// retry on a terminal state is a no-op (idempotent — directive §29).
export const TERMINAL_WORK_STATES = Object.freeze([
  'completed',
  'cancelled',
]);

// Closed transition matrix (directive §26). Terminal states are
// absent from `from` (no outbound transition allowed).
export const WORK_TRANSITIONS = Object.freeze({
  planned:  Object.freeze(['active', 'cancelled']),
  active:   Object.freeze(['paused', 'completed', 'cancelled']),
  paused:   Object.freeze(['active', 'completed', 'cancelled']),
  completed: Object.freeze([]),
  cancelled: Object.freeze([]),
});

// Initial state on creation (directive §22 + §15).
export const WORK_INITIAL_STATE = 'planned';

// Closed error code set (directive §45). No other codes.
export const WORK_ERROR_CODES = Object.freeze({
  WORK_INVALID:            'CREATIO_OS_WORK_INVALID',
  WORK_NOT_FOUND:          'CREATIO_OS_WORK_NOT_FOUND',
  WORK_ALREADY_EXISTS:     'CREATIO_OS_WORK_ALREADY_EXISTS',
  WORK_INVALID_ID:         'CREATIO_OS_WORK_INVALID_ID',
  WORK_INVALID_TRANSITION: 'CREATIO_OS_WORK_INVALID_TRANSITION',
  WORK_IMMUTABLE_FIELD:    'CREATIO_OS_WORK_IMMUTABLE_FIELD',
  WORK_REVISION_CONFLICT:  'CREATIO_OS_WORK_REVISION_CONFLICT',
  WORK_CORRUPT_RECORD:     'CREATIO_OS_WORK_CORRUPT_RECORD',
  WORK_UNSUPPORTED_SCHEMA: 'CREATIO_OS_WORK_UNSUPPORTED_SCHEMA',
});

// Mutable field set (directive §25). Anything not in this set is
// immutable. Treated as a frozen array to keep the contract explicit.
export const WORK_MUTABLE_FIELDS = Object.freeze([
  'title',
  'description',
  'need',
  'objectives',
  'projectRef',
  'campaignRef',
  'status',
]);

// Immutable field set. Identity-bearing fields cannot change after
// creation (directive §25).
export const WORK_IMMUTABLE_FIELDS = Object.freeze([
  'schemaVersion',
  'workId',
  'createdAt',
  'createdRevision',
]);

// ---------------------------------------------------------------------------
// Identity — deriveStableWorkSlug (re-uses clientIdentity discipline)
// ---------------------------------------------------------------------------
//
// Per directive §8: Work ID must be:
//   - stable for the Work lifetime;
//   - independent of title, need, objective, status, runtime;
//   - unique within the Client Instance;
//   - safe for filesystem use if used in paths.
//
// Implementation:
//   - If caller provides an explicit workId, validate it (deterministic
//     kebab-case) and use it. This is the path that enables idempotent
//     create (directive §29) and explicit test fixtures.
//   - Otherwise, auto-derive: <slug-from-title-or-fallback>-<4 hex>.
//     The 4-hex suffix guarantees uniqueness within the instance
//     without using a global UUID framework (no second identity
//     framework — directive §8).
//
// The 4-hex suffix is the same convention used elsewhere in the
// installer; it is NOT a random UUID and is NOT a global id.
// It is local to the Client Instance and is safe for paths.
//
// Both `derived` and `caller-provided` IDs are validated through
// the same regex (a Work ID is a Work ID regardless of origin).

// Work ID regex: kebab-case ASCII, 3-64 chars, segments joined by
// single dashes. Allows the 4-hex suffix on the end.
const WORK_ID_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/;

export function isValidWorkId(workId) {
  if (typeof workId !== 'string') return false;
  if (workId.length < 3 || workId.length > 64) return false;
  return WORK_ID_REGEX.test(workId);
}

// Build a kebab-case slug from a free-text title (or fallback) and
// append a 4-hex suffix to guarantee uniqueness. Local to the
// Client Instance — NOT a global UUID.
function deriveStableWorkSlug(input) {
  const seed = (input == null ? '' : String(input))
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56); // leave room for the suffix and a dash.
  const base = seed || 'work';
  const suffix = randomBytes(2).toString('hex');
  const candidate = `${base}-${suffix}`;
  // isValidWorkId guard: the regex requires lowercase alnum + dashes;
  // the candidate is already in that shape, so this is a hard ceiling.
  return isValidWorkId(candidate) ? candidate : `${base}-0000`;
}

export function deriveStableWorkId({ title } = {}) {
  return deriveStableWorkSlug(title);
}

// ---------------------------------------------------------------------------
// Path safety
// ---------------------------------------------------------------------------
//
// Confinement (directive §31): a Work belongs to exactly one Client
// Instance. No absolute external path, no ./ escape, no cross-instance
// lookup by arbitrary path. We always resolve instanceRoot and the
// candidate file path against it and assert the result is inside the
// root.

function safeJoinInstancePath(instanceRoot, ...parts) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('Work persistence requires an instanceRoot');
    e.code = WORK_ERROR_CODES.WORK_INVALID;
    throw e;
  }
  const root = resolve(instanceRoot);
  const target = resolve(root, ...parts);
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  if (target !== root && !target.startsWith(rootWithSep)) {
    const e = new Error(
      `Work path '${target}' escapes instanceRoot '${root}'`
    );
    e.code = WORK_ERROR_CODES.WORK_INVALID_ID;
    throw e;
  }
  if (isAbsolute(parts[parts.length - 1] || '')) {
    const e = new Error('Work path components must be relative');
    e.code = WORK_ERROR_CODES.WORK_INVALID_ID;
    throw e;
  }
  return target;
}

function workFilePath(instanceRoot, workId) {
  if (!isValidWorkId(workId)) {
    const e = new Error(`Work id '${workId}' is not a valid Work id`);
    e.code = WORK_ERROR_CODES.WORK_INVALID_ID;
    e.detail = { workId };
    throw e;
  }
  return safeJoinInstancePath(instanceRoot, WORK_STORAGE_DIR, `${workId}${WORK_FILENAME_EXTENSION}`);
}

function workDirPath(instanceRoot) {
  return safeJoinInstancePath(instanceRoot, WORK_STORAGE_DIR);
}

// ---------------------------------------------------------------------------
// Schema-level validation
// ---------------------------------------------------------------------------
//
// The persisted shape is JSON. We validate the shape on read and on
// create. We do NOT coerce: invalid data is rejected, never silently
// repaired (directive §20: "Malformed existing Work record must be
// surfaced truthfully.").

const WORK_REQUIRED_FIELDS = Object.freeze([
  'schemaVersion',
  'workId',
  'title',
  'status',
  'createdAt',
  'updatedAt',
  'createdRevision',
  'revision',
]);

function failInvalid(detail) {
  const e = new Error(`Invalid Work: ${detail.reason}`);
  e.code = WORK_ERROR_CODES.WORK_INVALID;
  e.detail = detail;
  return e;
}

function validateWorkShape(work) {
  if (work == null || typeof work !== 'object' || Array.isArray(work)) {
    throw failInvalid({ reason: 'not-an-object' });
  }
  for (const f of WORK_REQUIRED_FIELDS) {
    if (!(f in work)) {
      throw failInvalid({ reason: `missing-required-field:${f}` });
    }
  }
  if (work.schemaVersion !== WORK_SCHEMA_VERSION) {
    const e = new Error(
      `Unsupported Work schemaVersion=${work.schemaVersion} (expected ${WORK_SCHEMA_VERSION})`
    );
    e.code = WORK_ERROR_CODES.WORK_UNSUPPORTED_SCHEMA;
    e.detail = { schemaVersion: work.schemaVersion, expected: WORK_SCHEMA_VERSION };
    throw e;
  }
  if (!isValidWorkId(work.workId)) {
    const e = new Error(`Work record has invalid workId '${work.workId}'`);
    e.code = WORK_ERROR_CODES.WORK_INVALID_ID;
    e.detail = { workId: work.workId };
    throw e;
  }
  if (typeof work.title !== 'string' || work.title.trim() === '') {
    throw failInvalid({ reason: 'empty-title' });
  }
  if (!WORK_STATES.includes(work.status)) {
    throw failInvalid({ reason: `invalid-status:${work.status}` });
  }
  if (typeof work.createdAt !== 'string' || typeof work.updatedAt !== 'string') {
    throw failInvalid({ reason: 'invalid-timestamp' });
  }
  if (!Number.isInteger(work.createdRevision) || work.createdRevision < 1) {
    throw failInvalid({ reason: 'invalid-createdRevision' });
  }
  if (!Number.isInteger(work.revision) || work.revision < 1) {
    throw failInvalid({ reason: 'invalid-revision' });
  }
  // Optional fields: if present, shape must be valid.
  if ('description' in work && work.description != null && typeof work.description !== 'string') {
    throw failInvalid({ reason: 'invalid-description' });
  }
  if ('need' in work && work.need != null && typeof work.need !== 'string') {
    throw failInvalid({ reason: 'invalid-need' });
  }
  if ('objectives' in work) {
    if (!Array.isArray(work.objectives)) {
      throw failInvalid({ reason: 'invalid-objectives:not-an-array' });
    }
    for (const [i, o] of work.objectives.entries()) {
      if (typeof o !== 'string' || o.trim() === '') {
        throw failInvalid({ reason: `invalid-objective:${i}` });
      }
    }
  }
  if ('projectRef' in work && work.projectRef != null && typeof work.projectRef !== 'string') {
    throw failInvalid({ reason: 'invalid-projectRef' });
  }
  if ('campaignRef' in work && work.campaignRef != null && typeof work.campaignRef !== 'string') {
    throw failInvalid({ reason: 'invalid-campaignRef' });
  }
}

// ---------------------------------------------------------------------------
// Atomic write
// ---------------------------------------------------------------------------
//
// Directive §20: "Atomic enough to avoid obviously partial JSON
// records." Standard pattern: write to a sibling temp file in the
// same directory (same filesystem), then rename. We do NOT build a
// transaction engine; we do NOT use locks. The temp file uses the
// workId so that two concurrent writers of the same Work race
// predictably (one wins, the other overwrites the temp file then
// fails or succeeds on rename — see REVISION_CONFLICT semantics).

async function atomicWriteJson(filePath, payload) {
  const dir = resolve(filePath, '..');
  const base = resolve(filePath).split(sep).pop();
  const tempPath = join(dir, `.${base}.tmp.${process.pid}.${Date.now()}`);
  await writeFile(tempPath, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
  await rename(tempPath, filePath);
}

// ---------------------------------------------------------------------------
// Read / write helpers (low-level)
// ---------------------------------------------------------------------------

async function readWorkFile(instanceRoot, workId) {
  const filePath = workFilePath(instanceRoot, workId);
  let raw;
  try {
    raw = await readFile(filePath, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const e = new Error(`Work '${workId}' not found in instance '${instanceRoot}'`);
      e.code = WORK_ERROR_CODES.WORK_NOT_FOUND;
      e.detail = { workId, instanceRoot };
      throw e;
    }
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const e = new Error(
      `Work file for '${workId}' is corrupt: ${err.message}`
    );
    e.code = WORK_ERROR_CODES.WORK_CORRUPT_RECORD;
    e.detail = { workId, filePath };
    throw e;
  }
  validateWorkShape(parsed);
  return parsed;
}

async function ensureWorkDir(instanceRoot) {
  const dir = workDirPath(instanceRoot);
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
}

async function listWorkIds(instanceRoot) {
  const dir = workDirPath(instanceRoot);
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const ids = [];
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    if (!ent.name.endsWith(WORK_FILENAME_EXTENSION)) continue;
    if (ent.name.startsWith('.')) continue; // temp files
    const id = ent.name.slice(0, -WORK_FILENAME_EXTENSION.length);
    if (isValidWorkId(id)) ids.push(id);
  }
  return ids;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

// createWork(input) — directive §22.
//
// Validates required fields, picks or accepts a workId, writes the
// initial record. Initial state is `planned` (WORK_INITIAL_STATE).
// Creates the storage dir lazily on first call.
//
// Caller-supplied workId is required to be deterministic kebab-case
// (per directive §8). If omitted, one is derived from `title`.
//
// Does NOT:
//   - create Project / Campaign / Context / Evidence / Governance
//     records;
//   - install or resolve a Vertical;
//   - materialize anything;
//   - open a Runtime Session.
export async function createWork(instanceRoot, input = {}, { now } = {}) {
  if (instanceRoot == null) {
    const e = new Error('createWork requires an instanceRoot');
    e.code = WORK_ERROR_CODES.WORK_INVALID;
    throw e;
  }
  if (input == null || typeof input !== 'object' || Array.isArray(input)) {
    const e = new Error('createWork requires a non-array object input');
    e.code = WORK_ERROR_CODES.WORK_INVALID;
    throw e;
  }
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    const e = new Error('createWork requires a non-empty title');
    e.code = WORK_ERROR_CODES.WORK_INVALID;
    e.detail = { reason: 'empty-title' };
    throw e;
  }
  // Optional: caller-provided workId. Validated.
  let workId = input.workId;
  if (workId != null) {
    if (!isValidWorkId(workId)) {
      const e = new Error(`createWork: invalid workId '${workId}'`);
      e.code = WORK_ERROR_CODES.WORK_INVALID_ID;
      e.detail = { workId };
      throw e;
    }
  } else {
    workId = deriveStableWorkId({ title: input.title });
  }

  // Idempotency: if a Work with this id already exists, do not
  // silently overwrite. Caller decides what to do (directive §29).
  const filePath = workFilePath(instanceRoot, workId);
  if (existsSync(filePath)) {
    const e = new Error(`Work '${workId}' already exists in instance '${instanceRoot}'`);
    e.code = WORK_ERROR_CODES.WORK_ALREADY_EXISTS;
    e.detail = { workId, filePath };
    throw e;
  }

  // Optional fields: validate shape, omit empties.
  const record = {
    schemaVersion: WORK_SCHEMA_VERSION,
    workId,
    title: input.title.trim(),
    status: WORK_INITIAL_STATE,
    createdAt: nowStamp(now),
    updatedAt: nowStamp(now),
    createdRevision: 1,
    revision: 1,
  };
  if (input.description != null && String(input.description).trim() !== '') {
    record.description = String(input.description);
  }
  if (input.need != null && String(input.need).trim() !== '') {
    record.need = String(input.need);
  }
  if (Array.isArray(input.objectives) && input.objectives.length > 0) {
    record.objectives = input.objectives
      .filter((o) => typeof o === 'string' && o.trim() !== '')
      .map((o) => o.trim());
  }
  if (input.projectRef != null && String(input.projectRef).trim() !== '') {
    record.projectRef = String(input.projectRef);
  }
  if (input.campaignRef != null && String(input.campaignRef).trim() !== '') {
    record.campaignRef = String(input.campaignRef);
  }

  validateWorkShape(record);
  await ensureWorkDir(instanceRoot);
  await atomicWriteJson(filePath, record);
  return record;
}

// getWork(instanceRoot, workId) — directive §23.
export async function getWork(instanceRoot, workId) {
  return readWorkFile(instanceRoot, workId);
}

// listWorks(instanceRoot, opts?) — directive §24.
// Deterministic sort: createdAt ASC, then workId ASC.
export async function listWorks(instanceRoot, opts = {}) {
  const ids = await listWorkIds(instanceRoot);
  const records = [];
  for (const id of ids) {
    try {
      records.push(await readWorkFile(instanceRoot, id));
    } catch (err) {
      if (err && err.code === WORK_ERROR_CODES.WORK_CORRUPT_RECORD) {
        // Surface the corruption (directive §20 + §46.AO). We do
        // NOT skip silently.
        throw err;
      }
      throw err;
    }
  }
  records.sort((a, b) => {
    if (a.createdAt !== b.createdAt) {
      return a.createdAt < b.createdAt ? -1 : 1;
    }
    return a.workId < b.workId ? -1 : a.workId > b.workId ? 1 : 0;
  });

  // Optional simple filters (directive §24: status / projectRef /
  // campaignRef only — no query DSL).
  const filters = opts.filters || {};
  const filtered = records.filter((r) => {
    if (filters.status && r.status !== filters.status) return false;
    if (filters.projectRef != null && r.projectRef !== filters.projectRef) return false;
    if (filters.campaignRef != null && r.campaignRef !== filters.campaignRef) return false;
    return true;
  });
  return filtered;
}

// updateWork(instanceRoot, workId, patch, opts) — directive §25.
//
// Mutates only fields in WORK_MUTABLE_FIELDS. Requires expectedRevision
// for optimistic concurrency (directive §30). Increments revision.
// Reject patch attempts that touch immutable fields.
export async function updateWork(instanceRoot, workId, patch = {}, { now, expectedRevision } = {}) {
  if (patch == null || typeof patch !== 'object' || Array.isArray(patch)) {
    const e = new Error('updateWork requires a non-array object patch');
    e.code = WORK_ERROR_CODES.WORK_INVALID;
    throw e;
  }
  const current = await readWorkFile(instanceRoot, workId);

  if (expectedRevision != null) {
    if (current.revision !== expectedRevision) {
      const e = new Error(
        `Revision conflict for Work '${workId}': expected ${expectedRevision}, found ${current.revision}`
      );
      e.code = WORK_ERROR_CODES.WORK_REVISION_CONFLICT;
      e.detail = { workId, expectedRevision, currentRevision: current.revision };
      throw e;
    }
  }

  // Reject any attempt to mutate an immutable field.
  for (const k of Object.keys(patch)) {
    if (WORK_IMMUTABLE_FIELDS.includes(k)) {
      const e = new Error(`Field '${k}' is immutable and cannot be changed`);
      e.code = WORK_ERROR_CODES.WORK_IMMUTABLE_FIELD;
      e.detail = { workId, field: k };
      throw e;
    }
    if (!WORK_MUTABLE_FIELDS.includes(k)) {
      const e = new Error(`Field '${k}' is not a known mutable Work field`);
      e.code = WORK_ERROR_CODES.WORK_INVALID;
      e.detail = { workId, field: k };
      throw e;
    }
  }

  // Terminal states are read-only (no patch can move them out).
  if (TERMINAL_WORK_STATES.includes(current.status)) {
    const e = new Error(
      `Work '${workId}' is in terminal state '${current.status}' and cannot be updated`
    );
    e.code = WORK_ERROR_CODES.WORK_INVALID_TRANSITION;
    e.detail = { workId, from: current.status };
    throw e;
  }

  // Status changes must go through transitionWork (directive §26).
  // updateWork is for non-status patches only. If the caller wants
  // to change status, they call transitionWork.
  if ('status' in patch && patch.status !== current.status) {
    const e = new Error(
      `Use transitionWork to change Work status from '${current.status}' to '${patch.status}'`
    );
    e.code = WORK_ERROR_CODES.WORK_INVALID_TRANSITION;
    e.detail = { workId, from: current.status, to: patch.status };
    throw e;
  }

  const next = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (k === 'objectives') {
      if (!Array.isArray(v)) {
        const e = new Error('objectives must be an array of strings');
        e.code = WORK_ERROR_CODES.WORK_INVALID;
        e.detail = { workId, field: k };
        throw e;
      }
      next.objectives = v
        .filter((o) => typeof o === 'string' && o.trim() !== '')
        .map((o) => o.trim());
      if (next.objectives.length === 0) delete next.objectives;
      continue;
    }
    if (typeof v === 'string') {
      if (v.trim() === '') {
        // Empty string clears the optional field.
        delete next[k];
        continue;
      }
      next[k] = v.trim();
      continue;
    }
    next[k] = v;
  }
  next.updatedAt = nowStamp(now);
  next.revision = current.revision + 1;

  validateWorkShape(next);
  const filePath = workFilePath(instanceRoot, workId);
  await atomicWriteJson(filePath, next);
  return next;
}

// transitionWork(instanceRoot, workId, targetStatus, opts) — directive §26.
//
// Applies the closed transition matrix. Terminal states are
// terminal — same-state retry is an idempotent no-op; any other
// attempt is rejected.
export async function transitionWork(instanceRoot, workId, targetStatus, { now } = {}) {
  if (!WORK_STATES.includes(targetStatus)) {
    const e = new Error(`Unknown target status '${targetStatus}'`);
    e.code = WORK_ERROR_CODES.WORK_INVALID;
    e.detail = { targetStatus };
    throw e;
  }
  const current = await readWorkFile(instanceRoot, workId);

  // Idempotent same-state retry (directive §29).
  if (current.status === targetStatus) {
    return current;
  }

  const allowed = WORK_TRANSITIONS[current.status] || [];
  if (!allowed.includes(targetStatus)) {
    const e = new Error(
      `Invalid Work transition '${current.status}' -> '${targetStatus}' for Work '${workId}'`
    );
    e.code = WORK_ERROR_CODES.WORK_INVALID_TRANSITION;
    e.detail = {
      workId,
      from: current.status,
      to: targetStatus,
      allowedFromCurrent: allowed,
      terminal: TERMINAL_WORK_STATES.includes(current.status),
    };
    throw e;
  }

  const next = {
    ...current,
    status: targetStatus,
    updatedAt: nowStamp(now),
    revision: current.revision + 1,
  };
  validateWorkShape(next);
  const filePath = workFilePath(instanceRoot, workId);
  await atomicWriteJson(filePath, next);
  return next;
}

// _internal: not part of the public API. Exposed only for tests and
// for the "lazy create on first work" pattern. NO deletion API in PO1
// (directive §28: no hard delete).
export async function _removeWorkFileForTest(instanceRoot, workId) {
  const filePath = workFilePath(instanceRoot, workId);
  try {
    await rm(filePath, { force: true });
  } catch {
    // idempotent
  }
}

// ---------------------------------------------------------------------------
// Timestamp helper (test-injectable; directive §19)
// ---------------------------------------------------------------------------

function nowStamp(now) {
  if (typeof now === 'function') {
    const value = now();
    if (typeof value !== 'string' || value === '') {
      throw new Error('createWork: now() must return a non-empty string');
    }
    return value;
  }
  // Default: ISO-8601 with millisecond precision, UTC, Z-suffixed.
  // This is a stable, sortable, parseable timestamp.
  return new Date().toISOString();
}
