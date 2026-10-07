// Phase 6 — Institutional Memory lifecycle.
//
// This module is a governed lifecycle projection over the existing W10
// candidate / decision / approval / promotion records. It does not create a
// second approval authority or a second canonical-memory store.

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { validateDecision } from '../../platform-core/public/contracts/decision.contract.js';
import { validatePromotionRecord } from '../../platform-core/public/contracts/promotion-record.contract.js';
import { readClientIdentity } from '../lib/clientIdentity.js';
import {
  GOVERNANCE_PATHS,
  buildDecision,
  findLatestPromotionForTarget,
  promoteApprovedCandidate,
  readApprovalFile,
  readCandidateFile,
  writeDecisionFile,
} from '../governance/canonicalContextPromotion.js';

export const INSTITUTIONAL_MEMORY_STATES = Object.freeze([
  'candidate',
  'reviewed',
  'accepted',
  'superseded',
  'retired',
]);

export const INSTITUTIONAL_MEMORY_ERROR_CODES = Object.freeze({
  CLIENT_IDENTITY_MISSING: 'CREATIO_OS_MEMORY_CLIENT_IDENTITY_MISSING',
  WRONG_CLIENT: 'CREATIO_OS_MEMORY_WRONG_CLIENT',
  CANDIDATE_NOT_FOUND: 'CREATIO_OS_MEMORY_CANDIDATE_NOT_FOUND',
  REVIEW_INVALID: 'CREATIO_OS_MEMORY_REVIEW_INVALID',
  APPROVAL_INVALID: 'CREATIO_OS_MEMORY_APPROVAL_INVALID',
  SELF_APPROVAL_DENIED: 'CREATIO_OS_MEMORY_SELF_APPROVAL_DENIED',
  LIFECYCLE_INVALID: 'CREATIO_OS_MEMORY_LIFECYCLE_INVALID',
  RECORD_INVALID: 'CREATIO_OS_MEMORY_RECORD_INVALID',
});

function memoryError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function isAutomatedActor(actor) {
  return typeof actor === 'string' && /^(?:agent|codex-agent|claude-agent|ai):/.test(actor);
}

async function verifyClient({ client_slug, instanceRoot }) {
  if (typeof client_slug !== 'string' || client_slug.length === 0) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.CLIENT_IDENTITY_MISSING,
      'client_slug is required for Institutional Memory operations',
    );
  }
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.CLIENT_IDENTITY_MISSING,
      'instanceRoot is required to verify Institutional Memory client isolation',
    );
  }
  const identity = await readClientIdentity(instanceRoot);
  if (!identity?.slug) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.CLIENT_IDENTITY_MISSING,
      'client-identity.json is required for Institutional Memory operations',
    );
  }
  if (identity.slug !== client_slug) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.WRONG_CLIENT,
      'Institutional Memory client_slug does not match the workspace client identity',
      { expected: identity.slug, provided: client_slug },
    );
  }
  return identity;
}

async function readValidatedRecords(dir, validator, recordLabel) {
  let names;
  try {
    names = await readdir(dir);
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.RECORD_INVALID,
      `failed to read ${recordLabel} records: ${error.message}`,
    );
  }

  const records = [];
  for (const name of names.filter((entry) => entry.endsWith('.json')).sort()) {
    const fullPath = join(dir, name);
    let record;
    try {
      record = JSON.parse(await readFile(fullPath, 'utf8'));
    } catch (error) {
      throw memoryError(
        INSTITUTIONAL_MEMORY_ERROR_CODES.RECORD_INVALID,
        `invalid ${recordLabel} record ${fullPath}: ${error.message}`,
      );
    }
    const check = validator(record);
    if (!check.ok) {
      throw memoryError(
        INSTITUTIONAL_MEMORY_ERROR_CODES.RECORD_INVALID,
        `invalid ${recordLabel} record ${fullPath}: ${check.reason}`,
      );
    }
    records.push(record);
  }
  return records;
}

async function readDecisionRecords({ instanceRoot, paths }) {
  return readValidatedRecords(
    join(instanceRoot, paths.DECISIONS_DIR),
    validateDecision,
    'decision',
  );
}

async function readPromotionRecords({ instanceRoot, paths }) {
  return readValidatedRecords(
    join(instanceRoot, paths.HISTORY_DIR),
    validatePromotionRecord,
    'promotion',
  );
}

