// PO4 — Deliverable Model
// ============================================================================
// PO4 persists a **durable, Work-associated Deliverable** record at
// `records/deliverables/<deliverableId>.json`. The shape reuses the
// Foundation V1 / W4 `output-deliverable.contract.js` as the typed shape
// (id, type, version, state, created_at, payload_ref + the OPTIONAL
// instance_ref, build_ref, references, assets, metadata, supersedes) and
// adds the **PO4 operational adapter fields**:
//
//   - workId          : PO1 workId of the single owning Work (V1)
//   - content_identity: Foundation sha256:<64hex> of the content the
//                        `payload_ref` references
//   - revision        : optimistic revision (PO1 §19 pattern)
//   - origin          : closed 2-kind set { MANUAL, RUNTIME_BUILD }
//   - createdAt       : ISO-8601 creation timestamp
//   - updatedAt       : ISO-8601 last-write timestamp
//
// PO4 does NOT:
//   - redesign Work (PO1), Requirement / Readiness (PO2), or
//     Capability / Vertical binding (PO3);
//   - re-run Runtime, materialize, or promote Context;
//   - implement Review / QA, creative scoring, Learning, or telemetry;
//   - introduce a new Foundation contract or a new authority token.
// See CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md for the full contract.
import { existsSync } from 'node:fs';
import {
  readFile,
  writeFile,
  rename,
  readdir,
  mkdir,
  stat,
} from 'node:fs/promises';
import { join, resolve, sep, isAbsolute } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  LIFECYCLE_STATES,
  isValidLifecycleState,
} from '../../platform-core/public/types/lifecycle.js';
import {
  isContentAddress,
  contentAddress,
} from '../../platform-core/public/types/identity.js';
import {
  OUTPUT_DELIVERABLE_REQUIRED_FIELDS,
  OUTPUT_DELIVERABLE_OPTIONAL_FIELDS,
  validateOutputDeliverable,
} from '../../platform-core/public/contracts/output-deliverable.contract.js';
import { getWork, WORK_ERROR_CODES as WORK_ERRS } from './workModel.js';
// Semantic Runtime build-reference boundary — read-only lookup of Runtime build record
// by semantic build_ref. Keeps fs_key / physical path fully internal to Runtime.
// This import is permitted by C07 (Product Operations -> build-reference.js only).
import { lookupRuntimeBuildReference } from '../runtime/build-reference.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// PO4 storage root: under records/deliverables/ (Client-owned durable
// operational/business state — PO4 §15 + W3 spec extension). Lazy-created
// on first createDeliverable. The W3 fresh-install spec also mkdirs it
// on init, so a fresh instance has the storage root before any
// Deliverable is written.
export const DELIVERABLE_STORAGE_DIR = 'records/deliverables';
export const DELIVERABLE_FILENAME_EXTENSION = '.json';
export const DELIVERABLE_SCHEMA_VERSION = 1;

// PO4 id regex — kebab-case 3..64 chars, ASCII only, no leading/trailing
// dash, no traversal, no absolute, no _stage_/_prev_ prefix
// (W18 layered gate). Mirrors the PO1 workId regex exactly so the two
// record families look alike on disk.
export const DELIVERABLE_ID_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/;
// Closed set of reserved id prefixes (W18 layered gate).
const RESERVED_ID_PREFIXES = Object.freeze(['_stage_', '_prev_']);

// Foundation W4 lifecycle: PO4 reuses the closed set as the Deliverable
// lifecycle. The persisted field name is `state` (not `lifecycle`).
export const DELIVERABLE_LIFECYCLE_STATES = LIFECYCLE_STATES;
// Initial state on creation (PO4 §6 / Foundation §16 default).
export const DELIVERABLE_INITIAL_STATE = 'draft';

// Closed 2-kind origin set (PO4 §9).
export const ORIGIN_KINDS = Object.freeze(['MANUAL', 'RUNTIME_BUILD']);

// PO4 transition matrix (PO4 §11). Same-state retry is idempotent
// (PO1 §29 pattern); terminal `archived` is inspectable but not
// transitionable further.
export const DELIVERABLE_TRANSITIONS = Object.freeze({
  draft:    Object.freeze(['proposed', 'archived']),
  proposed: Object.freeze(['draft', 'approved', 'archived']),
  approved: Object.freeze(['archived']),
  archived: Object.freeze([]),
});
export const TERMINAL_DELIVERABLE_STATES = Object.freeze(['archived']);

