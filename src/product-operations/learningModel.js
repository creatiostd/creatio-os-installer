// PO6 — Derived Learning model (PO6 public API surface: Learning)
// ============================================================================
// Derived Learning is a pure, read-only, deterministic computation over the
// immutable PO1–PO5 source history plus Operational Feedback. It is NOT
// persisted in PO6 V1. There is no `derived/learning/` root, no snapshot
// identity, no algorithm version, no freshness state. Re-derivation is
// always CURRENT by construction.
//
// PO6 Learning does not infer causality, does not score, does not rank,
// does not recommend. It returns a structured value of factual signals
// (counts, frequencies, observations) plus their source support.
//
// Public surface:
//   - deriveWorkLearning(instanceRoot, workId, { now? })
//   - deriveClientLearning(instanceRoot, { now? })
//
// No filesystem writes anywhere on the Learning path. See
// CREATIO_OS_PO6_LEARNING_FEEDBACK_REPORT.md for the full contract.

import { getWork, listWorks } from './workModel.js';
import {
  listDeliverables,
  getDeliverable,
} from './deliverableModel.js';
import { listReviews, getReview } from './reviewModel.js';
import { listQaAssessments, getQaAssessment } from './qaModel.js';
import {
  listOperationalFeedbacks,
  getOperationalFeedback,
} from './feedbackModel.js';

// ---------------------------------------------------------------------------
// Closed signal kinds (PO6 §47). New kinds require an explicit contract
// update.
// ---------------------------------------------------------------------------

export const LEARNING_SIGNAL_KINDS = Object.freeze({
  WORK_REVISION_COUNT: 'WORK_REVISION_COUNT',
  WORK_REVIEW_OUTCOME_COUNTS: 'WORK_REVIEW_OUTCOME_COUNTS',
  WORK_QA_AGGREGATE_COUNTS: 'WORK_QA_AGGREGATE_COUNTS',
  WORK_FINDING_FREQUENCY: 'WORK_FINDING_FREQUENCY',
  WORK_FEEDBACK_CATEGORY_COUNTS: 'WORK_FEEDBACK_CATEGORY_COUNTS',
  CLIENT_WORK_COUNT: 'CLIENT_WORK_COUNT',
  CLIENT_DELIVERABLE_COUNT: 'CLIENT_DELIVERABLE_COUNT',
  CLIENT_REVIEW_OUTCOME_COUNTS: 'CLIENT_REVIEW_OUTCOME_COUNTS',
  CLIENT_QA_AGGREGATE_COUNTS: 'CLIENT_QA_AGGREGATE_COUNTS',
  CLIENT_FEEDBACK_CATEGORY_COUNTS: 'CLIENT_FEEDBACK_CATEGORY_COUNTS',
});

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

async function readAllRecords(reader, ids) {
  const records = [];
  for (const id of ids) {
    try {
      records.push(await reader(id));
    } catch (err) {
      // Skip corrupt / unsupported records from a Learning derivation.
      // A bad source record is a poison record for the operator, not
      // a Learning failure. Re-throw only if it is not a recognizable
      // "bad record" code.
      if (!err || !err.code) throw err;
      // The closed set of "skippable" codes is any *_CORRUPT_RECORD
      // and *_UNSUPPORTED_SCHEMA. We never skip a missing record
      // (listers should have produced only existing ids) or a generic
      // INVALID.
      const code = String(err.code);
      if (code.endsWith('_CORRUPT_RECORD') || code.endsWith('_UNSUPPORTED_SCHEMA')) {
        continue;
      }
      throw err;
    }
  }
  return records;
}

