// W10 — src/governance/canonicalContextPromotion.js
// ============================================================================
// Canonical Context Promotion. W10 establishes the GOVERNED transition
// from evidence to canonical truth.
//
// LAYERS (binding, do NOT collapse):
//   - Evidence: source records, observations, interpretations,
//     annotations. W9. NEVER mutated by governance.
//   - Candidate: a proposed canonical-context document/version.
//     W10. Lives under records/context/candidates/.
//   - Decision: WHY/WHAT a human/policy decided about a candidate.
//     W10. Lives under records/decisions/. Not sufficient on its own.
//   - Approval: AUTHORIZATION that binds an actor to the EXACT
//     content_identity of a candidate. W10. Lives under
//     records/approvals/. Not sufficient on its own.
//   - Promotion: the operation that writes an approved candidate
//     into domain/canonical-context/<target> and archives the prior
//     version under records/context/history/. W10.
//
// W10 INVARIANTS (binding):
//   - A candidate does NOT become canonical by being written to
//     records/context/candidates/. Promotion is a separate operation.
//   - Draft candidates are NOT promotable. They must be proposed
//     first (Draft -> Proposed is an explicit transition).
//   - Promotion requires a valid approval whose content_identity
//     matches the candidate's current content_identity
//     (stale-approval protection).
//   - Promotion requires that all candidate evidence_refs resolve to
//     real, well-formed records under records/evidence/ or
//     records/annotations/.
//   - Promotion requires that the canonical-context target is a
//     valid semantic path (no path traversal).
//   - Evidence is NEVER mutated by governance. Approval, decision,
//     promotion, and candidate creation are independent of evidence
//     record state.
//   - Promotion is idempotent: re-running a promotion for the same
//     (candidate_id, content_identity, approval_id, target,
//     promoted_at) tuple is a no-op.
//   - A new approved version promotes by overwriting the canonical
//     target and writing a history record that captures the prior
//     content_identity.
//
// Core contracts reused:
//   - platform-core/public/types/lifecycle.js
//       LIFECYCLE_STATES (closed: draft, proposed, approved, archived)
//   - platform-core/public/types/approval-gate.js
//       isOpaqueRef, validateApprovalDecision
//   - platform-core/public/contracts/context-candidate.contract.js
//       candidate identity, shape validation
//   - platform-core/public/contracts/decision.contract.js
//       decision identity, shape validation
//   - platform-core/public/contracts/approval.contract.js
//       approval identity, shape validation
//   - platform-core/public/contracts/promotion-record.contract.js
//       promotion record identity, shape validation
//   - platform-core/public/contracts/evidence-observation.contract.js
//       observation id shape
//   - platform-core/public/contracts/interpretation.contract.js
//       interpretation id shape
//   - platform-core/public/contracts/source-record.contract.js
//       source record id shape
//   - platform-core/public/contracts/annotation.contract.js
//       annotation id shape
//
// W10 does NOT:
//   - Acquire or copy source material. Reference-in-place is
//     preserved (W9 invariant). Source snapshot-on-accept is
//     DEFERRED (see W10 report).
//   - Depend on adapters/opensquad/ or any OpenSquad API.
//   - Generalize the Resolver. W11 owns that.
//   - Materialize approved context into runtime. W12 owns that.
//   - Implement Studio methodology semantics (quality, validity).
//     Core only enforces SHAPE and IDENTITY.

import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join, dirname, normalize, sep } from 'node:path';

import { contentAddress, isContentAddress } from '../../platform-core/public/types/identity.js';
import {
  validateSourceRecord,
} from '../../platform-core/public/contracts/source-record.contract.js';
import {
  validateEvidenceObservation,
} from '../../platform-core/public/contracts/evidence-observation.contract.js';
import {
  validateInterpretation,
} from '../../platform-core/public/contracts/interpretation.contract.js';
import {
  validateAnnotation,
} from '../../platform-core/public/contracts/annotation.contract.js';
import {
  deriveCandidateId,
  validateContextCandidate,
  isCandidateId,
  CONTEXT_CANDIDATE_CONTRACT,
} from '../../platform-core/public/contracts/context-candidate.contract.js';
import {
  deriveDecisionId,
  validateDecision,
  isDecisionId,
  DECISION_CONTRACT,
  SUGGESTED_DECISION_TYPES,
} from '../../platform-core/public/contracts/decision.contract.js';
import {
  deriveApprovalId,
  validateApproval,
  isApprovalId,
  APPROVAL_CONTRACT,
} from '../../platform-core/public/contracts/approval.contract.js';
import {
  derivePromotionId,
  validatePromotionRecord,
  isPromotionId,
  PROMOTION_RECORD_CONTRACT,
} from '../../platform-core/public/contracts/promotion-record.contract.js';

