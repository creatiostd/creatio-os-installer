// Phase 6 / P6-WU3 — governed Institutional Memory lifecycle view.
//
// Read-only by construction: this module imports only filesystem read APIs.
// It projects explicitly requested semantic targets and candidate references
// across the existing governance chain without acquiring promotion authority.

import { readFile, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';

import {
  INSTITUTIONAL_MEMORY_STATUS,
  CONTEXT_MEMORY_ERROR_CODES,
  validateInstitutionalMemoryRequest,
  validateInstitutionalMemoryView,
} from '../../platform-core/public/contracts/context-memory.contract.js';
import {
  isCandidateId,
  validateContextCandidate,
} from '../../platform-core/public/contracts/context-candidate.contract.js';
import {
  isDecisionId,
  validateDecision,
} from '../../platform-core/public/contracts/decision.contract.js';
import {
  isApprovalId,
  validateApproval,
} from '../../platform-core/public/contracts/approval.contract.js';
import {
  isPromotionId,
  validatePromotionRecord,
} from '../../platform-core/public/contracts/promotion-record.contract.js';
import { contentAddress } from '../../platform-core/public/types/identity.js';
import { GOVERNANCE_PATHS } from '../governance/canonicalContextPromotion.js';
import { readClientIdentity } from '../lib/clientIdentity.js';

export const INSTITUTIONAL_MEMORY_ERROR_CODES = Object.freeze({
  ...CONTEXT_MEMORY_ERROR_CODES,
  CLIENT_IDENTITY_MISSING: 'CREATIO_OS_MEMORY_CLIENT_IDENTITY_MISSING',
  CLIENT_IDENTITY_MISMATCH: 'CREATIO_OS_MEMORY_CLIENT_IDENTITY_MISMATCH',
  PATH_ESCAPE: 'CREATIO_OS_MEMORY_PATH_ESCAPE',
  SCAN_BUDGET_EXCEEDED: 'CREATIO_OS_MEMORY_SCAN_BUDGET_EXCEEDED',
  CONTENT_BUDGET_EXCEEDED: 'CREATIO_OS_MEMORY_CONTENT_BUDGET_EXCEEDED',
  RECORD_INVALID: 'CREATIO_OS_MEMORY_RECORD_INVALID',
  RESULT_INVALID: 'CREATIO_OS_MEMORY_RESULT_INVALID',
});

function memoryError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canonicalize(value[key]);
    }
    return out;
  }
  return value;
}

function stableStringify(value) {
  return JSON.stringify(canonicalize(value));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function isOutsideRoot(root, candidate) {
  const rel = relative(root, candidate);
  return rel === '..' || rel.startsWith('../') || isAbsolute(rel);
}

async function containedRealpath(instanceRootReal, relativePath, { allowMissing = false } = {}) {
  const lexical = resolve(instanceRootReal, relativePath);
  if (isOutsideRoot(instanceRootReal, lexical)) {
    throw memoryError(INSTITUTIONAL_MEMORY_ERROR_CODES.PATH_ESCAPE, 'memory read escaped instanceRoot');
  }
  try {
    const physical = await realpath(lexical);
    if (isOutsideRoot(instanceRootReal, physical)) {
      throw memoryError(INSTITUTIONAL_MEMORY_ERROR_CODES.PATH_ESCAPE, 'memory read resolved outside instanceRoot');
    }
    return physical;
  } catch (error) {
    if (allowMissing && error?.code === 'ENOENT') return null;
    throw error;
  }
}

function semanticTargetValid(target) {
  if (typeof target !== 'string' || target.length === 0) return false;
  if (target.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(target)) return false;
  return !target.replace(/\\/g, '/').split('/').some((part) => part === '' || part === '.' || part === '..');
}

async function listValidatedRecords({
  instanceRootReal,
  relativeDir,
  idFromFilename,
  validator,
  scan,
}) {
  const physicalDir = await containedRealpath(instanceRootReal, relativeDir, { allowMissing: true });
  if (physicalDir == null) return [];
  const names = (await readdir(physicalDir)).sort();
  const candidateNames = names.filter((name) => idFromFilename(name) != null);
  scan.count += candidateNames.length;
  if (scan.count > scan.limit) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.SCAN_BUDGET_EXCEEDED,
      'institutional memory scan exceeds budget.max_scan_records',
      { scanned_records: scan.count, max_scan_records: scan.limit },
    );
  }
  const records = [];
  for (const name of candidateNames) {
    const physical = await containedRealpath(instanceRootReal, join(relativeDir, name));
    let parsed;
    try {
      parsed = JSON.parse(await readFile(physical, 'utf8'));
    } catch (cause) {
      throw memoryError(INSTITUTIONAL_MEMORY_ERROR_CODES.RECORD_INVALID, 'governance record is not valid JSON', {
        record_ref: idFromFilename(name),
        cause_code: cause?.code ?? null,
      });
    }
    const checked = validator(parsed);
    if (!checked.ok) {
      throw memoryError(INSTITUTIONAL_MEMORY_ERROR_CODES.RECORD_INVALID, 'governance record failed contract validation', {
        record_ref: idFromFilename(name),
        reason: checked.reason,
      });
    }
    records.push(parsed);
  }
  return records;
}

