// W10 — Platform Core / Public / Contracts / Context Candidate
// ============================================================================
// Generic contract for a "context candidate" — a proposed canonical-
// context document/version. A candidate is the FIRST stage of the
// governance flow: an artifact that an actor (human or agent) is
// proposing to promote to canonical truth.
//
// W10 INVARIANTS (binding):
//   - A candidate is NEVER a canonical document. Promoting a candidate
//     to canonical-context/ is a separate operation.
//   - A candidate MAY reference existing evidence (source_record_id,
//     observation_id, interpretation_id, annotation_id) by id. The
//     reference must resolve at promotion time; the candidate does
//     NOT duplicate evidence bodies.
//   - A candidate is identity-derived from
//     (semantic_target, content_identity, author, version, created_at).
//     A retry with the same inputs produces the same id. Two distinct
//     semantic revisions produce distinct ids.
//   - State transitions (draft → proposed) are explicit operations,
//     not side effects of file creation. A file written to
//     records/context/candidates/ starts in state "draft".
//   - Candidates live under records/context/candidates/. They are
//     CLIENT-OWNED. Core never stores concrete candidates under
//     platform-core/, studio/, verticals/, or adapters/.
//
// Core does NOT know:
//   - what a "brand/context.md" semantic target means
//   - what qualifies as a "good" candidate (Studio/Vertical does)
//   - which verticals or templates a candidate must match
//   - whether the proposed body is methodologically sound
//
// Concepts exposed:
//   - candidate_id: opaque id, content-derived (see deriveCandidateId).
//   - semantic_target: opaque path identifying which canonical-
//                      context slot this candidate proposes for
//                      (e.g. "brand/context.md"). Generic to Core;
//                      Studio/Vertical owns the specific values.
//   - content_identity: sha256:<64hex> of the proposed body. The
//                      approval binds to this exact identity.
//   - body: the proposed canonical-context body. Stored as a UTF-8
//          string. Core does not interpret it.
//   - version: a string identifying the candidate's revision. A
//             retry with the same (semantic_target, content_identity,
//             author, version) MUST collide on the same candidate_id.
//   - author: opaque actor id. Same vocabulary as Annotation.author.
//   - state: "draft" | "proposed". Lifecycle comes from
//            platform-core/public/types/lifecycle.js.
//   - evidence_refs: array of opaque references to evidence records.
//                    Each entry has kind+id; allowed kinds are
//                    "source_record" | "observation" |
//                    "interpretation" | "annotation". Promotion MUST
//                    resolve each ref to an existing record.
//   - created_at: ISO-8601 timestamp. NOT in the identity hash
//                (idempotency on retry).
//   - record_version: integer >= 1.
//   - schema_version: pinned, currently 1.

import {
  isOpaqueRef,
} from '../types/approval-gate.js';
import {
  isContentAddress,
  contentAddress,
} from '../types/identity.js';
import { isValidLifecycleState } from '../types/lifecycle.js';

export const CONTEXT_CANDIDATE_CONTRACT = Object.freeze({
  id: 'context-candidate',
  version: '0.1.0-experimental',
  description:
    'Generic contract for a proposed canonical-context document/version. ' +
    'Candidates are the first stage of the governance flow and live ' +
    'under records/context/candidates/. They are NOT canonical until ' +
    'they are explicitly promoted.',
});

export const CANDIDATE_STATES = Object.freeze(['draft', 'proposed']);

export const CANDIDATE_EVIDENCE_KINDS = Object.freeze([
  'source_record',
  'observation',
  'interpretation',
  'annotation',
]);

function isEvidenceKind(kind) {
  return CANDIDATE_EVIDENCE_KINDS.includes(kind);
}

// ---------------------------------------------------------------------------
// canonicalizeEvidenceRefs — deterministic key order for hashing.
// ---------------------------------------------------------------------------
function canonicalizeEvidenceRefs(refs) {
  if (!Array.isArray(refs)) return '[]';
  const sorted = [...refs]
    .map((r) => ({
      kind: typeof r?.kind === 'string' ? r.kind : '',
      id: typeof r?.id === 'string' ? r.id : '',
    }))
    .sort((a, b) => {
      if (a.kind < b.kind) return -1;
      if (a.kind > b.kind) return 1;
      if (a.id < b.id) return -1;
      if (a.id > b.id) return 1;
      return 0;
    });
  return JSON.stringify(sorted);
}

