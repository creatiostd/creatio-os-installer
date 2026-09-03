// PO2 — src/product-operations/readiness.js
// ============================================================================
// Context Readiness evaluator (Product Operations V1 / PO2).
//
// Public entrypoint: `evaluateWorkReadiness({ instanceRoot, workId, requirements, inputs, verticalAdapter })`.
//
// PO2 freezes the 3-state readiness vocabulary from PO0 §16.2:
//   READY            — all REQUIRED satisfied AND no RECOMMENDED gaps
//   READY_WITH_GAPS  — all REQUIRED satisfied AND >=1 RECOMMENDED gap
//   BLOCKED          — >=1 REQUIRED unsatisfied OR >=1 INVALID requirement
//
// Hard invariants (PO0 §16.4 + directive §25):
//   - Readiness does NOT promote Context.
//   - Readiness does NOT demote Context.
//   - Readiness does NOT turn file presence into authority. A W3
//     scaffold body without a W10 promotion record is NOT satisfied.
//   - Readiness does NOT mutate any authoritative state. It reads
//     only.
//   - Readiness is derived and rebuildable. By default it is NOT
//     persisted; see §49 of the directive.
//
// Authority surfaces consumed (READ-ONLY):
//   - PO1 workModel.getWork              (Work record)
//   - governance canonicalContextPromotion.readCanonicalFile
//                                       (current canonical body)
//   - governance canonicalContextPromotion.findLatestPromotionForTarget
//                                       (latest W10 promotion)
//   - governance canonicalContextPromotion.listGovernedTargets
//                                       (governed set)
//   - intake derivedEvidenceIndex.loadRecordsFromDir
//                                       (source/observation/interpretation records)
//   - resolution installedState.readInstalledState
//                                       (managed installed verticals)
//
// PO2 does NOT import from platform-core/internal/**. The dependency
// direction is Product Operations → Foundation public surfaces only
// (PO0 §26).
// ============================================================================

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getWork } from './workModel.js';
import {
  readCanonicalFile,
  findLatestPromotionForTarget,
  listGovernedTargets,
  GOVERNANCE_PATHS,
} from '../governance/canonicalContextPromotion.js';
import { loadRecordsFromDir } from '../intake/derivedEvidenceIndex.js';
import { readInstalledState } from '../resolution/installedState.js';
import {
  validateRequirementSet,
  extractRequirementsFromVerticalAdapter,
} from './requirementModel.js';

// ---------------------------------------------------------------------------
// Closed state set (PO0 §16.2 frozen at V1 by PO2).
// ---------------------------------------------------------------------------

export const READINESS_SCHEMA_VERSION = 1;

export const READINESS_STATES = Object.freeze([
  'READY',
  'READY_WITH_GAPS',
  'BLOCKED',
]);

// Closed evaluator outcomes. The aggregator is a deterministic, total
// function over these.
const EVAL_OUTCOMES = Object.freeze({
  SATISFIED: 'SATISFIED',
  UNSATISFIED: 'UNSATISFIED',
  INVALID: 'INVALID',
  UNSUPPORTED_KIND: 'UNSUPPORTED_KIND',
});

export const READINESS_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'CREATIO_OS_READINESS_INVALID_INPUT',
  WORK_NOT_FOUND: 'CREATIO_OS_WORK_NOT_FOUND',
  CORRUPT_AUTHORITY_STATE: 'CREATIO_OS_CORRUPT_AUTHORITY_STATE',
  UNSUPPORTED_SCHEMA: 'CREATIO_OS_UNSUPPORTED_SCHEMA',
});

// ---------------------------------------------------------------------------
// Path safety. PO2 does no writes, but it does read from authoritative
// dirs. All paths are joined under instanceRoot by the live modules;
// PO2 only reads from known constants.
// ---------------------------------------------------------------------------

const EVIDENCE_ROOT = 'records/evidence';
const MANAGED_MANIFESTS_DIR = 'managed/manifests';
const MANAGED_VERTICALS_DIR = 'managed/verticals';

// ---------------------------------------------------------------------------
// Per-kind evaluators. Each is pure-with-respect-to-authority: it
// returns a frozen { outcome, detail } for one Requirement. It MUST
// NOT write anything. It MUST surface CORRUPT_AUTHORITY_STATE
// truthfully (it does not collapse into UNSATISFIED).
// ---------------------------------------------------------------------------