function idFilenameParser(prefix, predicate) {
  return (name) => {
    if (typeof name !== 'string' || !name.endsWith('.json')) return null;
    const id = name.slice(0, -5);
    return id.startsWith(prefix) && predicate(id) ? id : null;
  };
}

async function readCandidateByRef(instanceRootReal, candidateId, scan) {
  if (!isCandidateId(candidateId)) {
    return { ok: false, reason: 'candidate_ref_invalid', candidate_id: candidateId };
  }
  scan.count += 1;
  if (scan.count > scan.limit) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.SCAN_BUDGET_EXCEEDED,
      'institutional memory scan exceeds budget.max_scan_records',
      { scanned_records: scan.count, max_scan_records: scan.limit },
    );
  }
  const relativePath = join(GOVERNANCE_PATHS.CANDIDATES_DIR, `${candidateId}.json`);
  const physical = await containedRealpath(instanceRootReal, relativePath, { allowMissing: true });
  if (physical == null) return { ok: false, reason: 'candidate_not_found', candidate_id: candidateId };
  let parsed;
  try {
    parsed = JSON.parse(await readFile(physical, 'utf8'));
  } catch {
    return { ok: false, reason: 'candidate_invalid_json', candidate_id: candidateId };
  }
  const checked = validateContextCandidate(parsed);
  if (!checked.ok) return { ok: false, reason: 'candidate_contract_invalid', candidate_id: candidateId };
  return { ok: true, record: parsed };
}

async function readCanonicalTarget(instanceRootReal, target, byteBudget) {
  if (!semanticTargetValid(target)) {
    throw memoryError(INSTITUTIONAL_MEMORY_ERROR_CODES.MEMORY_REQUEST_INVALID, 'invalid semantic target');
  }
  const relativePath = join(GOVERNANCE_PATHS.CANONICAL_CONTEXT_DIR, target);
  const physical = await containedRealpath(instanceRootReal, relativePath, { allowMissing: true });
  if (physical == null) return { exists: false, body: null, content_identity: null, byte_length: 0 };
  const body = await readFile(physical, 'utf8');
  const byteLength = Buffer.byteLength(body, 'utf8');
  byteBudget.used += byteLength;
  if (byteBudget.used > byteBudget.limit) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.CONTENT_BUDGET_EXCEEDED,
      'canonical memory content exceeds budget.max_total_bytes',
      { selected_bytes: byteBudget.used, max_total_bytes: byteBudget.limit },
    );
  }
  return {
    exists: true,
    body,
    content_identity: contentAddress(body),
    byte_length: byteLength,
  };
}

function comparePromotion(a, b) {
  return String(a.promoted_at).localeCompare(String(b.promoted_at))
    || a.promotion_id.localeCompare(b.promotion_id);
}

function compareRecordTime(a, b) {
  return String(a.created_at).localeCompare(String(b.created_at))
    || stableStringify(a).localeCompare(stableStringify(b));
}

function publicPromotion(record, state, supersededBy = null) {
  return {
    promotion_id: record.promotion_id,
    candidate_id: record.candidate_id,
    approval_id: record.approval_id,
    content_identity: record.content_identity,
    prior_content_identity: record.prior_content_identity,
    promoted_at: record.promoted_at,
    state,
    superseded_by_ref: supersededBy,
  };
}