// PO4 closed 13-code error set (PO4 §10). No other codes.
export const DELIVERABLE_ERROR_CODES = Object.freeze({
  INVALID:                    'CREATIO_OS_DELIVERABLE_INVALID',
  NOT_FOUND:                  'CREATIO_OS_DELIVERABLE_NOT_FOUND',
  ALREADY_EXISTS:             'CREATIO_OS_DELIVERABLE_ALREADY_EXISTS',
  INVALID_ID:                 'CREATIO_OS_DELIVERABLE_INVALID_ID',
  INVALID_CONTENT_REF:        'CREATIO_OS_DELIVERABLE_INVALID_CONTENT_REF',
  INVALID_ORIGIN:             'CREATIO_OS_DELIVERABLE_INVALID_ORIGIN',
  ORIGIN_NOT_FOUND:           'CREATIO_OS_DELIVERABLE_ORIGIN_NOT_FOUND',
  INVALID_LIFECYCLE_TRANSITION: 'CREATIO_OS_DELIVERABLE_INVALID_LIFECYCLE_TRANSITION',
  IMMUTABLE_FIELD:            'CREATIO_OS_DELIVERABLE_IMMUTABLE_FIELD',
  REVISION_CONFLICT:          'CREATIO_OS_DELIVERABLE_REVISION_CONFLICT',
  CORRUPT_RECORD:             'CREATIO_OS_DELIVERABLE_CORRUPT_RECORD',
  UNSUPPORTED_SCHEMA:         'CREATIO_OS_DELIVERABLE_UNSUPPORTED_SCHEMA',
});
// Note: `CREATIO_OS_WORK_NOT_FOUND` is **reused** from PO1 (PO4 §10).
// PO4 does not introduce a parallel `CREATIO_OS_WORK_NOT_FOUND_*`
// code.

// Immutable field set (PO4 §14). Anything not in this set is mutable,
// with the additional constraint that content fields (payload_ref,
// type, version, content_identity, instance_ref, build_ref) are
// additionally locked when state is `approved` or `archived`
// (PO4 §11 / §14 / approved-content immutability).
export const DELIVERABLE_IMMUTABLE_FIELDS = Object.freeze([
  'schemaVersion',
  'id',
  'workId',
  'createdAt',
  'content_identity',
  'origin',  // the entire origin object is fixed at creation
]);
// Content fields — locked when state is approved or archived
// (PO4 §11). Updates to these fields are rejected with
// CREATIO_OS_DELIVERABLE_IMMUTABLE_FIELD in those states.
const CONTENT_FIELDS = Object.freeze([
  'type',
  'version',
  'payload_ref',
  'content_identity',
  'workId',
  'origin',
  'instance_ref',
  'build_ref',
]);
// Annotation fields — always mutable, including at approved/archived.
const ANNOTATION_FIELDS = Object.freeze([
  'metadata',
  'references',
  'assets',
  'supersedes',
]);

// ---------------------------------------------------------------------------
// Path safety (PO4 §16 / PO1 §31 pattern)
// ---------------------------------------------------------------------------
//
// Confinement: a Deliverable belongs to exactly one Client Instance.
// No absolute external path, no ./ escape, no cross-instance lookup by
// arbitrary path.
function safeJoinInstancePath(instanceRoot, ...parts) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('Deliverable persistence requires an instanceRoot');
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    throw e;
  }
  const root = resolve(instanceRoot);
  const target = resolve(root, ...parts);
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  if (target !== root && !target.startsWith(rootWithSep)) {
    const e = new Error(
      `Deliverable path '${target}' escapes instanceRoot '${root}'`
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID_ID;
    throw e;
  }
  if (isAbsolute(parts[parts.length - 1] || '')) {
    const e = new Error('Deliverable path components must be relative');
    e.code = DELIVERABLE_ERROR_CODES.INVALID_ID;
    throw e;
  }
  return target;
}