async function safeList(listFn, instanceRoot) {
  try {
    return await listFn(instanceRoot);
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
}

function bumpCount(map, key) {
  map[key] = (map[key] || 0) + 1;
}

function countsFrom(records, keyFn) {
  const counts = {};
  for (const r of records) {
    const k = keyFn(r);
    if (k === undefined || k === null) continue;
    bumpCount(counts, k);
  }
  return counts;
}

function findFrequencies(records, idSelector) {
  const out = {};
  for (const rec of records) {
    const ids = idSelector(rec);
    if (!Array.isArray(ids)) continue;
    for (const id of ids) {
      if (typeof id !== 'string' || id.length === 0) continue;
      bumpCount(out, id);
    }
  }
  return out;
}

function emptyCounts() {
  return Object.freeze({});
}

function totalRevisions(deliverables) {
  return deliverables.reduce(
    (a, d) => a + (Number.isInteger(d.revision) ? d.revision : 0),
    0
  );
}

// ---------------------------------------------------------------------------
// Source collection
// ---------------------------------------------------------------------------

async function collectWorkSourceRecords(instanceRoot, workId) {
  // listDeliverables returns RECORDS (not ids) — PO4 contract. We use the
  // records directly. listReviews / listQaAssessments /
  // listOperationalFeedbacks return SORTED IDS, so those go through
  // readAllRecords.
  const [dlvAll, reviewIds, qaIds, feedbackIds] = await Promise.all([
    safeList(listDeliverables, instanceRoot),
    safeList(listReviews, instanceRoot),
    safeList(listQaAssessments, instanceRoot),
    safeList(listOperationalFeedbacks, instanceRoot),
  ]);

  // Deliverables: keep only those whose workId matches.
  const dlvRecords = Array.isArray(dlvAll) ? dlvAll : [];
  const workDeliverables = dlvRecords.filter(
    (d) => d && d.workId === workId
  );
  const dlvIdsForWork = new Set(workDeliverables.map((d) => d.id));

  // Reviews: only those whose deliverableId belongs to a Deliverable in
  // this Work.
  const reviewRecords = await readAllRecords(
    (id) => getReview(instanceRoot, id),
    reviewIds
  );
  const workReviews = reviewRecords.filter(
    (r) => dlvIdsForWork.has(r.deliverableId)
  );

  // QA: same retention.
  const qaRecords = await readAllRecords(
    (id) => getQaAssessment(instanceRoot, id),
    qaIds
  );
  const workQa = qaRecords.filter(
    (q) => dlvIdsForWork.has(q.deliverableId)
  );

  // Feedback: keep only those whose workId matches the target.
  const fbRecords = await readAllRecords(
    (id) => getOperationalFeedback(instanceRoot, id),
    feedbackIds
  );
  const workFeedback = fbRecords.filter(
    (f) => f && f.workId === workId
  );

  return {
    workDeliverables,
    workReviews,
    workQa,
    workFeedback,
  };
}

async function collectClientSourceRecords(instanceRoot) {
  // listWorks and listDeliverables return RECORDS (not ids) — PO1 / PO4
  // contracts. We use the records directly. listReviews /
  // listQaAssessments / listOperationalFeedbacks return SORTED IDS, so
  // those go through readAllRecords.
  const [worksAll, dlvAll, reviewIds, qaIds, feedbackIds] =
    await Promise.all([
      safeList(listWorks, instanceRoot),
      safeList(listDeliverables, instanceRoot),
      safeList(listReviews, instanceRoot),
      safeList(listQaAssessments, instanceRoot),
      safeList(listOperationalFeedbacks, instanceRoot),
    ]);

  const works = Array.isArray(worksAll) ? worksAll : [];
  const dlvRecords = Array.isArray(dlvAll) ? dlvAll : [];

  const [reviewRecords, qaRecords, fbRecords] = await Promise.all([
    readAllRecords((id) => getReview(instanceRoot, id), reviewIds),
    readAllRecords((id) => getQaAssessment(instanceRoot, id), qaIds),
    readAllRecords(
      (id) => getOperationalFeedback(instanceRoot, id),
      feedbackIds
    ),
  ]);

  return {
    works,
    deliverables: dlvRecords,
    reviews: reviewRecords,
    qa: qaRecords,
    feedback: fbRecords,
  };
}

// ---------------------------------------------------------------------------
// Signal builders
// ---------------------------------------------------------------------------

function buildWorkSignals(work, source) {
  const signals = [];
  const workId = work.workId || work.id;
  const dlvSupport = source.workDeliverables.map((d) => ({
    type: 'deliverable',
    id: d.id,
    contentIdentity: d.content_identity,
    revision: d.revision,
  }));
  const reviewSupport = source.workReviews.map((r) => ({
    type: 'review',
    id: r.id,
  }));
  const qaSupport = source.workQa.map((q) => ({ type: 'qa', id: q.id }));
  const fbSupport = source.workFeedback.map((f) => ({
    type: 'feedback',
    id: f.id,
  }));

  // WORK_REVISION_COUNT
  const revisionSum = totalRevisions(source.workDeliverables);
  signals.push({
    kind: LEARNING_SIGNAL_KINDS.WORK_REVISION_COUNT,
    subject: workId,
    observation: `Work '${workId}' has ${source.workDeliverables.length} Deliverable(s) with ${revisionSum} total revision(s).`,
    count: revisionSum,
    support: dlvSupport,
  });

  // WORK_REVIEW_OUTCOME_COUNTS
  {
    const counts = countsFrom(source.workReviews, (r) => r.outcome);
    signals.push({
      kind: LEARNING_SIGNAL_KINDS.WORK_REVIEW_OUTCOME_COUNTS,
      subject: workId,
      observation: `Work '${workId}' has ${source.workReviews.length} Review(s).`,
      count: source.workReviews.length,
      counts: Object.keys(counts).length === 0 ? emptyCounts() : counts,
      support: reviewSupport,
    });
  }

  // WORK_QA_AGGREGATE_COUNTS
  {
    const counts = countsFrom(source.workQa, (q) => q.aggregate);
    signals.push({
      kind: LEARNING_SIGNAL_KINDS.WORK_QA_AGGREGATE_COUNTS,
      subject: workId,
      observation: `Work '${workId}' has ${source.workQa.length} QA assessment(s).`,
      count: source.workQa.length,
      counts: Object.keys(counts).length === 0 ? emptyCounts() : counts,
      support: qaSupport,
    });
  }

  // WORK_FINDING_FREQUENCY
  {
    const reviewFindings = findFrequencies(
      source.workReviews,
      (r) =>
        Array.isArray(r.findings) ? r.findings.map((f) => f.id) : []
    );
    const qaFindings = findFrequencies(
      source.workQa,
      (q) => (Array.isArray(q.findings) ? q.findings.map((f) => f.id) : [])
    );
    const repeated = {};
    for (const [k, v] of Object.entries(reviewFindings)) {
      if (v > 1) repeated[`review:${k}`] = v;
    }
    for (const [k, v] of Object.entries(qaFindings)) {
      if (v > 1) repeated[`qa:${k}`] = v;
    }
    const repeatedCount = Object.keys(repeated).length;
    signals.push({
      kind: LEARNING_SIGNAL_KINDS.WORK_FINDING_FREQUENCY,
      subject: workId,
      observation:
        repeatedCount === 0
          ? `Work '${workId}' has no repeated finding identifiers.`
          : `Work '${workId}' shows ${repeatedCount} repeated finding identifier(s).`,
      count: repeatedCount,
      counts: repeatedCount === 0 ? emptyCounts() : repeated,
      support: reviewSupport.concat(qaSupport),
    });
  }

  // WORK_FEEDBACK_CATEGORY_COUNTS
  {
    const counts = countsFrom(source.workFeedback, (f) => f.category);
    signals.push({
      kind: LEARNING_SIGNAL_KINDS.WORK_FEEDBACK_CATEGORY_COUNTS,
      subject: workId,
      observation: `Work '${workId}' has ${source.workFeedback.length} Feedback record(s).`,
      count: source.workFeedback.length,
      counts: Object.keys(counts).length === 0 ? emptyCounts() : counts,
      support: fbSupport,
    });
  }

  return signals;
}

function buildClientSignals(source) {
  const signals = [];

  signals.push({
    kind: LEARNING_SIGNAL_KINDS.CLIENT_WORK_COUNT,
    subject: 'instance',
    observation: `Client instance has ${source.works.length} Work(s).`,
    count: source.works.length,
    support: source.works.map((w) => ({ type: 'work', id: w.id })),
  });

  signals.push({
    kind: LEARNING_SIGNAL_KINDS.CLIENT_DELIVERABLE_COUNT,
    subject: 'instance',
    observation: `Client instance has ${source.deliverables.length} Deliverable(s).`,
    count: source.deliverables.length,
    support: source.deliverables.map((d) => ({
      type: 'deliverable',
      id: d.id,
      contentIdentity: d.content_identity,
      revision: d.revision,
    })),
  });

  {
    const counts = countsFrom(source.reviews, (r) => r.outcome);
    signals.push({
      kind: LEARNING_SIGNAL_KINDS.CLIENT_REVIEW_OUTCOME_COUNTS,
      subject: 'instance',
      observation: `Client instance has ${source.reviews.length} Review(s).`,
      count: source.reviews.length,
      counts: Object.keys(counts).length === 0 ? emptyCounts() : counts,
      support: source.reviews.map((r) => ({ type: 'review', id: r.id })),
    });
  }

  {
    const counts = countsFrom(source.qa, (q) => q.aggregate);
    signals.push({
      kind: LEARNING_SIGNAL_KINDS.CLIENT_QA_AGGREGATE_COUNTS,
      subject: 'instance',
      observation: `Client instance has ${source.qa.length} QA assessment(s).`,
      count: source.qa.length,
      counts: Object.keys(counts).length === 0 ? emptyCounts() : counts,
      support: source.qa.map((q) => ({ type: 'qa', id: q.id })),
    });
  }

  {
    const counts = countsFrom(source.feedback, (f) => f.category);
    signals.push({
      kind: LEARNING_SIGNAL_KINDS.CLIENT_FEEDBACK_CATEGORY_COUNTS,
      subject: 'instance',
      observation: `Client instance has ${source.feedback.length} Feedback record(s).`,
      count: source.feedback.length,
      counts: Object.keys(counts).length === 0 ? emptyCounts() : counts,
      support: source.feedback.map((f) => ({ type: 'feedback', id: f.id })),
    });
  }

  return signals;
}

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

function resolveNow(opts) {
  if (opts && typeof opts.now === 'function') {
    const v = opts.now();
    if (typeof v !== 'string' || v.length === 0) {
      throw new Error('now() must return a non-empty string');
    }
    return v;
  }
  return new Date().toISOString();
}

export async function deriveWorkLearning(instanceRoot, workId, opts) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('deriveWorkLearning requires an instanceRoot');
    e.code = 'CREATIO_OS_LEARNING_INVALID';
    throw e;
  }
  if (typeof workId !== 'string' || workId.length === 0) {
    const e = new Error('deriveWorkLearning requires a workId');
    e.code = 'CREATIO_OS_LEARNING_INVALID';
    throw e;
  }
  const work = await getWork(instanceRoot, workId);
  if (!work) {
    const e = new Error(`Work '${workId}' not found for Learning derivation`);
    e.code = 'CREATIO_OS_LEARNING_INVALID';
    throw e;
  }
  const source = await collectWorkSourceRecords(instanceRoot, workId);
  return {
    scope: 'WORK',
    workId: work.workId || work.id,
    generatedAt: resolveNow(opts),
    signals: buildWorkSignals(work, source),
  };
}

export async function deriveClientLearning(instanceRoot, opts) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('deriveClientLearning requires an instanceRoot');
    e.code = 'CREATIO_OS_LEARNING_INVALID';
    throw e;
  }
  const source = await collectClientSourceRecords(instanceRoot);
  return {
    scope: 'CLIENT',
    generatedAt: resolveNow(opts),
    signals: buildClientSignals(source),
  };
}