function lifecycleForCandidate(candidate, decisions, approvals, promotions, latestPromotion) {
  const candidatePromotions = promotions.filter((item) => item.candidate_id === candidate.candidate_id);
  const matchingApprovals = approvals.filter(
    (item) => item.candidate_id === candidate.candidate_id && item.content_identity === candidate.content_identity,
  );
  const staleApprovals = approvals.filter(
    (item) => item.candidate_id === candidate.candidate_id && item.content_identity !== candidate.content_identity,
  );
  let state = candidate.state === 'draft' ? 'draft' : 'proposed_pending_decision';
  if (decisions.length > 0) state = 'decision_recorded';
  if (matchingApprovals.length > 0) state = 'approved_pending_promotion';
  if (candidatePromotions.length > 0) {
    state = latestPromotion?.candidate_id === candidate.candidate_id
      && latestPromotion?.content_identity === candidate.content_identity
      ? 'promoted_current'
      : 'promoted_superseded';
  }
  return { state, matchingApprovals, staleApprovals };
}

function enforceRecordOutputBudget(count, budget) {
  if (count > budget.max_total_records) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.MEMORY_REQUEST_INVALID,
      'institutional memory output exceeds budget.max_total_records',
      { selected_records: count, max_total_records: budget.max_total_records },
    );
  }
}