// ---------------------------------------------------------------------------
// deriveCandidateId — content-derived, idempotent.
// Binds: semantic_target, content_identity, author, version, evidence_refs.
// `created_at` is intentionally NOT in the hash (idempotency on retry).
// ---------------------------------------------------------------------------
export function deriveCandidateId(semanticTarget, contentIdentity, author, version, evidenceRefs) {
  if (!isOpaqueRef(semanticTarget)) {
    throw new Error('deriveCandidateId: semanticTarget must be a non-empty string');
  }
  if (!isContentAddress(contentIdentity)) {
    throw new Error('deriveCandidateId: contentIdentity must be sha256:<64hex>');
  }
  if (!isOpaqueRef(author)) {
    throw new Error('deriveCandidateId: author must be a non-empty string');
  }
  if (!isOpaqueRef(version)) {
    throw new Error('deriveCandidateId: version must be a non-empty string');
  }
  if (evidenceRefs != null && !Array.isArray(evidenceRefs)) {
    throw new Error('deriveCandidateId: evidenceRefs must be an array or null');
  }
  const hash = contentAddress(
    `candidate ${semanticTarget} ${contentIdentity} ${author} ${version} ` +
    canonicalizeEvidenceRefs(evidenceRefs || []),
  );
  return `cand-${hash.slice('sha256:'.length)}`;
}

// ---------------------------------------------------------------------------
// isCandidateId — shape check.
// ---------------------------------------------------------------------------
export function isCandidateId(value) {
  return typeof value === 'string' && /^cand-[0-9a-f]{64}$/.test(value);
}

// ---------------------------------------------------------------------------
// validateContextCandidate — shape-only check; no I/O.
// ---------------------------------------------------------------------------
export function validateContextCandidate(c) {
  if (!c || typeof c !== 'object') {
    return { ok: false, reason: 'candidate must be an object' };
  }
  if (!isCandidateId(c.candidate_id)) {
    return { ok: false, reason: 'candidate_id must be a valid candidate_id (cand-<64hex>)' };
  }
  if (!isOpaqueRef(c.semantic_target)) {
    return { ok: false, reason: 'semantic_target must be a non-empty string' };
  }
  if (!isContentAddress(c.content_identity)) {
    return { ok: false, reason: 'content_identity must be sha256:<64hex>' };
  }
  if (typeof c.body !== 'string') {
    return { ok: false, reason: 'body must be a string' };
  }
  if (!isOpaqueRef(c.version)) {
    return { ok: false, reason: 'version must be a non-empty string' };
  }
  if (!isOpaqueRef(c.author)) {
    return { ok: false, reason: 'author must be a non-empty string' };
  }
  if (!isValidLifecycleState(c.state) || !CANDIDATE_STATES.includes(c.state)) {
    return { ok: false, reason: `state must be one of: ${CANDIDATE_STATES.join(', ')}` };
  }
  if (c.evidence_refs != null) {
    if (!Array.isArray(c.evidence_refs)) {
      return { ok: false, reason: 'evidence_refs must be an array when present' };
    }
    for (let i = 0; i < c.evidence_refs.length; i += 1) {
      const r = c.evidence_refs[i];
      if (!r || typeof r !== 'object') {
        return { ok: false, reason: `evidence_refs[${i}] must be an object` };
      }
      if (!isEvidenceKind(r.kind)) {
        return { ok: false, reason: `evidence_refs[${i}].kind must be one of: ${CANDIDATE_EVIDENCE_KINDS.join(', ')}` };
      }
      if (!isOpaqueRef(r.id)) {
        return { ok: false, reason: `evidence_refs[${i}].id must be a non-empty string` };
      }
    }
  }
  if (typeof c.created_at !== 'string' || c.created_at.length === 0) {
    return { ok: false, reason: 'created_at must be a non-empty ISO-8601 string' };
  }
  if (!Number.isInteger(c.record_version) || c.record_version < 1) {
    return { ok: false, reason: 'record_version must be an integer >= 1' };
  }
  if (!Number.isInteger(c.schema_version) || c.schema_version < 1) {
    return { ok: false, reason: 'schema_version must be an integer >= 1' };
  }
  return { ok: true };
}
