// W11 — tests/resolution/coordinator.test.js
// ============================================================================
// Tests for the product-side resolution coordinator. These tests prove
// the W10 authority binding:
//   - governed context_refs come from W10 history, not file presence
//   - freshly-scaffolded (un-governed) installs return UNGOVERNED
//   - per-target authority: only promoted targets are governed
//   - missing files return MISSING with the right kind
//   - content integrity is verified against W10 history's
//     content_identity, not against the live file body
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp, mkdir, writeFile, readFile, readdir,
} from 'node:fs/promises';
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
} from '../../src/governance/canonicalContextPromotion.js';
import { resolveResolution } from '../../src/resolution/coordinator.js';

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

async function freshInstall() {
  const dir = await mkdtemp(join(tmpdir(), 'w11-coord-'));
  await runInit(dir, baseOptions({
    openSquadRun: async () => {
      await writeClaudeCodeSkill(dir);
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));
  return dir;
}

async function promote(dir, target, body, version, now) {
  const candidate = buildCandidate({
    semantic_target: target,
    body,
    version,
    author: 'human:alice',
    evidence_refs: [],
    now,
  });
  await writeCandidateFile(candidate, { instanceRoot: dir, now });
  const proposed = proposeCandidate(candidate, { now });
  await writeCandidateFile(proposed, { instanceRoot: dir, now });
  const decision = buildDecision({
    subject: proposed.candidate_id,
    actor: 'human:alice',
    decision_type: 'approve',
    rationale: 'ok',
    now,
  });
  await writeDecisionFile(decision, { instanceRoot: dir, now });
  const approval = buildApproval({
    candidate_id: proposed.candidate_id,
    content_identity: proposed.content_identity,
    actor: 'human:alice',
    scope: 'canonical-context-promotion',
    now,
  });
  await writeApprovalFile(approval, { instanceRoot: dir, now });
  const result = await promoteApprovedCandidate({
    candidate_id: proposed.candidate_id,
    approval_id: approval.approval_id,
    now,
    instanceRoot: dir,
  });
  assert.ok(result.ok, `promotion of ${target} v${version} must succeed`);
  return result;
}

// ---------------------------------------------------------------------------
// [CO-1] Fresh install: no context_ref is governed. A request that
// requires a context_ref returns UNGOVERNED.
// ---------------------------------------------------------------------------
test('W11 [CO-1] fresh install: no context_ref is governed; required contexts return UNGOVERNED', async () => {
  const dir = await freshInstall();
  // Sanity: scaffold is in place.
  const scaffolded = await readFile(
    join(dir, 'domain', 'canonical-context', 'brand', 'voice.md'),
    'utf-8',
  );
  assert.ok(scaffolded.length > 0);
  // History is empty.
  const hist = await readdir(join(dir, 'records', 'context', 'history'));
  assert.equal(hist.length, 0);

  const result = await resolveResolution(
    dir,
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
  );
  assert.equal(result.status, 'blocked');
  assert.equal(result.failure_code, 'UNGOVERNED');
  assert.equal(result.unmet_requirements.length, 1);
});

// ---------------------------------------------------------------------------
// [CO-2] After a W10 promotion: the target IS governed.
// ---------------------------------------------------------------------------
test('W11 [CO-2] after W10 promotion, the target IS governed (state=approved)', async () => {
  const dir = await freshInstall();
  const NOW = '2026-01-01T00:00:00Z';
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);

  const result = await resolveResolution(
    dir,
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
  );
  assert.equal(result.status, 'ok');
  assert.equal(result.failure_code, undefined);
  assert.equal(result.unmet_requirements.length, 0);
});

// ---------------------------------------------------------------------------
// [CO-3] Per-target authority: promoting brand/voice.md does not
//        make brand/context.md governed.
// ---------------------------------------------------------------------------
test('W11 [CO-3] per-target authority: only the promoted target is governed', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', '2026-01-01T00:00:00Z');

  const result = await resolveResolution(
    dir,
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
        { context_ref: 'brand/context.md', required_state: 'approved', blocking: true },
      ],
    },
  );
  // voice.md is governed; context.md is not.
  assert.equal(result.status, 'blocked');
  assert.equal(result.failure_code, 'UNGOVERNED');
  assert.equal(result.unmet_requirements.length, 1);
  assert.equal(result.unmet_requirements[0].context_ref, 'brand/context.md');
});