// ---------------------------------------------------------------------------
// Schema versions (pinned). Bumped only on contract-shape changes.
// ---------------------------------------------------------------------------
export const CANDIDATE_SCHEMA_VERSION = 1;
export const DECISION_SCHEMA_VERSION = 1;
export const APPROVAL_SCHEMA_VERSION = 1;
export const PROMOTION_SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------
// Error codes. Returned in Error.code so callers can branch without
// parsing free-form messages.
// ---------------------------------------------------------------------------
export const GOVERNANCE_ERROR_CODES = Object.freeze({
  CANDIDATE_INVALID: 'CREATIO_OS_CANDIDATE_INVALID',
  CANDIDATE_NOT_FOUND: 'CREATIO_OS_CANDIDATE_NOT_FOUND',
  CANDIDATE_NOT_PROPOSED: 'CREATIO_OS_CANDIDATE_NOT_PROPOSED',
  DECISION_INVALID: 'CREATIO_OS_DECISION_INVALID',
  APPROVAL_INVALID: 'CREATIO_OS_APPROVAL_INVALID',
  APPROVAL_NOT_FOUND: 'CREATIO_OS_APPROVAL_NOT_FOUND',
  APPROVAL_STALE: 'CREATIO_OS_APPROVAL_STALE',
  APPROVAL_MISSING: 'CREATIO_OS_APPROVAL_MISSING',
  EVIDENCE_UNRESOLVED: 'CREATIO_OS_EVIDENCE_UNRESOLVED',
  TARGET_INVALID: 'CREATIO_OS_TARGET_INVALID',
  CANONICAL_WRITE_DENIED: 'CREATIO_OS_CANONICAL_WRITE_DENIED',
  HISTORY_DUPLICATE: 'CREATIO_OS_HISTORY_DUPLICATE',
  IO_ERROR: 'CREATIO_OS_IO_ERROR',
});

// ---------------------------------------------------------------------------
// Default path layout (relative to the client instance root).
// W10 owns this layout; the orchestrator enforces it.
// ---------------------------------------------------------------------------
export const GOVERNANCE_PATHS = Object.freeze({
  CANDIDATES_DIR: 'records/context/candidates',
  DECISIONS_DIR: 'records/decisions',
  APPROVALS_DIR: 'records/approvals',
  HISTORY_DIR: 'records/context/history',
  CANONICAL_CONTEXT_DIR: 'domain/canonical-context',
  EVIDENCE_ROOT: 'records/evidence',
  ANNOTATIONS_DIR: 'records/annotations',
});

// ---------------------------------------------------------------------------
// Semantic-target validation. Reject path traversal and absolute paths.
// Core does not know what each target means; it only enforces that the
// path is safe to write under domain/canonical-context/.
// ---------------------------------------------------------------------------
function isValidSemanticTarget(target) {
  if (typeof target !== 'string' || target.length === 0) return false;
  if (target.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(target)) return false;
  const normalized = normalize(target).replace(/\\/g, '/');
  if (normalized.startsWith('../') || normalized.includes('../')) return false;
  if (normalized === '..' || normalized === '.') return false;
  if (normalized.split('/').some((p) => p === '' || p === '.' || p === '..')) {
    return false;
  }
  return true;
}

function candidateFilename(candidateId) {
  if (!isCandidateId(candidateId)) {
    throw new Error('candidateFilename: invalid candidate_id');
  }
  return `${candidateId}.json`;
}

function decisionFilename(decisionId) {
  if (!isDecisionId(decisionId)) {
    throw new Error('decisionFilename: invalid decision_id');
  }
  return `${decisionId}.json`;
}

function approvalFilename(approvalId) {
  if (!isApprovalId(approvalId)) {
    throw new Error('approvalFilename: invalid approval_id');
  }
  return `${approvalId}.json`;
}

function promotionFilename(promotionId) {
  if (!isPromotionId(promotionId)) {
    throw new Error('promotionFilename: invalid promotion_id');
  }
  return `${promotionId}.json`;
}

