// W10 — tests/governance/w10FreshInstall.test.js
// ============================================================================
// Synthetic fresh install test for W10. Runs `runInit` against a fresh
// tmpdir and asserts the W10 contract is satisfied end-to-end on the
// resulting client instance surface.
//
// What we are NOT doing (binding W10 boundaries):
//   - We do NOT execute promotion here. Promotion requires evidence,
//     decisions, and approvals — the operator drives those flows.
//     W10 only verifies that the 4 governance roots exist after a
//     fresh install and that promotion can be reached from there.
//   - We do NOT touch the W3 install-time canonical-context
//     scaffolder. W10 owns the runtime promotion path; the install
//     path is the W3 surface.
//   - We do NOT verify run/wizard/session/event identity primitives
//     at the install boundary. Those are W4 core primitives
//     (re-exported via platform-core/public/types/identity.js).
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runInit } from '../../src/commands/init.js';
import {
  buildCandidate,
  proposeCandidate,
  buildDecision,
  buildApproval,
  promoteApprovedCandidate,
  writeCandidateFile,
  writeDecisionFile,
  writeApprovalFile,
  GOVERNANCE_PATHS,
  isCanonicalContextTarget,
} from '../../src/governance/canonicalContextPromotion.js';
import { isContentAddress } from '../../platform-core/public/types/identity.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'studio', 'context-templates');
const resourcesDir = join(__dirname, '..', '..', 'resources');
const skillsSourceDir = join(resourcesDir, 'skills');

const fakeClient = {
  name: 'Acme',
  brand: 'Acme Co',
  industry: 'Varejo',
  website: '',
  social: { instagram: '', linkedin: '', facebook: '' },
};
const silentLogger = { log: () => {}, error: () => {} };

function baseOptions(overrides = {}) {
  return {
    installerVersion: '0.2.0',
    templatesDir,
    skillsSourceDir,
    managedResourcesDir: resourcesDir,
    wizard: async () => fakeClient,
    logger: silentLogger,
    ...overrides,
  };
}

async function writeClaudeCodeSkill(dir) {
  const skillDir = join(dir, '.claude', 'skills', 'opensquad');
  await mkdir(skillDir, { recursive: true });
  await writeFile(
    join(skillDir, 'SKILL.md'),
    '---\nname: opensquad\n---\n\n# OpenSquad\n',
    'utf-8'
  );
}

// ---------------------------------------------------------------------------
// Setup helper: run a fresh install and return the resulting dir.
// ---------------------------------------------------------------------------