export async function readInstitutionalMemory({ instanceRoot, request }) {
  const requestCheck = validateInstitutionalMemoryRequest(request);
  if (!requestCheck.ok) {
    throw memoryError(INSTITUTIONAL_MEMORY_ERROR_CODES.MEMORY_REQUEST_INVALID, requestCheck.reason);
  }

  const instanceRootReal = await realpath(instanceRoot);
  const identity = await readClientIdentity(instanceRootReal);
  if (!identity?.slug) {
    throw memoryError(INSTITUTIONAL_MEMORY_ERROR_CODES.CLIENT_IDENTITY_MISSING, 'client identity is missing');
  }
  if (identity.slug !== request.client_slug) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.CLIENT_IDENTITY_MISMATCH,
      'memory request client_slug does not match instance identity',
      { requested_client_slug: request.client_slug, actual_client_slug: identity.slug },
    );
  }

  const targets = [...request.semantic_targets].sort();
  const candidateRefs = [...request.candidate_refs].sort();
  const scan = { count: 0, limit: request.budget.max_scan_records };
  const byteBudget = { used: 0, limit: request.budget.max_total_bytes };

  const promotions = await listValidatedRecords({
    instanceRootReal,
    relativeDir: GOVERNANCE_PATHS.HISTORY_DIR,
    idFromFilename: idFilenameParser('promo-', isPromotionId),
    validator: validatePromotionRecord,
    scan,
  });
  const decisions = candidateRefs.length === 0 ? [] : await listValidatedRecords({
    instanceRootReal,
    relativeDir: GOVERNANCE_PATHS.DECISIONS_DIR,
    idFromFilename: idFilenameParser('dec-', isDecisionId),
    validator: validateDecision,
    scan,
  });
  const approvals = candidateRefs.length === 0 ? [] : await listValidatedRecords({
    instanceRootReal,
    relativeDir: GOVERNANCE_PATHS.APPROVALS_DIR,
    idFromFilename: idFilenameParser('appr-', isApprovalId),
    validator: validateApproval,
    scan,
  });

  const publicTargets = [];
  let selectedRecordCount = 0;
  let attention = false;
  for (const target of targets) {
    const targetPromotions = promotions.filter((item) => item.target === target).sort(comparePromotion);
    const latest = targetPromotions.at(-1) ?? null;
    const canonical = await readCanonicalTarget(instanceRootReal, target, byteBudget);
    let state = 'unpromoted';
    if (latest) {
      state = canonical.exists && canonical.content_identity === latest.content_identity ? 'current' : 'drifted';
    } else if (!canonical.exists) {
      state = 'absent';
    }
    if (state === 'drifted') attention = true;

    const older = targetPromotions.slice(0, -1).reverse();
    const visibleOlder = older.slice(0, request.budget.max_records_per_target);
    const superseded = visibleOlder.map((record, index) => {
      const replacement = index === 0 ? latest : visibleOlder[index - 1];
      return publicPromotion(record, 'superseded', replacement?.promotion_id ?? null);
    });
    const currentPromotion = latest == null ? null : publicPromotion(latest, 'current');
    selectedRecordCount += (currentPromotion ? 1 : 0) + superseded.length;
    enforceRecordOutputBudget(selectedRecordCount, request.budget);

    publicTargets.push({
      semantic_target: target,
      state,
      canonical: {
        exists: canonical.exists,
        content_identity: canonical.content_identity,
        content: canonical.body,
        byte_length: canonical.byte_length,
      },
      current_promotion: currentPromotion,
      superseded_promotions: superseded,
      omitted_superseded_count: Math.max(0, older.length - visibleOlder.length),
      drift: state === 'drifted' ? {
        expected_content_identity: latest.content_identity,
        observed_content_identity: canonical.content_identity,
        reason: canonical.exists ? 'canonical_content_identity_mismatch' : 'canonical_content_missing',
      } : null,
    });
  }

  const rejected = [];
  const publicCandidates = [];
  for (const candidateId of candidateRefs) {
    const loaded = await readCandidateByRef(instanceRootReal, candidateId, scan);
    if (!loaded.ok) {
      rejected.push({ candidate_id: candidateId, reason: loaded.reason });
      attention = true;
      continue;
    }
    const candidate = loaded.record;
    if (!targets.includes(candidate.semantic_target)) {
      rejected.push({ candidate_id: candidateId, reason: 'candidate_target_not_requested' });
      attention = true;
      continue;
    }
    const candidateDecisions = decisions.filter((item) => item.subject === candidateId).sort(compareRecordTime);
    const candidateApprovals = approvals.filter((item) => item.candidate_id === candidateId).sort(compareRecordTime);
    const targetPromotions = promotions.filter((item) => item.target === candidate.semantic_target).sort(comparePromotion);
    const latestPromotion = targetPromotions.at(-1) ?? null;
    const lifecycle = lifecycleForCandidate(
      candidate,
      candidateDecisions,
      candidateApprovals,
      targetPromotions,
      latestPromotion,
    );
    selectedRecordCount += 1 + candidateDecisions.length + candidateApprovals.length;
    enforceRecordOutputBudget(selectedRecordCount, request.budget);
    publicCandidates.push({
      candidate_id: candidate.candidate_id,
      semantic_target: candidate.semantic_target,
      content_identity: candidate.content_identity,
      version: candidate.version,
      author: candidate.author,
      candidate_state: candidate.state,
      lifecycle_state: lifecycle.state,
      evidence_refs: [...(candidate.evidence_refs ?? [])],
      created_at: candidate.created_at,
      decisions: candidateDecisions.map((record) => ({
        decision_id: record.decision_id,
        actor: record.actor,
        decision_type: record.decision_type,
        rationale: record.rationale,
        created_at: record.created_at,
      })),
      approvals: lifecycle.matchingApprovals.map((record) => ({
        approval_id: record.approval_id,
        actor: record.actor,
        scope: record.scope,
        content_identity: record.content_identity,
        created_at: record.created_at,
        freshness: 'current',
      })),
      stale_approvals: lifecycle.staleApprovals.map((record) => ({
        approval_id: record.approval_id,
        content_identity: record.content_identity,
        created_at: record.created_at,
        freshness: 'stale',
      })),
      promotion_refs: targetPromotions
        .filter((record) => record.candidate_id === candidateId)
        .map((record) => record.promotion_id),
    });
  }

  const resultCore = {
    status: attention ? INSTITUTIONAL_MEMORY_STATUS.ATTENTION : INSTITUTIONAL_MEMORY_STATUS.READY,
    client_slug: request.client_slug,
    task_ref: request.task_ref,
    targets: publicTargets,
    candidates: publicCandidates.sort((a, b) => a.candidate_id.localeCompare(b.candidate_id)),
    rejected: rejected.sort((a, b) => a.candidate_id.localeCompare(b.candidate_id)),
    provenance: {
      request_id: request.request_id,
      provenance_ref: request.provenance_ref,
      declared_at: request.declared_at,
      governance_chain: 'evidence->candidate->decision->approval->promotion->canonical-context',
      canonical_writer: 'src/governance/canonicalContextPromotion.js#promoteApprovedCandidate',
      auto_promotion: false,
    },
    budget: {
      limits: { ...request.budget },
      accounting: {
        requested_targets: targets.length,
        requested_candidates: candidateRefs.length,
        selected_records: selectedRecordCount,
        selected_bytes: byteBudget.used,
        scanned_records: scan.count,
      },
    },
  };
  const viewId = contentAddress(stableStringify({ request: canonicalize(request), result: resultCore }));
  const result = { view_id: `memory-${viewId.slice('sha256:'.length)}`, ...resultCore };
  const checked = validateInstitutionalMemoryView(result);
  if (!checked.ok) {
    throw memoryError(INSTITUTIONAL_MEMORY_ERROR_CODES.RESULT_INVALID, checked.reason);
  }
  return deepFreeze(result);
}