// CONTEXT requirement: target is a canonical-context path (e.g.
// "brand/voice"). SATISFIED iff the target is in the GOVERNED set
// (i.e. a W10 promotion exists for the latest content_identity of
// the current canonical body). INITIALIZED_TEMPLATE (file present,
// no promotion) is UNSATISFIED. Missing file is UNSATISFIED.
// Mismatch between the current canonical body and the latest
// promotion record's content_identity is CORRUPT_AUTHORITY_STATE
// (→ INVALID).
async function evaluateContextRequirement(req, { instanceRoot }) {
  const target = req.target;
  // Current body (may be missing).
  const canon = await readCanonicalFile(target, { instanceRoot });
  if (!canon.ok) {
    return {
      outcome: EVAL_OUTCOMES.INVALID,
      detail: { reason: 'corrupt_authority_state', context: canon.reason || 'unknown' },
    };
  }
  if (!canon.exists) {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'missing', target },
    };
  }
  // File present — but is it governed?
  const promotion = await findLatestPromotionForTarget(target, { instanceRoot });
  if (promotion == null) {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'initialized_template', target, contentIdentity: canon.content_identity },
    };
  }
  // Body and promotion must agree on content_identity.
  if (
    typeof promotion.content_identity === 'string' &&
    promotion.content_identity !== canon.content_identity
  ) {
    return {
      outcome: EVAL_OUTCOMES.INVALID,
      detail: {
        reason: 'corrupt_authority_state',
        target,
        canonicalContentIdentity: canon.content_identity,
        promotionContentIdentity: promotion.content_identity,
      },
    };
  }
  return {
    outcome: EVAL_OUTCOMES.SATISFIED,
    detail: {
      target,
      contentIdentity: canon.content_identity,
      promotionId: promotion.promotion_id || null,
    },
  };
}

// EVIDENCE requirement: target is a content-identity (sha256:<64hex>)
// OR a record-id (source_record_id / observation_id /
// interpretation_id) belonging to an authoritative Evidence record
// under records/evidence/. Raw source-material files do NOT count.
//
// Discovery: load all source_record / observation / interpretation
// files once and match by content_identity or by id. PO2 does NOT
// depend on the derived/evidence-index (which is non-authoritative
// per W9); it walks records/evidence/ directly.
async function evaluateEvidenceRequirement(req, { instanceRoot }) {
  const target = req.target;
  // We accept either a sha256:hex content-identity OR a record-id
  // (cand-, obs-, intp-, sr- prefixed, per the Foundation contract
  // helpers used by W9). We look at all three directories and
  // collect authoritative records.
  const evidenceRoot = join(instanceRoot, EVIDENCE_ROOT);
  let entries;
  try {
    entries = await readdir(evidenceRoot, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return {
        outcome: EVAL_OUTCOMES.UNSATISFIED,
        detail: { reason: 'no_evidence', target },
      };
    }
    return {
      outcome: EVAL_OUTCOMES.INVALID,
      detail: { reason: 'corrupt_authority_state', context: err.message },
    };
  }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const dir = join(evidenceRoot, e.name);
    const res = await loadRecordsFromDir(dir);
    if (res.errors && res.errors.length > 0) {
      return {
        outcome: EVAL_OUTCOMES.INVALID,
        detail: {
          reason: 'corrupt_authority_state',
          dir: e.name,
          firstError: res.errors[0],
        },
      };
    }
    for (const rec of res.records) {
      if (
        rec &&
        (rec.content_identity === target || rec.id === target ||
          rec.observation_id === target || rec.interpretation_id === target ||
          rec.source_record_id === target)
      ) {
        return {
          outcome: EVAL_OUTCOMES.SATISFIED,
          detail: {
            target,
            matchedKind: e.name,
            matchedId:
              rec.id || rec.observation_id || rec.interpretation_id ||
              rec.source_record_id || null,
          },
        };
      }
    }
  }
  return {
    outcome: EVAL_OUTCOMES.UNSATISFIED,
    detail: { reason: 'no_matching_evidence', target },
  };
}