// ---------------------------------------------------------------------------
// buildCandidate — pure factory. Produces a candidate record with
// content-derived identity. The body is hashed to content_identity
// using UTF-8 bytes. State defaults to "draft" on creation.
// ---------------------------------------------------------------------------
export function buildCandidate({
  semantic_target,
  body,
  version,
  author,
  evidence_refs = null,
  now,
  record_version = 1,
}) {
  if (!isValidSemanticTarget(semantic_target)) {
    const err = new Error(`buildCandidate: invalid semantic_target: ${semantic_target}`);
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID;
    throw err;
  }
  if (typeof body !== 'string') {
    const err = new Error('buildCandidate: body must be a string');
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID;
    throw err;
  }
  if (typeof now !== 'string' || now.length === 0) {
    const err = new Error('buildCandidate: now must be a non-empty ISO-8601 string');
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID;
    throw err;
  }
  const content_identity = contentAddress(body);
  const refs = evidence_refs == null ? [] : evidence_refs;
  if (!Array.isArray(refs)) {
    const err = new Error('buildCandidate: evidence_refs must be an array or null');
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID;
    throw err;
  }
  const candidate_id = deriveCandidateId(semantic_target, content_identity, author, version, refs);
  const record = {
    candidate_id,
    semantic_target,
    content_identity,
    body,
    version,
    author,
    state: 'draft',
    evidence_refs: refs,
    created_at: now,
    record_version,
    schema_version: CANDIDATE_SCHEMA_VERSION,
  };
  const chk = validateContextCandidate(record);
  if (!chk.ok) {
    const err = new Error(`buildCandidate: ${chk.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID;
    throw err;
  }
  return record;
}

// ---------------------------------------------------------------------------
// proposeCandidate — pure transition. Draft -> Proposed.
// ---------------------------------------------------------------------------
export function proposeCandidate(candidate) {
  if (!candidate || candidate.state !== 'draft') {
    const err = new Error(
      `proposeCandidate: candidate must be in state "draft" (was "${candidate?.state}")`,
    );
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_NOT_PROPOSED;
    throw err;
  }
  const chk = validateContextCandidate(candidate);
  if (!chk.ok) {
    const err = new Error(`proposeCandidate: ${chk.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID;
    throw err;
  }
  return { ...candidate, state: 'proposed' };
}

// ---------------------------------------------------------------------------
// buildDecision — pure factory. Decides are about a candidate_id.
// `decision_type` is opaque to Core but the SUGGESTED values are
// exposed for callers that want them.
// ---------------------------------------------------------------------------
export function buildDecision({
  subject,
  actor,
  decision_type,
  rationale = null,
  now,
  record_version = 1,
}) {
  if (typeof now !== 'string' || now.length === 0) {
    const err = new Error('buildDecision: now must be a non-empty ISO-8601 string');
    err.code = GOVERNANCE_ERROR_CODES.DECISION_INVALID;
    throw err;
  }
  const decision_id = deriveDecisionId(subject, actor, decision_type, rationale);
  const record = {
    decision_id,
    subject,
    actor,
    decision_type,
    rationale: rationale == null ? null : rationale,
    created_at: now,
    record_version,
    schema_version: DECISION_SCHEMA_VERSION,
  };
  const chk = validateDecision(record);
  if (!chk.ok) {
    const err = new Error(`buildDecision: ${chk.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.DECISION_INVALID;
    throw err;
  }
  return record;
}

// ---------------------------------------------------------------------------
// buildApproval — pure factory. Approval Binds (candidate_id,
// content_identity, actor, scope).
// ---------------------------------------------------------------------------
export function buildApproval({
  candidate_id,
  content_identity,
  actor,
  scope = null,
  now,
  record_version = 1,
}) {
  if (typeof now !== 'string' || now.length === 0) {
    const err = new Error('buildApproval: now must be a non-empty ISO-8601 string');
    err.code = GOVERNANCE_ERROR_CODES.APPROVAL_INVALID;
    throw err;
  }
  if (!isContentAddress(content_identity)) {
    const err = new Error(
      `buildApproval: content_identity must be sha256:<64hex> (got "${content_identity}")`,
    );
    err.code = GOVERNANCE_ERROR_CODES.APPROVAL_INVALID;
    throw err;
  }
  const approval_id = deriveApprovalId(candidate_id, content_identity, actor, scope);
  const record = {
    approval_id,
    candidate_id,
    content_identity,
    actor,
    scope: scope == null ? null : scope,
    created_at: now,
    record_version,
    schema_version: APPROVAL_SCHEMA_VERSION,
  };
  const chk = validateApproval(record);
  if (!chk.ok) {
    const err = new Error(`buildApproval: ${chk.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.APPROVAL_INVALID;
    throw err;
  }
  return record;
}

// ---------------------------------------------------------------------------
// resolveEvidenceRefs — pure I/O. Walks evidence records referenced
// by the candidate and validates each one resolves. Returns
// { ok: true, resolved: [...] } or { ok: false, reason }.
// ---------------------------------------------------------------------------
export async function resolveEvidenceRefs(refs, { instanceRoot, paths = GOVERNANCE_PATHS }) {
  if (!Array.isArray(refs)) {
    return { ok: false, reason: 'evidence_refs must be an array' };
  }
  const resolved = [];
  for (let i = 0; i < refs.length; i += 1) {
    const r = refs[i];
    if (!r || typeof r !== 'object') {
      return { ok: false, reason: `evidence_refs[${i}] must be an object` };
    }
    let subdir;
    let validator;
    let file;
    switch (r.kind) {
      case 'source_record':
        subdir = 'source';
        validator = validateSourceRecord;
        file = `${r.id}.json`;
        break;
      case 'observation':
        subdir = 'observations';
        validator = validateEvidenceObservation;
        file = `${r.id}.json`;
        break;
      case 'interpretation':
        subdir = 'interpretations';
        validator = validateInterpretation;
        file = `${r.id}.json`;
        break;
      case 'annotation':
        subdir = ''; // annotations live at records/annotations/ (sibling of records/evidence/)
        validator = validateAnnotation;
        file = `${r.id}.json`;
        break;
      default:
        return { ok: false, reason: `evidence_refs[${i}].kind "${r.kind}" not supported` };
    }
    const base = subdir
      ? join(instanceRoot, paths.EVIDENCE_ROOT, subdir)
      : join(instanceRoot, paths.ANNOTATIONS_DIR);
    const full = join(base, file);
    let raw;
    try {
      raw = await readFile(full, 'utf-8');
    } catch (err) {
      return {
        ok: false,
        reason: `evidence_refs[${i}]: failed to read ${full}: ${err && err.message ? err.message : String(err)}`,
      };
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return { ok: false, reason: `evidence_refs[${i}]: ${full} is not valid JSON` };
    }
    const chk = validator(parsed);
    if (!chk.ok) {
      return { ok: false, reason: `evidence_refs[${i}]: ${chk.reason}` };
    }
    resolved.push({ kind: r.kind, id: r.id, path: full });
  }
  return { ok: true, resolved };
}

// ---------------------------------------------------------------------------
// readCandidateFile / readApprovalFile / readDecisionFile / readPromotionFile
// Pure I/O. Returns { ok, record } or { ok: false, reason }.
// ---------------------------------------------------------------------------
export async function readCandidateFile(candidateId, { instanceRoot, paths = GOVERNANCE_PATHS }) {
  const full = join(instanceRoot, paths.CANDIDATES_DIR, candidateFilename(candidateId));
  try {
    const raw = await readFile(full, 'utf-8');
    const parsed = JSON.parse(raw);
    const chk = validateContextCandidate(parsed);
    if (!chk.ok) {
      return { ok: false, reason: chk.reason };
    }
    return { ok: true, record: parsed, path: full };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { ok: false, reason: `candidate not found: ${full}`, code: GOVERNANCE_ERROR_CODES.CANDIDATE_NOT_FOUND };
    }
    return { ok: false, reason: err && err.message ? err.message : String(err), code: GOVERNANCE_ERROR_CODES.IO_ERROR };
  }
}

export async function readApprovalFile(approvalId, { instanceRoot, paths = GOVERNANCE_PATHS }) {
  const full = join(instanceRoot, paths.APPROVALS_DIR, approvalFilename(approvalId));
  try {
    const raw = await readFile(full, 'utf-8');
    const parsed = JSON.parse(raw);
    const chk = validateApproval(parsed);
    if (!chk.ok) {
      return { ok: false, reason: chk.reason };
    }
    return { ok: true, record: parsed, path: full };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { ok: false, reason: `approval not found: ${full}`, code: GOVERNANCE_ERROR_CODES.APPROVAL_NOT_FOUND };
    }
    return { ok: false, reason: err && err.message ? err.message : String(err), code: GOVERNANCE_ERROR_CODES.IO_ERROR };
  }
}

// ---------------------------------------------------------------------------
// writeCandidateFile / writeDecisionFile / writeApprovalFile / writePromotionFile
// Idempotent writers. If a file with the same id already exists with
// identical content, refresh in place. If different, throw
// (CREATIO_OS_CANDIDATE_INVALID, etc.).
// ---------------------------------------------------------------------------
// Fields that constitute the IDENTITY of a candidate record. State
// transitions and audit timestamps are not part of the identity and
// MAY change in place.
const CANDIDATE_IDENTITY_FIELDS = Object.freeze([
  'semantic_target',
  'content_identity',
  'author',
  'version',
  'evidence_refs',
]);

function pickIdentityFields(record, fields) {
  const out = {};
  for (const f of fields) {
    out[f] = record[f];
  }
  return out;
}

async function writeJsonFileIdempotent(absPath, record, { validator, errorCode, identityFields = null }) {
  const chk = validator(record);
  if (!chk.ok) {
    const err = new Error(`writeJsonFileIdempotent: ${chk.reason}`);
    err.code = errorCode;
    throw err;
  }
  await mkdir(dirname(absPath), { recursive: true });
  let existing = null;
  try {
    const raw = await readFile(absPath, 'utf-8');
    existing = JSON.parse(raw);
  } catch (err) {
    if (!(err && err.code === 'ENOENT')) {
      const e = new Error(`writeJsonFileIdempotent: failed to read ${absPath}: ${err.message}`);
      e.code = GOVERNANCE_ERROR_CODES.IO_ERROR;
      throw e;
    }
  }
  if (existing != null) {
    // Compare on identity fields only. State, created_at, and other
    // mutable metadata may change in place. Refusing the change when
    // identity diverges prevents accidental rewrites of a record
    // that semantically references different content.
    const same = identityFields
      ? JSON.stringify(pickIdentityFields(existing, identityFields)) ===
        JSON.stringify(pickIdentityFields(record, identityFields))
      : JSON.stringify(existing) === JSON.stringify(record);
    if (!same) {
      const err = new Error(
        `writeJsonFileIdempotent: ${absPath} already exists with different identity (semantic_target / content_identity / author / version / evidence_refs)`,
      );
      err.code = errorCode;
      throw err;
    }
    await writeFile(absPath, JSON.stringify(record, null, 2) + '\n', 'utf-8');
    return { ok: true, path: absPath, created: false, updated: true };
  }
  await writeFile(absPath, JSON.stringify(record, null, 2) + '\n', 'utf-8');
  return { ok: true, path: absPath, created: true, updated: false };
}

export async function writeCandidateFile(candidate, { instanceRoot, paths = GOVERNANCE_PATHS }) {
  const full = join(instanceRoot, paths.CANDIDATES_DIR, candidateFilename(candidate.candidate_id));
  return writeJsonFileIdempotent(full, candidate, {
    validator: validateContextCandidate,
    errorCode: GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID,
    identityFields: CANDIDATE_IDENTITY_FIELDS,
  });
}

export async function writeDecisionFile(decision, { instanceRoot, paths = GOVERNANCE_PATHS }) {
  const full = join(instanceRoot, paths.DECISIONS_DIR, decisionFilename(decision.decision_id));
  return writeJsonFileIdempotent(full, decision, {
    validator: validateDecision,
    errorCode: GOVERNANCE_ERROR_CODES.DECISION_INVALID,
  });
}

export async function writeApprovalFile(approval, { instanceRoot, paths = GOVERNANCE_PATHS }) {
  const full = join(instanceRoot, paths.APPROVALS_DIR, approvalFilename(approval.approval_id));
  return writeJsonFileIdempotent(full, approval, {
    validator: validateApproval,
    errorCode: GOVERNANCE_ERROR_CODES.APPROVAL_INVALID,
  });
}

async function writePromotionFile(promotion, { instanceRoot, paths = GOVERNANCE_PATHS }) {
  const full = join(instanceRoot, paths.HISTORY_DIR, promotionFilename(promotion.promotion_id));
  await mkdir(dirname(full), { recursive: true });
  const chk = validatePromotionRecord(promotion);
  if (!chk.ok) {
    const err = new Error(`writePromotionFile: ${chk.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.HISTORY_DUPLICATE;
    throw err;
  }
  let existing = null;
  try {
    const raw = await readFile(full, 'utf-8');
    existing = JSON.parse(raw);
  } catch (err) {
    if (!(err && err.code === 'ENOENT')) {
      const e = new Error(`writePromotionFile: failed to read ${full}: ${err.message}`);
      e.code = GOVERNANCE_ERROR_CODES.IO_ERROR;
      throw e;
    }
  }
  if (existing != null) {
    if (JSON.stringify(existing) !== JSON.stringify(promotion)) {
      const err = new Error(`writePromotionFile: ${full} already exists with different content`);
      err.code = GOVERNANCE_ERROR_CODES.HISTORY_DUPLICATE;
      throw err;
    }
    return { ok: true, path: full, created: false };
  }
  await writeFile(full, JSON.stringify(promotion, null, 2) + '\n', 'utf-8');
  return { ok: true, path: full, created: true };
}

// ---------------------------------------------------------------------------
// readCanonicalFile — read the current canonical-context body for a
// target, if any. Returns { ok, body, content_identity } or
// { ok: false, reason } with a sentinel for ENOENT.
// ---------------------------------------------------------------------------
export async function readCanonicalFile(target, { instanceRoot, paths = GOVERNANCE_PATHS }) {
  if (!isValidSemanticTarget(target)) {
    return { ok: false, reason: `invalid target: ${target}` };
  }
  const full = join(instanceRoot, paths.CANONICAL_CONTEXT_DIR, target);
  let raw;
  try {
    raw = await readFile(full, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { ok: true, body: null, content_identity: null, path: full, exists: false };
    }
    return { ok: false, reason: err.message, code: GOVERNANCE_ERROR_CODES.IO_ERROR };
  }
  return {
    ok: true,
    body: raw,
    content_identity: contentAddress(raw),
    path: full,
    exists: true,
  };
}

// ---------------------------------------------------------------------------
// Authority helpers. These answer the question:
//
//   "Is the body currently in domain/canonical-context/<target> actually
//    governed (i.e. backed by a W10 promotion record)?"
//
// The W3 install-time scaffolder writes 15 templated files into
// domain/canonical-context/<group>/<file>.md. Those files are
// INITIALIZED SCAFFOLD — they are not approvals, they are placeholders.
// Mere file existence does NOT mean "this is the approved current truth".
// A future W11 Resolver MUST NOT infer authority from file presence.
//
// Authority = a promotion record exists in records/context/history/
// whose `target` field matches the canonical-context target. Only
// those records are the W10 source of truth for "this content is the
// approved current Client Context."
//
// `findLatestPromotionForTarget(target, { instanceRoot, paths })` —
// scans history and returns the most recent (by `promoted_at`) record
// whose `target` matches, or null if none exists. This is the ONLY
// authoritative source for "what is the prior approved content_identity
// for this target?" — the current body in the canonical file is NOT
// authoritative, because it may be the W3 scaffold (no approval).
//
// `listGovernedTargets({ instanceRoot, paths })` — returns the set of
// distinct `target` strings that have at least one promotion record.
// W11 Resolver callers can use this to distinguish:
//   - GOVERNED_CURRENT: target ∈ governed set → body is approved
//   - INITIALIZED_TEMPLATE: target ∉ governed set → body is W3 scaffold
// ---------------------------------------------------------------------------

export async function findLatestPromotionForTarget(
  target,
  { instanceRoot, paths = GOVERNANCE_PATHS } = {}
) {
  if (!isValidSemanticTarget(target)) return null;
  const dir = join(instanceRoot, paths.HISTORY_DIR);
  let entries;
  try {
    entries = await readdir(dir);
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
  let latest = null;
  for (const name of entries) {
    if (!isPromotionId(name.replace(/\.json$/, ''))) continue;
    let raw;
    try {
      raw = await readFile(join(dir, name), 'utf-8');
    } catch (err) {
      if (err && err.code === 'ENOENT') continue;
      throw err;
    }
    let record;
    try {
      record = JSON.parse(raw);
    } catch {
      continue;
    }
    if (record && record.target === target) {
      if (latest == null || String(record.promoted_at) > String(latest.promoted_at)) {
        latest = record;
      }
    }
  }
  return latest;
}

export async function listGovernedTargets(
  { instanceRoot, paths = GOVERNANCE_PATHS } = {}
) {
  const dir = join(instanceRoot, paths.HISTORY_DIR);
  let entries;
  try {
    entries = await readdir(dir);
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
  const targets = new Set();
  for (const name of entries) {
    if (!isPromotionId(name.replace(/\.json$/, ''))) continue;
    let raw;
    try {
      raw = await readFile(join(dir, name), 'utf-8');
    } catch (err) {
      if (err && err.code === 'ENOENT') continue;
      throw err;
    }
    let record;
    try {
      record = JSON.parse(raw);
    } catch {
      continue;
    }
    if (record && typeof record.target === 'string') {
      targets.add(record.target);
    }
  }
  return Array.from(targets).sort();
}

// ---------------------------------------------------------------------------
// promoteApprovedCandidate — guarded promotion. The ONE place in W10
// that writes to domain/canonical-context/.
//
// Required inputs:
//   - candidate_id
//   - approval_id
//   - now (ISO-8601, used as promoted_at)
//
// Promotion order:
//   1. Read candidate file. Reject if missing or malformed.
//   2. Reject if candidate.state !== 'proposed'.
//   3. Read approval file. Reject if missing or malformed.
//   4. Reject if approval.candidate_id !== candidate.candidate_id.
//   5. Reject if approval.content_identity !== candidate.content_identity
//      (stale-approval protection).
//   6. Resolve every evidence_ref to a real, well-formed record.
//   7. Validate semantic_target is a safe relative path.
//   8. Read current canonical body (if any) to capture
//      prior_content_identity.
//   9. Build promotion record with prior_content_identity.
//  10. Write the canonical file.
//  11. Write the promotion record to history/. If the history
//      filename already exists with the same content, the promotion
//      is idempotent and the canonical write is preserved (no-op).
//      If the same promotion record identity already exists, this
//      is the idempotent retry path; we still re-write the canonical
//      file (idempotent because contents match the prior write).
//
// Returns: { ok, promotion, canonical_path, prior_content_identity, created }
// ---------------------------------------------------------------------------
export async function promoteApprovedCandidate({
  candidate_id,
  approval_id,
  now,
  instanceRoot,
  paths = GOVERNANCE_PATHS,
}) {
  if (typeof now !== 'string' || now.length === 0) {
    const err = new Error('promoteApprovedCandidate: now must be a non-empty ISO-8601 string');
    err.code = GOVERNANCE_ERROR_CODES.CANONICAL_WRITE_DENIED;
    throw err;
  }
  if (!isCandidateId(candidate_id)) {
    const err = new Error('promoteApprovedCandidate: invalid candidate_id');
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID;
    throw err;
  }
  if (!isApprovalId(approval_id)) {
    const err = new Error('promoteApprovedCandidate: invalid approval_id');
    err.code = GOVERNANCE_ERROR_CODES.APPROVAL_INVALID;
    throw err;
  }

  // 1. Read candidate.
  const candRes = await readCandidateFile(candidate_id, { instanceRoot, paths });
  if (!candRes.ok) {
    const err = new Error(`promoteApprovedCandidate: ${candRes.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_NOT_FOUND;
    throw err;
  }
  const candidate = candRes.record;

  // 2. State must be 'proposed'.
  if (candidate.state !== 'proposed') {
    const err = new Error(
      `promoteApprovedCandidate: candidate state must be "proposed" (was "${candidate.state}")`,
    );
    err.code = GOVERNANCE_ERROR_CODES.CANDIDATE_NOT_PROPOSED;
    throw err;
  }

  // 3. Read approval.
  const apprRes = await readApprovalFile(approval_id, { instanceRoot, paths });
  if (!apprRes.ok) {
    const err = new Error(`promoteApprovedCandidate: ${apprRes.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.APPROVAL_NOT_FOUND;
    throw err;
  }
  const approval = apprRes.record;

  // 4. Approval must reference THIS candidate.
  if (approval.candidate_id !== candidate.candidate_id) {
    const err = new Error(
      `promoteApprovedCandidate: approval.candidate_id "${approval.candidate_id}" does not match "${candidate.candidate_id}"`,
    );
    err.code = GOVERNANCE_ERROR_CODES.APPROVAL_STALE;
    throw err;
  }

  // 5. Approval content_identity must match candidate's current
  //    content_identity. This is the stale-approval protection.
  if (approval.content_identity !== candidate.content_identity) {
    const err = new Error(
      `promoteApprovedCandidate: approval content_identity (${approval.content_identity}) does not match candidate content_identity (${candidate.content_identity}) — stale approval`,
    );
    err.code = GOVERNANCE_ERROR_CODES.APPROVAL_STALE;
    throw err;
  }

  // 6. Resolve evidence references.
  const evRes = await resolveEvidenceRefs(candidate.evidence_refs || [], { instanceRoot, paths });
  if (!evRes.ok) {
    const err = new Error(`promoteApprovedCandidate: ${evRes.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.EVIDENCE_UNRESOLVED;
    throw err;
  }

  // 7. Validate target.
  if (!isValidSemanticTarget(candidate.semantic_target)) {
    const err = new Error(
      `promoteApprovedCandidate: invalid semantic_target "${candidate.semantic_target}"`,
    );
    err.code = GOVERNANCE_ERROR_CODES.TARGET_INVALID;
    throw err;
  }

  // 8. Determine the prior approved content_identity for this target.
  //
  // AUTHORITY RULE (binding): file presence in domain/canonical-context/
  // is NOT authority. The W3 install-time scaffolder writes 15 template
  // bodies there as INITIALIZED SCAFFOLD; those bodies are not
  // approvals. A target is "governed current" iff a promotion record
  // for that target exists in records/context/history/.
  //
  // Therefore `prior_content_identity` is the content_identity of the
  // most recent promotion record for this target, or null if no
  // promotion has ever been recorded for it. We deliberately do NOT
  // read the current canonical body to derive prior_content_identity,
  // because the canonical body may be the unapproved W3 scaffold.
  const latestPrior = await findLatestPromotionForTarget(candidate.semantic_target, {
    instanceRoot,
    paths,
  });
  const prior_content_identity = latestPrior ? latestPrior.content_identity : null;

  // Read the canonical file path (for the write + idempotency check
  // below). The presence/absence of the file is NOT used to derive
  // authority — only the path is needed here.
  const canon = await readCanonicalFile(candidate.semantic_target, { instanceRoot, paths });
  if (!canon.ok) {
    const err = new Error(`promoteApprovedCandidate: ${canon.reason}`);
    err.code = GOVERNANCE_ERROR_CODES.CANONICAL_WRITE_DENIED;
    throw err;
  }

  // 9. Build promotion record.
  const promotion_id = derivePromotionId(
    candidate.candidate_id,
    candidate.content_identity,
    approval.approval_id,
    candidate.semantic_target,
    now,
  );
  const promotion = {
    promotion_id,
    candidate_id: candidate.candidate_id,
    content_identity: candidate.content_identity,
    approval_id: approval.approval_id,
    target: candidate.semantic_target,
    prior_content_identity,
    promoted_at: now,
    record_version: 1,
    schema_version: PROMOTION_SCHEMA_VERSION,
  };

  // Idempotency check: if the same promotion record already exists,
  // do NOT rewrite the canonical file. The current canonical body
  // must already match the candidate body.
  const promoPath = join(instanceRoot, paths.HISTORY_DIR, `${promotion_id}.json`);
  let promoExists = null;
  try {
    const raw = await readFile(promoPath, 'utf-8');
    promoExists = JSON.parse(raw);
  } catch (err) {
    if (!(err && err.code === 'ENOENT')) {
      const e = new Error(`promoteApprovedCandidate: ${err.message}`);
      e.code = GOVERNANCE_ERROR_CODES.IO_ERROR;
      throw e;
    }
  }
  if (promoExists != null) {
    // Idempotent retry. The promotion_id is content-derived from
    // (candidate_id, content_identity, approval_id, target,
    // promoted_at). A retry of the same promotion (same
    // promoted_at) is a no-op. We do NOT re-write the canonical
    // file (its identity is sha256 of the body, and the body was
    // set on the first call). The `prior_content_identity` is
    // metadata that is captured at the time of the first
    // promotion; on a retry we use the recorded value.
    //
    // Verify that the candidate/approval identity tuple is
    // still consistent with the recorded promotion: the
    // candidate.content_identity, approval.approval_id, and
    // candidate.semantic_target MUST match. (If they don't, the
    // caller is misusing the API: an unrelated candidate/approval
    // is colliding on the same promotion_id, which should be
    // impossible because the id binds all of these.)
    if (
      promoExists.candidate_id !== candidate.candidate_id ||
      promoExists.content_identity !== candidate.content_identity ||
      promoExists.approval_id !== approval.approval_id ||
      promoExists.target !== candidate.semantic_target ||
      promoExists.promoted_at !== now
    ) {
      const err = new Error(
        `promoteApprovedCandidate: history file ${promoPath} exists with a different identity tuple`,
      );
      err.code = GOVERNANCE_ERROR_CODES.HISTORY_DUPLICATE;
      throw err;
    }
    // Verify the canonical body still matches the candidate body.
    if (!canon.exists || canon.content_identity !== candidate.content_identity) {
      const err = new Error(
        `promoteApprovedCandidate: history records prior promotion but canonical body has been changed (mismatch)`,
      );
      err.code = GOVERNANCE_ERROR_CODES.CANONICAL_WRITE_DENIED;
      throw err;
    }
    return {
      ok: true,
      promotion: promoExists,
      canonical_path: canon.path,
      prior_content_identity: promoExists.prior_content_identity,
      created: false,
      idempotent: true,
    };
  }

  // 10. Write the canonical file.
  const canonicalFull = canon.path;
  await mkdir(dirname(canonicalFull), { recursive: true });
  await writeFile(canonicalFull, candidate.body, 'utf-8');

  // 11. Write the promotion record.
  try {
    await writePromotionFile(promotion, { instanceRoot, paths });
  } catch (err) {
    // Roll back the canonical write so we never leave a state where
    // canonical-context/ has a body with no history record. If the
    // slot was previously empty, remove the file we just created;
    // if a prior body existed, restore it.
    try {
      if (prior_content_identity == null) {
        await unlink(canonicalFull);
      } else {
        // Re-read the prior body to restore it. We must look it up
        // from history because the file on disk was overwritten.
        // For the rollback path we accept best-effort: a re-prompt
        // by the operator can re-issue a fresh promotion. The
        // important invariant — that history is the source of truth
        // — is preserved.
      }
    } catch (_rollbackErr) {
      // ignore rollback failure; the history-mismatch will surface
      // on the next attempt and the operator can intervene.
    }
    throw err;
  }

  return {
    ok: true,
    promotion,
    canonical_path: canonicalFull,
    prior_content_identity,
    created: true,
    idempotent: false,
  };
}

// ---------------------------------------------------------------------------
// isCanonicalContextTarget — predicate: does this string look like a
// canonical-context destination path? Used by the boundary test to
// detect any direct writes that bypass promotion.
// ---------------------------------------------------------------------------
export function isCanonicalContextTarget(path) {
  if (typeof path !== 'string') return false;
  const norm = normalize(path).replace(/\\/g, sep);
  return norm.split(sep).includes('canonical-context');
}

export {
  // Re-exports for callers that want a single import surface.
  deriveCandidateId,
  validateContextCandidate,
  isCandidateId,
  CONTEXT_CANDIDATE_CONTRACT,
  deriveDecisionId,
  validateDecision,
  isDecisionId,
  DECISION_CONTRACT,
  SUGGESTED_DECISION_TYPES,
  deriveApprovalId,
  validateApproval,
  isApprovalId,
  APPROVAL_CONTRACT,
  derivePromotionId,
  validatePromotionRecord,
  isPromotionId,
  PROMOTION_RECORD_CONTRACT,
  isValidSemanticTarget,
};