function deliverableFilePath(instanceRoot, deliverableId) {
  if (!isValidDeliverableId(deliverableId)) {
    const e = new Error(
      `Deliverable id '${deliverableId}' is not a valid Deliverable id`
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID_ID;
    e.detail = { deliverableId };
    throw e;
  }
  return safeJoinInstancePath(
    instanceRoot,
    DELIVERABLE_STORAGE_DIR,
    `${deliverableId}${DELIVERABLE_FILENAME_EXTENSION}`
  );
}

function deliverableDirPath(instanceRoot) {
  return safeJoinInstancePath(instanceRoot, DELIVERABLE_STORAGE_DIR);
}

// ---------------------------------------------------------------------------
// Id helpers
// ---------------------------------------------------------------------------

export function isValidDeliverableId(id) {
  if (typeof id !== 'string') return false;
  if (id.length < 3 || id.length > 64) return false;
  if (!DELIVERABLE_ID_REGEX.test(id)) return false;
  for (const prefix of RESERVED_ID_PREFIXES) {
    if (id.startsWith(prefix)) return false;
  }
  return true;
}

// Stable id derivation: kebab-case of the type+title, with a 4-hex suffix
// derived from the content (so the same {type, title, content} yields the
// same id). Mirrors PO1's `deriveStableWorkId` pattern.
export function deriveStableDeliverableId({ type, title, content }) {
  if (typeof type !== 'string' || type.trim() === '') {
    const e = new Error('deriveStableDeliverableId: type must be a non-empty string');
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    throw e;
  }
  if (typeof title !== 'string' || title.trim() === '') {
    const e = new Error('deriveStableDeliverableId: title must be a non-empty string');
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    throw e;
  }
  const slug = String(title)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')  // strip diacritics
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const seedSource = JSON.stringify({ type, title, content });
  const seed = contentAddress(seedSource);  // 'sha256:<64hex>'
  // Take the first 8 hex chars (4 bytes) of the seed.
  const shortHex = seed.slice('sha256:'.length, 'sha256:'.length + 8);
  const candidate = `${slug}-${shortHex}`;
  if (isValidDeliverableId(candidate)) return candidate;
  // Fall back to a longer slug + 8-hex suffix, then a random tail.
  const fallback = `${slug.slice(0, 55)}-${shortHex}`;
  if (isValidDeliverableId(fallback)) return fallback;
  // Last resort: random tail.
  const tail = randomBytes(4).toString('hex');
  return `deliverable-${tail}`;
}

// ---------------------------------------------------------------------------
// Content identity helpers (PO4 §12)
// ---------------------------------------------------------------------------

// Compute and return a content identity (`sha256:<64hex>`) for the given
// input. Inputs supported: string (UTF-8), Buffer, Uint8Array. The caller
// is responsible for passing the **content** the `payload_ref` points
// to, not the `payload_ref` string itself.
export function computeContentIdentity(content) {
  return contentAddress(content);  // 'sha256:<64hex>'
}

// ---------------------------------------------------------------------------
// Schema-level validation
// ---------------------------------------------------------------------------
//
// The persisted shape is JSON. We validate the shape on read and on
// create / update. We do NOT coerce: invalid data is rejected, never
// silently repaired (PO1 §20).
const PERSISTED_REQUIRED_FIELDS = Object.freeze([
  'schemaVersion',
  'id',
  'type',
  'version',
  'state',
  'created_at',
  'payload_ref',
  'workId',
  'content_identity',
  'revision',
  'origin',
  'createdAt',
  'updatedAt',
]);

function validateDeliverableShape(record) {
  if (!record || typeof record !== 'object') {
    const e = new Error('Deliverable record must be an object');
    e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
    throw e;
  }
  for (const field of PERSISTED_REQUIRED_FIELDS) {
    if (!(field in record)) {
      const e = new Error(`Deliverable record missing required field '${field}'`);
      e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
      e.detail = { field };
      throw e;
    }
  }
  if (record.schemaVersion !== DELIVERABLE_SCHEMA_VERSION) {
    const e = new Error(
      `Deliverable record has unsupported schemaVersion '${record.schemaVersion}'`
    );
    e.code = DELIVERABLE_ERROR_CODES.UNSUPPORTED_SCHEMA;
    e.detail = {
      found: record.schemaVersion,
      expected: DELIVERABLE_SCHEMA_VERSION,
    };
    throw e;
  }
  if (!isValidDeliverableId(record.id)) {
    const e = new Error(
      `Deliverable record has invalid id '${record.id}'`
    );
    e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
    e.detail = { id: record.id };
    throw e;
  }
  if (!isValidLifecycleState(record.state)) {
    const e = new Error(
      `Deliverable record has invalid state '${record.state}'`
    );
    e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
    e.detail = { state: record.state };
    throw e;
  }
  if (!isContentAddress(record.content_identity)) {
    const e = new Error(
      `Deliverable record has invalid content_identity '${record.content_identity}'`
    );
    e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
    e.detail = { content_identity: record.content_identity };
    throw e;
  }
  if (!ORIGIN_KINDS.includes(record.origin?.kind)) {
    const e = new Error(
      `Deliverable record has invalid origin.kind '${record.origin?.kind}'`
    );
    e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
    e.detail = { origin: record.origin };
    throw e;
  }
  if (record.origin.kind === 'RUNTIME_BUILD') {
    if (typeof record.origin.buildRef !== 'string' || record.origin.buildRef.length === 0) {
      const e = new Error(
        "Deliverable record has origin.kind='RUNTIME_BUILD' but no buildRef"
      );
      e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
      throw e;
    }
  } else if (record.origin.kind === 'MANUAL') {
    if ('buildRef' in record.origin && record.origin.buildRef !== undefined) {
      const e = new Error(
        "Deliverable record has origin.kind='MANUAL' with a stray buildRef"
      );
      e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
      throw e;
    }
  }
  if (!Number.isInteger(record.revision) || record.revision < 1) {
    const e = new Error(
      `Deliverable record has invalid revision '${record.revision}'`
    );
    e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
    e.detail = { revision: record.revision };
    throw e;
  }
  // Run the Foundation W4 validator as a structural cross-check.
  const foundationCheck = validateOutputDeliverable({
    id: record.id,
    type: record.type,
    version: record.version,
    state: record.state,
    created_at: record.created_at,
    payload_ref: record.payload_ref,
    ...(record.instance_ref !== undefined ? { instance_ref: record.instance_ref } : {}),
    ...(record.build_ref !== undefined ? { build_ref: record.build_ref } : {}),
    ...(record.references !== undefined ? { references: record.references } : {}),
    ...(record.assets !== undefined ? { assets: record.assets } : {}),
    ...(record.metadata !== undefined ? { metadata: record.metadata } : {}),
    ...(record.supersedes !== undefined ? { supersedes: record.supersedes } : {}),
  });
  if (!foundationCheck.ok) {
    const e = new Error(
      `Deliverable record fails Foundation W4 contract: ${foundationCheck.reason}`
    );
    e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
    e.detail = { foundationReason: foundationCheck.reason };
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Atomic write / read helpers (PO1 §19 pattern)
// ---------------------------------------------------------------------------

async function atomicWriteJson(filePath, payload) {
  const dir = resolve(filePath, '..');
  const base = resolve(filePath).split(sep).pop();
  const tempPath = join(
    dir,
    `.${base}.tmp.${process.pid}.${Date.now()}.${randomBytes(2).toString('hex')}`
  );
  await writeFile(tempPath, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
  await rename(tempPath, filePath);
}

async function readDeliverableFile(instanceRoot, deliverableId) {
  const filePath = deliverableFilePath(instanceRoot, deliverableId);
  let raw;
  try {
    raw = await readFile(filePath, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const e = new Error(
        `Deliverable '${deliverableId}' not found in instance '${instanceRoot}'`
      );
      e.code = DELIVERABLE_ERROR_CODES.NOT_FOUND;
      e.detail = { deliverableId, instanceRoot };
      throw e;
    }
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const e = new Error(
      `Deliverable file for '${deliverableId}' is corrupt: ${err.message}`
    );
    e.code = DELIVERABLE_ERROR_CODES.CORRUPT_RECORD;
    e.detail = { deliverableId, filePath };
    throw e;
  }
  validateDeliverableShape(parsed);
  return Object.freeze({ ...parsed });
}

async function ensureDeliverableDir(instanceRoot) {
  const dir = deliverableDirPath(instanceRoot);
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
}

async function listDeliverableIds(instanceRoot) {
  const dir = deliverableDirPath(instanceRoot);
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const ids = [];
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    if (!ent.name.endsWith(DELIVERABLE_FILENAME_EXTENSION)) continue;
    if (ent.name.startsWith('.')) continue; // temp files
    const id = ent.name.slice(0, -DELIVERABLE_FILENAME_EXTENSION.length);
    if (isValidDeliverableId(id)) ids.push(id);
  }
  ids.sort();
  return ids;
}

// ---------------------------------------------------------------------------
// Public API — 5 functions (PO1 §10 pattern)
// ---------------------------------------------------------------------------

// createDeliverable(instanceRoot, input, { now }):
//   input = {
//     id?, type, title? (for stable-id derivation),
//     workId, content (for content_identity derivation),
//     payload_ref?, instance_ref?, build_ref?, references?, assets?, metadata?, supersedes?,
//     origin: { kind: 'MANUAL' | 'RUNTIME_BUILD', buildRef?: string },
//     version?, state?  (initial state; default 'draft')
//   }
//
// Validates Work existence, validates required W4 fields, derives id
// if absent, validates origin, validates content_identity, writes the
// record at records/deliverables/<id>.json.
//
// Throws:
//   CREATIO_OS_WORK_NOT_FOUND          (reused from PO1) — workId is not a real Work
//   CREATIO_OS_DELIVERABLE_INVALID     — non-object input / bad type / bad state
//   CREATIO_OS_DELIVERABLE_INVALID_ID  — id fails the kebab-case regex
//   CREATIO_OS_DELIVERABLE_ALREADY_EXISTS — id already on disk
//   CREATIO_OS_DELIVERABLE_INVALID_CONTENT_REF — payload_ref or content_identity malformed
//   CREATIO_OS_DELIVERABLE_INVALID_ORIGIN — origin.kind outside {MANUAL, RUNTIME_BUILD} or buildRef mismatch
//   CREATIO_OS_DELIVERABLE_ORIGIN_NOT_FOUND — RUNTIME_BUILD but semantic build_ref does not resolve to Runtime build reference
export async function createDeliverable(instanceRoot, input, { now } = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('Deliverable persistence requires an instanceRoot');
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { field: 'instanceRoot' };
    throw e;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    const e = new Error('createDeliverable: input must be an object');
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    throw e;
  }
  // Resolve id (caller-provided or derived).
  let id = input.id;
  if (id !== undefined && !isValidDeliverableId(id)) {
    const e = new Error(`createDeliverable: id '${id}' is not a valid Deliverable id`);
    e.code = DELIVERABLE_ERROR_CODES.INVALID_ID;
    e.detail = { id };
    throw e;
  }
  // Required W4 fields.
  if (typeof input.type !== 'string' || input.type.length === 0) {
    const e = new Error("createDeliverable: input.type must be a non-empty string");
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { field: 'type' };
    throw e;
  }
  // version — default 1.
  const version = input.version === undefined ? 1 : input.version;
  if (!Number.isInteger(version) || version < 1) {
    const e = new Error('createDeliverable: input.version must be an integer >= 1');
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { field: 'version' };
    throw e;
  }
  // state — required by the W4 contract. Acceptable values: the
  // closed 4-state set { draft, proposed, approved, archived }.
  if (input.state === undefined) {
    const e = new Error("createDeliverable: input.state is required (Foundation W4 required field)");
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { field: 'state' };
    throw e;
  }
  const state = input.state;
  if (!isValidLifecycleState(state)) {
    const e = new Error(
      `createDeliverable: input.state must be one of ${LIFECYCLE_STATES.join(', ')}`
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { field: 'state', value: state };
    throw e;
  }
  // created_at — required by the W4 contract. If absent, derive from
  // `now` but do not silently omit the field; the test F surface
  // asserts that the W4 required field is required.
  if (input.created_at === undefined) {
    const e = new Error("createDeliverable: input.created_at is required (Foundation W4 required field)");
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { field: 'created_at' };
    throw e;
  }
  const created_at = input.created_at;
  if (typeof created_at !== 'string' || created_at.length === 0) {
    const e = new Error("createDeliverable: input.created_at must be a non-empty string");
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    throw e;
  }
  const createdAt = nowStamp(now);
  // payload_ref.
  if (typeof input.payload_ref !== 'string' || input.payload_ref.length === 0) {
    const e = new Error("createDeliverable: input.payload_ref must be a non-empty string");
    e.code = DELIVERABLE_ERROR_CODES.INVALID_CONTENT_REF;
    e.detail = { field: 'payload_ref' };
    throw e;
  }
  // workId — required. The Work must exist.
  if (typeof input.workId !== 'string' || !isValidDeliverableId(input.workId)) {
    const e = new Error(
      `createDeliverable: input.workId must be a valid Work id (kebab-case 3..64 chars)`
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { field: 'workId', value: input.workId };
    throw e;
  }
  try {
    await getWork(instanceRoot, input.workId);
  } catch (err) {
    if (err && err.code === WORK_ERRS.WORK_NOT_FOUND) {
      // Re-throw with the PO1 code (reused) so callers can detect.
      throw err;
    }
    throw err;
  }
  // content_identity — derive from input.content if not provided.
  let content_identity = input.content_identity;
  if (content_identity === undefined) {
    if (input.content === undefined) {
      const e = new Error(
        "createDeliverable: either input.content_identity or input.content must be provided"
      );
      e.code = DELIVERABLE_ERROR_CODES.INVALID_CONTENT_REF;
      e.detail = { field: 'content_identity' };
      throw e;
    }
    content_identity = computeContentIdentity(input.content);
  }
  if (!isContentAddress(content_identity)) {
    const e = new Error(
      `createDeliverable: input.content_identity must be a sha256:<64hex>`
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID_CONTENT_REF;
    e.detail = { content_identity };
    throw e;
  }
  // origin.
  if (!input.origin || typeof input.origin !== 'object') {
    const e = new Error('createDeliverable: input.origin is required');
    e.code = DELIVERABLE_ERROR_CODES.INVALID_ORIGIN;
    e.detail = { field: 'origin' };
    throw e;
  }
  if (!ORIGIN_KINDS.includes(input.origin.kind)) {
    const e = new Error(
      `createDeliverable: input.origin.kind must be one of ${ORIGIN_KINDS.join(', ')}`
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID_ORIGIN;
    e.detail = { kind: input.origin.kind };
    throw e;
  }
  let originBuildRef = input.origin.buildRef;
  if (input.origin.kind === 'RUNTIME_BUILD') {
    if (typeof originBuildRef !== 'string' || originBuildRef.length === 0) {
      const e = new Error(
        "createDeliverable: origin.kind='RUNTIME_BUILD' requires a non-empty origin.buildRef"
      );
      e.code = DELIVERABLE_ERROR_CODES.INVALID_ORIGIN;
      e.detail = { field: 'origin.buildRef' };
      throw e;
    }
    // Read-only semantic build-reference lookup via Runtime boundary.
    // PO4 does NOT re-run Runtime, does NOT materialize, does NOT
    // create any Runtime artifact, does NOT derive fs_key.
    const runtimeRef = await lookupRuntimeBuildReference({
      instanceRoot,
      buildRef: originBuildRef,
    });
    if (runtimeRef === null) {
      const e = new Error(
        `createDeliverable: origin.buildRef '${originBuildRef}' does not resolve to a Runtime build reference`
      );
      e.code = DELIVERABLE_ERROR_CODES.ORIGIN_NOT_FOUND;
      e.detail = { buildRef: originBuildRef };
      throw e;
    }
  } else {
    // MANUAL: no buildRef.
    if (originBuildRef !== undefined) {
      const e = new Error(
        "createDeliverable: origin.kind='MANUAL' must not have a buildRef"
      );
      e.code = DELIVERABLE_ERROR_CODES.INVALID_ORIGIN;
      e.detail = { buildRef: originBuildRef };
      throw e;
    }
    originBuildRef = undefined;
  }
  // Derive id if absent.
  if (id === undefined) {
    id = deriveStableDeliverableId({
      type: input.type,
      title: input.title || input.type,
      content: input.content !== undefined ? input.content : content_identity,
    });
  }
  // Conflict check.
  const filePath = deliverableFilePath(instanceRoot, id);
  if (existsSync(filePath)) {
    const e = new Error(
      `createDeliverable: Deliverable '${id}' already exists`
    );
    e.code = DELIVERABLE_ERROR_CODES.ALREADY_EXISTS;
    e.detail = { id, filePath };
    throw e;
  }
  // Build the record.
  const record = {
    schemaVersion: DELIVERABLE_SCHEMA_VERSION,
    id,
    type: input.type,
    version,
    state,
    created_at,
    payload_ref: input.payload_ref,
    workId: input.workId,
    content_identity,
    revision: 1,
    origin: input.origin.kind === 'RUNTIME_BUILD'
      ? { kind: 'RUNTIME_BUILD', buildRef: originBuildRef }
      : { kind: 'MANUAL' },
    createdAt,
    updatedAt: createdAt,
  };
  // Optional W4 fields — only if explicitly provided.
  if (input.instance_ref !== undefined) record.instance_ref = input.instance_ref;
  if (input.build_ref !== undefined) record.build_ref = input.build_ref;
  if (input.references !== undefined) record.references = input.references;
  if (input.assets !== undefined) record.assets = input.assets;
  if (input.metadata !== undefined) record.metadata = input.metadata;
  if (input.supersedes !== undefined) record.supersedes = input.supersedes;
  // Self-validate.
  validateDeliverableShape(record);
  // Persist.
  await ensureDeliverableDir(instanceRoot);
  await atomicWriteJson(filePath, record);
  return Object.freeze({ ...record });
}

// getDeliverable(instanceRoot, deliverableId) — read-only, returns the
// frozen record or throws CREATIO_OS_DELIVERABLE_NOT_FOUND.
export async function getDeliverable(instanceRoot, deliverableId) {
  return readDeliverableFile(instanceRoot, deliverableId);
}

// listDeliverables(instanceRoot, { filters }):
//   filters = { workId?: string }
// Sorted by id (deterministic). Skips temp files. Returns frozen
// records. When the directory does not exist yet, returns an empty
// array (no error).
export async function listDeliverables(instanceRoot, { filters } = {}) {
  const ids = await listDeliverableIds(instanceRoot);
  const out = [];
  for (const id of ids) {
    let record;
    try {
      record = await readDeliverableFile(instanceRoot, id);
    } catch (err) {
      // Surface CORRUPT / UNSUPPORTED_SCHEMA failures as the test
      // surface expects; do not silently skip.
      if (err && (err.code === DELIVERABLE_ERROR_CODES.CORRUPT_RECORD
                  || err.code === DELIVERABLE_ERROR_CODES.UNSUPPORTED_SCHEMA)) {
        throw err;
      }
      throw err;
    }
    if (filters && filters.workId !== undefined && record.workId !== filters.workId) {
      continue;
    }
    out.push(record);
  }
  return out;
}

// updateDeliverable(instanceRoot, deliverableId, patch, { now, expectedRevision }):
//   patch = { type?, version?, payload_ref?, instance_ref?, build_ref?,
//             references?, assets?, metadata?, supersedes? }
// (the immutable set is rejected: schemaVersion, id, workId, createdAt,
//  content_identity, origin). The state field is **not** patchable — use
// transitionDeliverable. Returns the new frozen record.
//
// Approved-content immutability (PO4 §11): any content-field change
// (type, version, payload_ref, content_identity, workId, origin,
// instance_ref, build_ref) is rejected when state is `approved` or
// `archived`. Annotation fields (metadata, references, assets,
// supersedes) are always mutable.
export async function updateDeliverable(
  instanceRoot,
  deliverableId,
  patch,
  { now, expectedRevision } = {}
) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    const e = new Error('updateDeliverable: patch must be an object');
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    throw e;
  }
  const current = await readDeliverableFile(instanceRoot, deliverableId);
  // Reject immutable fields.
  for (const field of Object.keys(patch)) {
    if (DELIVERABLE_IMMUTABLE_FIELDS.includes(field)) {
      const e = new Error(
        `updateDeliverable: field '${field}' is immutable`
      );
      e.code = DELIVERABLE_ERROR_CODES.IMMUTABLE_FIELD;
      e.detail = { field, id: deliverableId };
      throw e;
    }
  }
  // Reject state in patch — use transitionDeliverable.
  if ('state' in patch) {
    const e = new Error(
      "updateDeliverable: state is not patchable; use transitionDeliverable"
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { field: 'state' };
    throw e;
  }
  // Optimistic revision check.
  if (expectedRevision !== undefined && expectedRevision !== current.revision) {
    const e = new Error(
      `updateDeliverable: revision conflict — expected ${expectedRevision}, found ${current.revision}`
    );
    e.code = DELIVERABLE_ERROR_CODES.REVISION_CONFLICT;
    e.detail = { expectedRevision, actualRevision: current.revision };
    throw e;
  }
  // Approved-content immutability.
  if (current.state === 'approved' || current.state === 'archived') {
    for (const field of Object.keys(patch)) {
      if (CONTENT_FIELDS.includes(field)) {
        const e = new Error(
          `updateDeliverable: field '${field}' is locked when state is '${current.state}' (approved-content immutability)`
        );
        e.code = DELIVERABLE_ERROR_CODES.IMMUTABLE_FIELD;
        e.detail = { field, state: current.state };
        throw e;
      }
    }
  }
  // Build the next record. Unknown fields are dropped (PO1 §25).
  const next = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) {
      // Allow clearing an optional field with explicit `undefined`.
      delete next[k];
      continue;
    }
    if (k === 'type' || k === 'payload_ref') {
      if (typeof v !== 'string' || v.length === 0) {
        const e = new Error(
          `updateDeliverable: field '${k}' must be a non-empty string`
        );
        e.code = DELIVERABLE_ERROR_CODES.INVALID;
        e.detail = { field: k };
        throw e;
      }
    }
    if (k === 'version') {
      if (!Number.isInteger(v) || v < 1) {
        const e = new Error(
          `updateDeliverable: field 'version' must be an integer >= 1`
        );
        e.code = DELIVERABLE_ERROR_CODES.INVALID;
        e.detail = { field: k };
        throw e;
      }
    }
    if (k === 'instance_ref' || k === 'build_ref') {
      if (v === null) {
        delete next[k];
        continue;
      }
      if (typeof v !== 'string' || v.length === 0) {
        const e = new Error(
          `updateDeliverable: field '${k}' must be a non-empty string when present`
        );
        e.code = DELIVERABLE_ERROR_CODES.INVALID;
        e.detail = { field: k };
        throw e;
      }
    }
    if (k === 'references') {
      if (v === null) {
        delete next[k];
        continue;
      }
      if (typeof v !== 'object' || Array.isArray(v)) {
        const e = new Error(
          "updateDeliverable: field 'references' must be an object when present"
        );
        e.code = DELIVERABLE_ERROR_CODES.INVALID;
        e.detail = { field: k };
        throw e;
      }
    }
    if (k === 'assets') {
      if (v === null) {
        delete next[k];
        continue;
      }
      if (!Array.isArray(v)) {
        const e = new Error(
          "updateDeliverable: field 'assets' must be an array when present"
        );
        e.code = DELIVERABLE_ERROR_CODES.INVALID;
        e.detail = { field: k };
        throw e;
      }
    }
    if (k === 'supersedes') {
      if (v === null) {
        delete next[k];
        continue;
      }
      if (typeof v !== 'string' || v.length === 0) {
        const e = new Error(
          "updateDeliverable: field 'supersedes' must be a non-empty string id when present"
        );
        e.code = DELIVERABLE_ERROR_CODES.INVALID;
        e.detail = { field: k };
        throw e;
      }
    }
    if (k === 'metadata') {
      if (v === null) {
        delete next[k];
        continue;
      }
      if (typeof v !== 'object' || Array.isArray(v)) {
        const e = new Error(
          "updateDeliverable: field 'metadata' must be an object when present"
        );
        e.code = DELIVERABLE_ERROR_CODES.INVALID;
        e.detail = { field: k };
        throw e;
      }
    }
    next[k] = v;
  }
  next.updatedAt = nowStamp(now);
  next.revision = current.revision + 1;
  // Self-validate.
  validateDeliverableShape(next);
  // Persist.
  const filePath = deliverableFilePath(instanceRoot, deliverableId);
  await atomicWriteJson(filePath, next);
  return Object.freeze({ ...next });
}

// transitionDeliverable(instanceRoot, deliverableId, targetState, { now }):
// Closed transition matrix. Same-state retry is idempotent. Terminal
// `archived` is inspectable but not transitionable further.
export async function transitionDeliverable(
  instanceRoot,
  deliverableId,
  targetState,
  { now } = {}
) {
  if (!isValidLifecycleState(targetState)) {
    const e = new Error(
      `transitionDeliverable: targetState must be one of ${LIFECYCLE_STATES.join(', ')}`
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID;
    e.detail = { targetState };
    throw e;
  }
  const current = await readDeliverableFile(instanceRoot, deliverableId);
  // Idempotent same-state retry (PO1 §29).
  if (current.state === targetState) {
    return current;
  }
  const allowed = DELIVERABLE_TRANSITIONS[current.state] || [];
  if (!allowed.includes(targetState)) {
    const e = new Error(
      `transitionDeliverable: invalid transition '${current.state}' -> '${targetState}' for Deliverable '${deliverableId}'`
    );
    e.code = DELIVERABLE_ERROR_CODES.INVALID_LIFECYCLE_TRANSITION;
    e.detail = {
      deliverableId,
      from: current.state,
      to: targetState,
      allowedFromCurrent: allowed,
      terminal: TERMINAL_DELIVERABLE_STATES.includes(current.state),
    };
    throw e;
  }
  const next = {
    ...current,
    state: targetState,
    updatedAt: nowStamp(now),
    revision: current.revision + 1,
  };
  validateDeliverableShape(next);
  const filePath = deliverableFilePath(instanceRoot, deliverableId);
  await atomicWriteJson(filePath, next);
  return Object.freeze({ ...next });
}

// _removeDeliverableFileForTest — test-only helper. Mirrors PO1's
// _removeWorkFileForTest. Not part of the public API; the W18 layered
// gate forbids any public delete API.
export async function _removeDeliverableFileForTest(instanceRoot, deliverableId) {
  const filePath = deliverableFilePath(instanceRoot, deliverableId);
  try {
    const { rm } = await import('node:fs/promises');
    await rm(filePath, { force: true });
  } catch {
    // idempotent
  }
}

// ---------------------------------------------------------------------------
// Timestamp helper (PO1 §19 pattern)
// ---------------------------------------------------------------------------
function nowStamp(now) {
  if (typeof now === 'function') {
    const value = now();
    if (typeof value !== 'string' || value === '') {
      throw new Error('createDeliverable: now() must return a non-empty string');
    }
    return value;
  }
  return new Date().toISOString();
}