// INPUT requirement: target is a key in the supplied `inputs` map.
// INPUT does NOT promote Context, does NOT create Evidence, does NOT
// mutate Work. It is a thin explicit-supplied-value satisfaction.
function evaluateInputRequirement(req, { inputs }) {
  const key = req.target;
  if (!inputs || typeof inputs !== 'object') {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'no_inputs_supplied', target: key },
    };
  }
  const v = inputs[key];
  if (v === undefined || v === null) {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'input_missing', target: key },
    };
  }
  if (typeof v === 'string' && v.length === 0) {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'input_empty', target: key },
    };
  }
  return {
    outcome: EVAL_OUTCOMES.SATISFIED,
    detail: { target: key, inputType: Array.isArray(v) ? 'array' : typeof v },
  };
}

// INSTALLED_PACKAGE requirement: target is a vertical_id. SATISFIED
// iff a W13 install record exists at managed/manifests/<id>.json AND
// the install record parses AND its status is 'installed' (not
// 'blocked' or 'missing'). _stage_* and _prev_* scratch / backup
// directories are EXPLICITLY excluded.
async function evaluateInstalledPackageRequirement(req, { instanceRoot }) {
  const verticalId = req.target;
  // verticalId is already constrained to the safe regex in
  // requirementModel.js; it cannot contain '..' or '/'.
  // Stage/prev exclusion: a malicious or accidental id like
  // "_stage_foo" would have to pass the safe regex first (it does
  // — but a leading underscore is allowed). We add an explicit
  // secondary check here.
  if (verticalId.startsWith('_stage_') || verticalId.startsWith('_prev_')) {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'not_installed', target: verticalId, note: 'stage_or_prev_excluded' },
    };
  }
  const manifestPath = join(instanceRoot, MANAGED_MANIFESTS_DIR, `${verticalId}.json`);
  let raw;
  try {
    raw = await readFile(manifestPath, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return {
        outcome: EVAL_OUTCOMES.UNSATISFIED,
        detail: { reason: 'not_installed', target: verticalId },
      };
    }
    return {
      outcome: EVAL_OUTCOMES.INVALID,
      detail: { reason: 'corrupt_authority_state', context: err.message },
    };
  }
  let rec;
  try {
    rec = JSON.parse(raw);
  } catch {
    return {
      outcome: EVAL_OUTCOMES.INVALID,
      detail: { reason: 'corrupt_authority_state', context: 'install_record_not_json' },
    };
  }
  if (rec.status !== 'installed') {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'not_installed', target: verticalId, status: rec.status || null },
    };
  }
  // Confirm that the installed state also lists the package. This
  // protects against an install record that names a package whose
  // files were not actually landed. The W11 public surface reports
  // installed packages via `installed_artifacts` entries whose
  // `kind` is `package:<id>`. We use that as the cross-check.
  // `readInstalledState` may throw (e.g. CREATIO_INSTANCE_LAYOUT_MISSING)
  // if `instance.json` is absent — we treat that as "not installed
  // from the broader state view" and surface it as UNSATISFIED, NOT
  // INVALID, because a missing layout is normal at pre-bootstrap and
  // the manifest record on its own is not authoritative.
  let installed = null;
  try {
    installed = await readInstalledState({ instanceRoot, registry: null });
  } catch (err) {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'not_installed', target: verticalId, note: 'installed_state_unreadable', context: err && err.message ? err.message : 'unknown' },
    };
  }
  const artifacts = installed && Array.isArray(installed.installed_artifacts)
    ? installed.installed_artifacts
    : [];
  const matched = artifacts.find((a) => a && a.kind === `package:${verticalId}`);
  if (!matched) {
    return {
      outcome: EVAL_OUTCOMES.UNSATISFIED,
      detail: { reason: 'not_installed', target: verticalId, note: 'manifest_record_only' },
    };
  }
  return {
    outcome: EVAL_OUTCOMES.SATISFIED,
    detail: { target: verticalId, installRecordId: rec.install_record_id || null, contentIdentity: matched.content_identity || null },
  };
}

// Dispatcher.
async function evaluateRequirement(req, ctx) {
  switch (req.kind) {
    case 'CONTEXT':
      return evaluateContextRequirement(req, ctx);
    case 'EVIDENCE':
      return evaluateEvidenceRequirement(req, ctx);
    case 'INPUT':
      return evaluateInputRequirement(req, ctx);
    case 'INSTALLED_PACKAGE':
      return evaluateInstalledPackageRequirement(req, ctx);
    default:
      return {
        outcome: EVAL_OUTCOMES.UNSUPPORTED_KIND,
        detail: { reason: 'unsupported_kind', kind: req.kind },
      };
  }
}