// ---------------------------------------------------------------------------
// [CO-4] Content integrity: the live file body is not authoritative.
//        A different body in the file is not "drifted" because the
//        W10 history's content_identity governs.
// ---------------------------------------------------------------------------
test('W11 [CO-4] content integrity: live file body is not authoritative; W10 history governs', async () => {
  const dir = await freshInstall();
  const NOW = '2026-01-01T00:00:00Z';
  const { promotion } = await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);

  // Tamper with the live file. W10 history's content_identity is
  // the source of truth; the resolver should still report ok.
  await writeFile(
    join(dir, 'domain', 'canonical-context', 'brand', 'voice.md'),
    'I HAVE BEEN TAMPERED WITH — this should not affect the resolver.',
    'utf-8',
  );

  const result = await resolveResolution(
    dir,
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
  );
  // The resolver did not look at the file. It looked at W10 history.
  // If the caller wants to detect drift, it must compare the file's
  // hash to promotion.content_identity. The resolver does not do that.
  assert.equal(result.status, 'ok');
  // diagnostics carries layout_id and counts from the installed state.
  assert.equal(result.diagnostics.layout_id, 'creatio-client-instance-v1');
});

// ---------------------------------------------------------------------------
// [CO-5] Missing layout: throws CREATIO_INSTANCE_LAYOUT_MISSING.
// ---------------------------------------------------------------------------
test('W11 [CO-5] missing instance.json throws CREATIO_INSTANCE_LAYOUT_MISSING', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'w11-nolayout-'));
  await assert.rejects(
    () =>
      resolveResolution(dir, { artifact_targets: [], context_requirements: [] }),
    (err) => err.code === 'CREATIO_INSTANCE_LAYOUT_MISSING',
  );
});

// ---------------------------------------------------------------------------
// [CO-6] Invalid request: throws CREATIO_RESOLUTION_REQUEST_INVALID.
// ---------------------------------------------------------------------------
test('W11 [CO-6] invalid request throws CREATIO_RESOLUTION_REQUEST_INVALID', async () => {
  const dir = await freshInstall();
  await assert.rejects(
    () => resolveResolution(dir, { artifact_targets: 'nope', context_requirements: [] }),
    (err) => err.code === 'CREATIO_RESOLUTION_REQUEST_INVALID',
  );
});

// ---------------------------------------------------------------------------
// [CO-7] build_ref is a content identity over the EFFECTIVE resolution.
//        For status='ok' it is a non-empty sha256 string. For
//        status='blocked' or 'missing' it MUST be null (W11 §6-9).
// ---------------------------------------------------------------------------
test('W11 [CO-7] build_ref is over the effective resolution; null for non-ok', async () => {
  const dir1 = await freshInstall();
  const dir2 = await freshInstall();
  // dir1: voice is governed. dir2: not.
  await promote(dir1, 'brand/voice.md', '# voice v1', 'v1', '2026-01-01T00:00:00Z');

  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r1 = await resolveResolution(dir1, req);
  const r2 = await resolveResolution(dir2, req);
  // r1 is ok: build_ref is a non-empty sha256 string.
  assert.equal(r1.status, 'ok');
  assert.equal(typeof r1.build_ref, 'string');
  assert.ok(r1.build_ref.length > 0);
  // r2 is blocked/UNGOVERNED: build_ref MUST be null.
  assert.equal(r2.status, 'blocked');
  assert.equal(r2.failure_code, 'UNGOVERNED');
  assert.equal(r2.build_ref, null);
});

// ---------------------------------------------------------------------------
// [CO-8] Coordinator does NOT import Core internal directly. It must
//        route through the public Core facade at
//        platform-core/public/interfaces/resolver.js.
// ---------------------------------------------------------------------------
test('W11 [CO-8] coordinator imports only public Core surfaces (no internal)', async () => {
  const { readFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const here = dirname(fileURLToPath(import.meta.url));
  const coordSrc = await readFile(
    join(here, '..', '..', 'src', 'resolution', 'coordinator.js'),
    'utf-8',
  );
  const internalImportRe = /platform-core\/internal\/[a-zA-Z0-9_\/-]+/g;
  const internalImports = coordSrc.match(internalImportRe) || [];
  assert.deepEqual(
    internalImports,
    [],
    'coordinator.js must not import any platform-core/internal/ path',
  );
  // It MUST import the public facade.
  const publicMatch = coordSrc.match(
    /platform-core\/public\/interfaces\/resolver/g,
  );
  assert.ok(
    publicMatch && publicMatch.length > 0,
    'coordinator.js must import from platform-core/public/interfaces/resolver.js',
  );
});