function sortByCreatedAt(records) {
  return [...records].sort((a, b) => {
    const left = String(a.created_at ?? a.promoted_at ?? '');
    const right = String(b.created_at ?? b.promoted_at ?? '');
    if (left !== right) return left.localeCompare(right);
    return JSON.stringify(a).localeCompare(JSON.stringify(b));
  });
}

function provenanceProjection({ candidate, reviews, promotion, retirement }) {
  return {
    candidate_id: candidate.candidate_id,
    content_identity: candidate.content_identity,
    author: candidate.author,
    evidence_refs: structuredClone(candidate.evidence_refs ?? []),
    review_decision_ids: reviews.map((decision) => decision.decision_id),
    approval_id: promotion?.approval_id ?? null,
    promotion_id: promotion?.promotion_id ?? null,
    prior_content_identity: promotion?.prior_content_identity ?? null,
    retirement_decision_id: retirement?.decision_id ?? null,
  };
}

function historyProjection({ candidate, reviews, promotion, retirement, supersedingPromotion }) {
  const history = [{
    state: 'candidate',
    ref: candidate.candidate_id,
    at: candidate.created_at,
    content_identity: candidate.content_identity,
  }];
  for (const decision of sortByCreatedAt(reviews)) {
    history.push({
      state: 'reviewed',
      ref: decision.decision_id,
      at: decision.created_at,
      decision_type: decision.decision_type,
      actor: decision.actor,
    });
  }
  if (promotion) {
    history.push({
      state: 'accepted',
      ref: promotion.promotion_id,
      at: promotion.promoted_at,
      approval_id: promotion.approval_id,
      prior_content_identity: promotion.prior_content_identity,
    });
  }
  if (supersedingPromotion) {
    history.push({
      state: 'superseded',
      ref: supersedingPromotion.promotion_id,
      at: supersedingPromotion.promoted_at,
      superseded_by_content_identity: supersedingPromotion.content_identity,
    });
  }
  if (retirement) {
    history.push({
      state: 'retired',
      ref: retirement.decision_id,
      at: retirement.created_at,
      actor: retirement.actor,
      rationale: retirement.rationale ?? null,
    });
  }
  return history;
}

async function requireCandidate(candidate_id, { instanceRoot, paths }) {
  const result = await readCandidateFile(candidate_id, { instanceRoot, paths });
  if (!result.ok) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.CANDIDATE_NOT_FOUND,
      `Institutional Memory candidate is unavailable: ${result.reason}`,
    );
  }
  return result.record;
}

export async function projectInstitutionalMemory({
  client_slug,
  candidate_id,
  instanceRoot,
  paths = GOVERNANCE_PATHS,
}) {
  await verifyClient({ client_slug, instanceRoot });
  const candidate = await requireCandidate(candidate_id, { instanceRoot, paths });
  const decisions = await readDecisionRecords({ instanceRoot, paths });
  const promotions = await readPromotionRecords({ instanceRoot, paths });

  const reviews = decisions.filter((decision) => decision.subject === candidate.candidate_id);
  const candidatePromotions = sortByCreatedAt(
    promotions.filter((promotion) => promotion.candidate_id === candidate.candidate_id),
  );
  const promotion = candidatePromotions.at(-1) ?? null;
  const retirement = promotion
    ? sortByCreatedAt(decisions.filter(
      (decision) => decision.subject === promotion.promotion_id && decision.decision_type === 'retire',
    )).at(-1) ?? null
    : null;

  let state = reviews.length > 0 ? 'reviewed' : 'candidate';
  let supersedingPromotion = null;
  if (promotion) {
    const latestForTarget = await findLatestPromotionForTarget(candidate.semantic_target, {
      instanceRoot,
      paths,
    });
    if (retirement) {
      state = 'retired';
    } else if (latestForTarget && latestForTarget.promotion_id !== promotion.promotion_id) {
      state = 'superseded';
      supersedingPromotion = latestForTarget;
    } else {
      state = 'accepted';
    }
  }

  return {
    state,
    client_slug,
    candidate_id: candidate.candidate_id,
    semantic_target: candidate.semantic_target,
    content_identity: candidate.content_identity,
    candidate_state: candidate.state,
    retrievable: state === 'accepted',
    promotion,
    superseded_by: supersedingPromotion,
    retirement,
    provenance: provenanceProjection({ candidate, reviews, promotion, retirement }),
    history: historyProjection({
      candidate,
      reviews,
      promotion,
      retirement,
      supersedingPromotion,
    }),
    constraints: {
      does_not_authorize_execution: true,
      does_not_change_readiness: true,
      does_not_auto_promote_agent_output: true,
    },
  };
}