// ---------------------------------------------------------------------------
// Aggregator. Deterministic, single pass, total.
//
// Rules (PO0 §16.2 + directive §21, §46, §47):
//   - ANY UNSUPPORTED_KIND OR INVALID outcome  → BLOCKED, included in blockers
//   - ANY REQUIRED UNSATISFIED                  → BLOCKED, included in blockers
//   - ELSE if ANY RECOMMENDED UNSATISFIED       → READY_WITH_GAPS, included in gaps
//   - ELSE                                        → READY
//
// All lists are sorted by requirementId for stable output.
// ---------------------------------------------------------------------------

function aggregate(perRequirement) {
  const satisfied = [];
  const missing = [];
  const blocking = [];
  const gaps = [];
  let anyInvalid = false;
  for (const r of perRequirement) {
    const { outcome, requirement, detail } = r;
    if (outcome === EVAL_OUTCOMES.SATISFIED) {
      satisfied.push({ requirementId: requirement.requirementId, kind: requirement.kind, target: requirement.target });
      continue;
    }
    if (outcome === EVAL_OUTCOMES.INVALID || outcome === EVAL_OUTCOMES.UNSUPPORTED_KIND) {
      anyInvalid = true;
      blocking.push({
        requirementId: requirement.requirementId,
        kind: requirement.kind,
        target: requirement.target,
        requiredness: requirement.requiredness,
        outcome,
        reason: detail && detail.reason ? detail.reason : 'invalid',
      });
      continue;
    }
    // UNSATISFIED
    missing.push({
      requirementId: requirement.requirementId,
      kind: requirement.kind,
      target: requirement.target,
      requiredness: requirement.requiredness,
      reason: detail && detail.reason ? detail.reason : 'unsatisfied',
    });
    if (requirement.requiredness === 'REQUIRED') {
      blocking.push({
        requirementId: requirement.requirementId,
        kind: requirement.kind,
        target: requirement.target,
        requiredness: requirement.requiredness,
        outcome,
        reason: detail && detail.reason ? detail.reason : 'unsatisfied',
      });
    } else {
      // RECOMMENDED
      gaps.push({
        requirementId: requirement.requirementId,
        kind: requirement.kind,
        target: requirement.target,
        reason: detail && detail.reason ? detail.reason : 'unsatisfied',
      });
    }
  }
  let status;
  if (anyInvalid || blocking.length > 0) {
    status = 'BLOCKED';
  } else if (gaps.length > 0) {
    status = 'READY_WITH_GAPS';
  } else {
    status = 'READY';
  }
  // Deterministic ordering.
  const byId = (a, b) =>
    a.requirementId < b.requirementId ? -1 : a.requirementId > b.requirementId ? 1 : 0;
  satisfied.sort(byId);
  missing.sort(byId);
  blocking.sort(byId);
  gaps.sort(byId);
  return Object.freeze({
    status,
    satisfied: Object.freeze(satisfied),
    missing: Object.freeze(missing),
    blocking: Object.freeze(blocking),
    gaps: Object.freeze(gaps),
  });
}

// ---------------------------------------------------------------------------
// Public entrypoint. Read-only w.r.t. authoritative state. Returns
// a frozen Readiness result.
// ---------------------------------------------------------------------------