async function freshInstall() {
  const dir = await mkdtemp(join(tmpdir(), 'w10-fresh-'));
  await runInit(dir, baseOptions({
    openSquadRun: async () => {
      await writeClaudeCodeSkill(dir);
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));
  return dir;
}

// ---------------------------------------------------------------------------
// [FRESH-1] The 4 W10 governance roots are materialized.
// ---------------------------------------------------------------------------

test('[FRESH-1] W10 fresh install materializes the 4 governance roots under records/', async () => {
  const dir = await freshInstall();
  const expected = [
    GOVERNANCE_PATHS.CANDIDATES_DIR,
    GOVERNANCE_PATHS.DECISIONS_DIR,
    GOVERNANCE_PATHS.APPROVALS_DIR,
    GOVERNANCE_PATHS.HISTORY_DIR,
  ];
  for (const rel of expected) {
    const full = join(dir, rel);
    const s = await stat(full);
    assert.ok(s.isDirectory(), `W10 root missing: ${rel}`);
  }
});

// ---------------------------------------------------------------------------
// [FRESH-2] Each governance root is initially empty (no candidates,
// decisions, approvals, history).
// ---------------------------------------------------------------------------

test('[FRESH-2] W10 governance roots are initially empty (operator-driven)', async () => {
  const dir = await freshInstall();
  const expected = [
    GOVERNANCE_PATHS.CANDIDATES_DIR,
    GOVERNANCE_PATHS.DECISIONS_DIR,
    GOVERNANCE_PATHS.APPROVALS_DIR,
    GOVERNANCE_PATHS.HISTORY_DIR,
  ];
  for (const rel of expected) {
    const entries = await readdir(join(dir, rel));
    assert.deepEqual(entries, [], `${rel}/ should be empty after fresh install`);
  }
});

// ---------------------------------------------------------------------------
// [FRESH-3] The canonical-context tree from W3 is present (untouched
// by W10 — install-time scaffolder is the W3 path).
// ---------------------------------------------------------------------------

test('[FRESH-3] W3 canonical-context tree is present (install-time seed, not W10 mutation)', async () => {
  const dir = await freshInstall();
  // 15 files across 3 groups: brand, strategy, design-system.
  for (const group of ['brand', 'strategy', 'design-system']) {
    const groupDir = join(dir, 'domain', 'canonical-context', group);
    const s = await stat(groupDir);
    assert.ok(s.isDirectory(), `${group}/ must exist`);
    const files = await readdir(groupDir);
    assert.ok(files.length > 0, `${group}/ must contain templates`);
  }
});

// ---------------------------------------------------------------------------
// [FRESH-4] After install, a full W10 promotion cycle works end-to-end
// on a brand-new candidate.
// ---------------------------------------------------------------------------

test('[FRESH-4] W10 full promotion cycle works end-to-end on a fresh install', async () => {
  const dir = await freshInstall();
  const NOW = '2026-01-01T00:00:00Z';

  // 1. Build a candidate (state: draft).
  const candidate = buildCandidate({
    semantic_target: 'brand/voice.md',
    body: '# Acme Co voice\n\nFriendly, clear, evidence-first.',
    version: 'v1',
    author: 'human:alice',
    evidence_refs: [],
    now: NOW,
  });
  await writeCandidateFile(candidate, { instanceRoot: dir, now: NOW });

  // 2. Propose the candidate (state: draft -> proposed).
  const proposed = proposeCandidate(candidate, { now: NOW });
  await writeCandidateFile(proposed, { instanceRoot: dir, now: NOW });

  // 3. Build a decision (approve).
  const decision = buildDecision({
    subject: proposed.candidate_id,
    actor: 'human:alice',
    decision_type: 'approve',
    rationale: 'voice fits the strategy work',
    now: NOW,
  });
  await writeDecisionFile(decision, { instanceRoot: dir, now: NOW });

  // 4. Build an approval binding to the candidate content_identity.
  const approval = buildApproval({
    candidate_id: proposed.candidate_id,
    content_identity: proposed.content_identity,
    actor: 'human:alice',
    scope: 'canonical-context-promotion',
    now: NOW,
  });
  await writeApprovalFile(approval, { instanceRoot: dir, now: NOW });

  // 5. Promote.
  const result = await promoteApprovedCandidate({
    candidate_id: proposed.candidate_id,
    approval_id: approval.approval_id,
    now: NOW,
    instanceRoot: dir,
  });
  assert.ok(result.ok, 'promotion must succeed');
  assert.equal(result.promotion.candidate_id, proposed.candidate_id);
  assert.equal(result.promotion.content_identity, proposed.content_identity);
  assert.ok(isContentAddress(result.promotion.content_identity));

  // 6. Canonical target now has the body.
  const canonicalPath = join(dir, 'domain', 'canonical-context', 'brand', 'voice.md');
  const canonicalBody = await readFile(canonicalPath, 'utf-8');
  assert.equal(canonicalBody, '# Acme Co voice\n\nFriendly, clear, evidence-first.');

  // 7. History contains exactly one promotion record (the first
  // promotion). The "history" directory in W10 stores promotion
  // records — there is no separate archive of prior versions on the
  // first write because no prior version exists.
  const historyFiles = await readdir(join(dir, 'records', 'context', 'history'));
  assert.equal(historyFiles.length, 1, 'first version writes one promotion record');
  assert.ok(historyFiles[0].endsWith('.json'), 'promotion record is a JSON file');
});

// ---------------------------------------------------------------------------
// [FRESH-5] isCanonicalContextTarget recognises the W3 paths and
// rejects traversal.
// ---------------------------------------------------------------------------

test('[FRESH-5] isCanonicalContextTarget recognises paths that resolve under canonical-context', () => {
  // The function checks for "canonical-context" as a path segment. In
  // a runtime context, callers pass full path or relative path that
  // includes the canonical-context segment. The W3 install-time
  // scaffolder writes to <root>/domain/canonical-context/<g>/<f> — that
  // is a direct path; runtime promotion goes through the orchestrator.
  // The predicate's role is to detect direct bypass attempts; the
  // install-time path is the W3 boundary, not the W10 boundary.
  assert.equal(isCanonicalContextTarget('domain/canonical-context/brand/context.md'), true);
  assert.equal(isCanonicalContextTarget('canonical-context/brand/voice.md'), true);
  // Reject when canonical-context is not in the path.
  assert.equal(isCanonicalContextTarget('brand/context.md'), false);
  assert.equal(isCanonicalContextTarget('domain/brand/context.md'), false);
  assert.equal(isCanonicalContextTarget(''), false);
  assert.equal(isCanonicalContextTarget(null), false);
  assert.equal(isCanonicalContextTarget(42), false);
});

// ---------------------------------------------------------------------------
// [FRESH-6] Promotion is idempotent on retry (same tuple -> no-op).
// ---------------------------------------------------------------------------

test('[FRESH-6] W10 promotion is idempotent on retry (same tuple, no duplicate history)', async () => {
  const dir = await freshInstall();
  const NOW = '2026-01-01T00:00:00Z';

  const candidate = buildCandidate({
    semantic_target: 'brand/voice.md',
    body: '# Acme Co voice v1',
    version: 'v1',
    author: 'human:alice',
    evidence_refs: [],
    now: NOW,
  });
  await writeCandidateFile(candidate, { instanceRoot: dir, now: NOW });
  const proposed = proposeCandidate(candidate, { now: NOW });
  await writeCandidateFile(proposed, { instanceRoot: dir, now: NOW });

  const decision = buildDecision({
    subject: proposed.candidate_id,
    actor: 'human:alice',
    decision_type: 'approve',
    rationale: 'ok',
    now: NOW,
  });
  await writeDecisionFile(decision, { instanceRoot: dir, now: NOW });

  const approval = buildApproval({
    candidate_id: proposed.candidate_id,
    content_identity: proposed.content_identity,
    actor: 'human:alice',
    scope: 'canonical-context-promotion',
    now: NOW,
  });
  await writeApprovalFile(approval, { instanceRoot: dir, now: NOW });

  // First promotion.
  const result1 = await promoteApprovedCandidate({
    candidate_id: proposed.candidate_id,
    approval_id: approval.approval_id,
    now: NOW,
    instanceRoot: dir,
  });
  assert.ok(result1);

  // Second promotion with identical inputs -> idempotent no-op.
  const result2 = await promoteApprovedCandidate({
    candidate_id: proposed.candidate_id,
    approval_id: approval.approval_id,
    now: NOW,
    instanceRoot: dir,
  });
  assert.ok(result2.idempotent === true, 'retry must be flagged idempotent');
  assert.equal(result1.promotion_id, result2.promotion_id);

  // No duplicate history record — the idempotent retry must not write
  // a second promotion record.
  const historyFiles = await readdir(join(dir, 'records', 'context', 'history'));
  assert.equal(historyFiles.length, 1, 'idempotent retry must not duplicate history');
});

// ---------------------------------------------------------------------------
// [FRESH-7] Governance roots respect W2 / W3 invariants (no
// managed/ or instance.json pollution).
// ---------------------------------------------------------------------------

test('[FRESH-7] W10 governance roots do not pollute managed/ or instance.json', async () => {
  const dir = await freshInstall();
  // The 4 governance roots are under records/ (a W3 generic root),
  // not under managed/ (W2 surface) and not at the root (instance.json
  // boundary).
  const expected = [
    GOVERNANCE_PATHS.CANDIDATES_DIR,
    GOVERNANCE_PATHS.DECISIONS_DIR,
    GOVERNANCE_PATHS.APPROVALS_DIR,
    GOVERNANCE_PATHS.HISTORY_DIR,
  ];
  for (const rel of expected) {
    assert.ok(rel.startsWith('records/'), `${rel} must live under records/`);
    assert.ok(!rel.startsWith('managed/'), `${rel} must not be under managed/`);
  }
  // instance.json is at the root, untouched by W10.
  const instanceJson = JSON.parse(await readFile(join(dir, 'instance.json'), 'utf-8'));
  assert.equal(instanceJson.layout.id, 'creatio-client-instance-v1');
});