export async function reviewInstitutionalMemory({
  client_slug,
  candidate_id,
  actor,
  decision_type,
  rationale = null,
  now,
  instanceRoot,
  paths = GOVERNANCE_PATHS,
}) {
  await verifyClient({ client_slug, instanceRoot });
  const candidate = await requireCandidate(candidate_id, { instanceRoot, paths });

  if (decision_type === 'approve' && isAutomatedActor(candidate.author) && actor === candidate.author) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.SELF_APPROVAL_DENIED,
      `agent ${actor} cannot approve its own Institutional Memory candidate`,
    );
  }

  const decision = buildDecision({
    subject: candidate.candidate_id,
    actor,
    decision_type,
    rationale,
    now,
  });
  await writeDecisionFile(decision, { instanceRoot, paths });

  const projection = await projectInstitutionalMemory({
    client_slug,
    candidate_id,
    instanceRoot,
    paths,
  });
  return { ...projection, decision };
}

export async function acceptInstitutionalMemory({
  client_slug,
  candidate_id,
  decision_id,
  approval_id,
  now,
  instanceRoot,
  paths = GOVERNANCE_PATHS,
}) {
  await verifyClient({ client_slug, instanceRoot });
  const candidate = await requireCandidate(candidate_id, { instanceRoot, paths });
  const current = await projectInstitutionalMemory({
    client_slug,
    candidate_id,
    instanceRoot,
    paths,
  });

  if (current.state === 'accepted') {
    return {
      ...current,
      created: false,
      idempotent: true,
    };
  }
  if (current.state === 'superseded' || current.state === 'retired') {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.LIFECYCLE_INVALID,
      `cannot accept Institutional Memory in terminal state ${current.state}`,
    );
  }

  const decisions = await readDecisionRecords({ instanceRoot, paths });
  const decision = decisions.find((item) => item.decision_id === decision_id);
  if (!decision || decision.subject !== candidate.candidate_id || decision.decision_type !== 'approve') {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.REVIEW_INVALID,
      'accepted Institutional Memory requires an approve decision bound to the candidate',
    );
  }
  if (isAutomatedActor(candidate.author) && decision.actor === candidate.author) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.SELF_APPROVAL_DENIED,
      `agent ${candidate.author} cannot approve its own Institutional Memory candidate`,
    );
  }

  const approvalResult = await readApprovalFile(approval_id, { instanceRoot, paths });
  if (!approvalResult.ok) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.APPROVAL_INVALID,
      `accepted Institutional Memory requires a valid approval: ${approvalResult.reason}`,
    );
  }
  const approval = approvalResult.record;
  if (
    approval.candidate_id !== candidate.candidate_id
    || approval.content_identity !== candidate.content_identity
  ) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.APPROVAL_INVALID,
      'approval must bind the exact Institutional Memory candidate identity',
    );
  }
  if (isAutomatedActor(candidate.author) && approval.actor === candidate.author) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.SELF_APPROVAL_DENIED,
      `agent ${candidate.author} cannot approve its own Institutional Memory candidate`,
    );
  }

  const promotionResult = await promoteApprovedCandidate({
    candidate_id: candidate.candidate_id,
    approval_id: approval.approval_id,
    now,
    instanceRoot,
    paths,
  });
  const projection = await projectInstitutionalMemory({
    client_slug,
    candidate_id,
    instanceRoot,
    paths,
  });
  return {
    ...projection,
    created: promotionResult.created,
    idempotent: promotionResult.idempotent,
  };
}

export async function retireInstitutionalMemory({
  client_slug,
  candidate_id,
  actor,
  rationale = null,
  now,
  instanceRoot,
  paths = GOVERNANCE_PATHS,
}) {
  const current = await projectInstitutionalMemory({
    client_slug,
    candidate_id,
    instanceRoot,
    paths,
  });
  if (current.state !== 'accepted' || !current.promotion) {
    throw memoryError(
      INSTITUTIONAL_MEMORY_ERROR_CODES.LIFECYCLE_INVALID,
      `only accepted Institutional Memory can be retired (current state: ${current.state})`,
    );
  }

  const decision = buildDecision({
    subject: current.promotion.promotion_id,
    actor,
    decision_type: 'retire',
    rationale,
    now,
  });
  await writeDecisionFile(decision, { instanceRoot, paths });

  const projection = await projectInstitutionalMemory({
    client_slug,
    candidate_id,
    instanceRoot,
    paths,
  });
  return { ...projection, decision };
}