export async function evaluateWorkReadiness({
  instanceRoot,
  workId,
  requirements = [],
  inputs = null,
  verticalAdapter = null,
} = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const err = new Error('evaluateWorkReadiness: instanceRoot is required');
    err.code = READINESS_ERROR_CODES.INVALID_INPUT;
    err.detail = { reason: 'instanceRoot_required' };
    throw err;
  }
  if (typeof workId !== 'string' || workId.length === 0) {
    const err = new Error('evaluateWorkReadiness: workId is required');
    err.code = READINESS_ERROR_CODES.INVALID_INPUT;
    err.detail = { reason: 'workId_required' };
    throw err;
  }
  if (inputs != null && (typeof inputs !== 'object' || Array.isArray(inputs))) {
    const err = new Error('evaluateWorkReadiness: inputs must be an object when present');
    err.code = READINESS_ERROR_CODES.INVALID_INPUT;
    err.detail = { reason: 'inputs_must_be_object' };
    throw err;
  }

  // 1. Load the Work (read-only via PO1). WORK_NOT_FOUND is a
  // deterministic failure surfaced to the caller.
  const work = await getWork(instanceRoot, workId);
  if (work == null) {
    const err = new Error(`evaluateWorkReadiness: work not found: ${workId}`);
    err.code = READINESS_ERROR_CODES.WORK_NOT_FOUND;
    err.detail = { workId };
    throw err;
  }

  // 2. Resolve the Requirement Set. Caller-supplied requirements win.
  // verticalAdapter is an OPTIONAL generic source (PO0 §15.3 / §39).
  // We do NOT interpret capabilities, agents, or any other manifest
  // field — only the reserved extension_surface key.
  let requirementArr = Array.isArray(requirements) ? requirements.slice() : [];
  if (verticalAdapter != null) {
    const ext = extractRequirementsFromVerticalAdapter(verticalAdapter);
    if (!ext.ok) {
      const err = new Error(`evaluateWorkReadiness: ${ext.reason}`);
      err.code = READINESS_ERROR_CODES.INVALID_INPUT;
      err.detail = { reason: ext.reason };
      throw err;
    }
    for (const r of ext.requirements) {
      requirementArr.push({ ...r, source: 'VERTICAL' });
    }
  }
  if (requirementArr.length === 0) {
    // No requirements: by definition READY. (Nothing blocks nothing.)
    return Object.freeze({
      schemaVersion: READINESS_SCHEMA_VERSION,
      workId,
      status: 'READY',
      satisfied: Object.freeze([]),
      missing: Object.freeze([]),
      blocking: Object.freeze([]),
      gaps: Object.freeze([]),
      requirementResults: Object.freeze([]),
    });
  }
  let normalized;
  try {
    normalized = validateRequirementSet(requirementArr);
  } catch (err) {
    // Re-throw as READINESS_INVALID_INPUT so the aggregator-level
    // INVALID (per-item) and the outer INVALID (whole set) are
    // distinguished cleanly. A caller that passes a non-array sees
    // INVALID_INPUT; a caller that passes a non-object item sees
    // INVALID_INPUT; a caller that passes an unknown kind sees
    // INVALID_INPUT.
    const e = new Error(`evaluateWorkReadiness: ${err.message}`);
    e.code = READINESS_ERROR_CODES.INVALID_INPUT;
    e.detail = { reason: err.detail && err.detail.reason ? err.detail.reason : 'invalid_requirement' };
    throw e;
  }

  // 3. Evaluate each Requirement. Per-kind evaluators are awaited
  // sequentially; the order is deterministic (by requirementId).
  const ctx = { instanceRoot, inputs: inputs || null };
  const perRequirement = [];
  for (const req of normalized) {
    const out = await evaluateRequirement(req, ctx);
    perRequirement.push({
      requirement: req,
      outcome: out.outcome,
      detail: out.detail,
    });
  }

  // 4. Aggregate.
  const agg = aggregate(perRequirement);

  return Object.freeze({
    schemaVersion: READINESS_SCHEMA_VERSION,
    workId,
    status: agg.status,
    satisfied: agg.satisfied,
    missing: agg.missing,
    blocking: agg.blocking,
    gaps: agg.gaps,
    requirementResults: Object.freeze(
      perRequirement.map((r) =>
        Object.freeze({
          requirementId: r.requirement.requirementId,
          kind: r.requirement.kind,
          target: r.requirement.target,
          requiredness: r.requirement.requiredness,
          source: r.requirement.source,
          sourceScope: r.requirement.sourceScope,
          outcome: r.outcome,
          detail: r.detail,
        })
      )
    ),
  });
}

// ---------------------------------------------------------------------------
// Internal: read-only helper used by tests to confirm Governance state
// is being read. NOT a public part of the contract. Exported for tests
// only.
// ---------------------------------------------------------------------------

export const _INTERNAL = Object.freeze({
  EVIDENCE_ROOT,
  MANAGED_MANIFESTS_DIR,
  MANAGED_VERTICALS_DIR,
  GOVERNANCE_PATHS,
  EVAL_OUTCOMES,
});
