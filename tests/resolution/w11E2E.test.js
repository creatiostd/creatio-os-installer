// W11 — tests/resolution/w11E2E.test.js
// ============================================================================
// End-to-end tests for the W11 active path. These tests run a full
// fresh install, exercise every status branch, and lock the cutover
// behaviour:
//   - Fresh ungoverned context: UNGOVERNED.
//   - Governed context: ok.
//   - Content integrity: the live file body is NOT consulted.
//   - Drift / recovery: a new W10 promotion that supersedes the prior
//     content_identity is reflected in the resolver's view.
//   - New governed version: re-resolving produces a new build_ref
//     (because request bytes did not change, but installed state did —
//     the resolver does NOT include installed state in build_ref).
//   - Resolution does not mutate the filesystem (read-only contract).
//   - Resolution does not import the legacy Python resolver.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp, mkdir, writeFile, readFile, readdir, stat,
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
  findLatestPromotionForTarget,
  listGovernedTargets,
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
  const dir = await mkdtemp(join(tmpdir(), 'w11-e2e-'));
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

async function snapshotTree(dir) {
  // Collect file paths + sizes. Used to prove resolution is read-only.
  const out = [];
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    let entries;
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch (err) {
      if (err && err.code === 'ENOENT') continue;
      throw err;
    }
    for (const e of entries) {
      const full = join(cur, e.name);
      if (e.isDirectory()) {
        stack.push(full);
      } else {
        const s = await stat(full);
        out.push({ path: full.replace(dir + '/', ''), size: s.size });
      }
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

// ---------------------------------------------------------------------------
// [E2E-1] Fresh ungoverned context: status=blocked, UNGOVERNED.
// ---------------------------------------------------------------------------
test('W11 [E2E-1] fresh ungoverned context: blocked/UNGOVERNED', async () => {
  const dir = await freshInstall();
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
  assert.equal(result.unmet_requirements[0].context_ref, 'brand/voice.md');
});

// ---------------------------------------------------------------------------
// [E2E-2] Governed context after W10 promotion: status=ok.
// ---------------------------------------------------------------------------
test('W11 [E2E-2] governed context: ok, build_ref stable, no failures', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', '2026-01-01T00:00:00Z');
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
  assert.equal(result.unresolved_artifacts.length, 0);
  // diagnostics carries layout_id and counts.
  assert.equal(result.diagnostics.layout_id, 'creatio-client-instance-v1');
  assert.equal(result.diagnostics.vertical_count, 0);
});

// ---------------------------------------------------------------------------
// [E2E-3] Content integrity: tampering with the live file does NOT
//        change the resolution outcome (W10 history is authoritative).
// ---------------------------------------------------------------------------
test('W11 [E2E-3] content integrity: live file tampering does not change resolution', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', '2026-01-01T00:00:00Z');

  // Tamper with the live file.
  const voicePath = join(dir, 'domain', 'canonical-context', 'brand', 'voice.md');
  const before = await readFile(voicePath, 'utf-8');
  await writeFile(voicePath, 'I AM TAMPERED. THIS DOES NOT MATTER.', 'utf-8');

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
  // Restore the file so post-test state is clean.
  await writeFile(voicePath, before, 'utf-8');
});

// ---------------------------------------------------------------------------
// [E2E-4] Drift / recovery: a new W10 promotion with a different body
//        changes the content_identity of the governed context. Per
//        W11 §6-9 / §8.G, the resolver's build_ref is over the
//        EFFECTIVE resolution (which includes the selected
//        content_identity), so a different content_identity MUST
//        produce a different build_ref. Status remains ok because
//        the new promotion is approved.
// ---------------------------------------------------------------------------
test('W11 [E2E-4] drift / recovery: a new W10 promotion changes content_identity and build_ref', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', '2026-01-01T00:00:00Z');
  const r1 = await resolveResolution(
    dir,
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
  );

  // New version with different body.
  await promote(dir, 'brand/voice.md', '# voice v2 (updated)', 'v2', '2026-02-01T00:00:00Z');
  const r2 = await resolveResolution(
    dir,
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
  );

  // Both ok. Different content_identity of the SELECTED governed
  // context => different build_ref (matrix G).
  assert.equal(r1.status, 'ok');
  assert.equal(r2.status, 'ok');
  assert.notEqual(r1.build_ref, r2.build_ref);
  // The latest promotion is v2 (the second promote()).
  const latest = await findLatestPromotionForTarget('brand/voice.md', { instanceRoot: dir });
  assert.equal(latest.target, 'brand/voice.md');
  // The promotion's promoted_at is the v2 timestamp.
  assert.equal(String(latest.promoted_at), '2026-02-01T00:00:00Z');
  // The content_identity of the v2 promotion differs from the v1 promotion.
  // We can verify by hashing the v2 body — the latest.content_identity
  // must be the SHA-256 of the v2 body, not the v1 body.
  const expected = await import('node:crypto').then((c) =>
    c.createHash('sha256').update('# voice v2 (updated)', 'utf-8').digest('hex'),
  );
  assert.equal(latest.content_identity, `sha256:${expected}`);
});

// ---------------------------------------------------------------------------
// [E2E-5] Different request bytes => different build_ref.
// ---------------------------------------------------------------------------
test('W11 [E2E-5] different request bytes => different build_ref', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', '2026-01-01T00:00:00Z');
  const a = await resolveResolution(
    dir,
    { artifact_targets: [], context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ] },
  );
  const b = await resolveResolution(
    dir,
    { artifact_targets: [], context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: false },
    ] },
  );
  assert.notEqual(a.build_ref, b.build_ref);
});

// ---------------------------------------------------------------------------
// [E2E-6] Resolution is read-only: it does not write to the filesystem.
// ---------------------------------------------------------------------------
test('W11 [E2E-6] resolution is read-only: filesystem state is identical before and after', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', '2026-01-01T00:00:00Z');

  const before = await snapshotTree(dir);
  for (let i = 0; i < 5; i++) {
    await resolveResolution(
      dir,
      { artifact_targets: [], context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ] },
    );
  }
  const after = await snapshotTree(dir);
  assert.deepEqual(before, after, 'resolution must be read-only');
});

// ---------------------------------------------------------------------------
// [E2E-7] Resolution does not touch the W10 history or governance dirs.
// ---------------------------------------------------------------------------
test('W11 [E2E-7] resolution does not write to records/ (governance read-only)', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', '2026-01-01T00:00:00Z');

  const histBefore = await readdir(join(dir, 'records', 'context', 'history'));
  const candBefore = await readdir(join(dir, 'records', 'context', 'candidates'));
  const apprBefore = await readdir(join(dir, 'records', 'approvals'));
  const decBefore = await readdir(join(dir, 'records', 'decisions'));

  for (let i = 0; i < 3; i++) {
    await resolveResolution(
      dir,
      { artifact_targets: [], context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ] },
    );
  }

  const histAfter = await readdir(join(dir, 'records', 'context', 'history'));
  const candAfter = await readdir(join(dir, 'records', 'context', 'candidates'));
  const apprAfter = await readdir(join(dir, 'records', 'approvals'));
  const decAfter = await readdir(join(dir, 'records', 'decisions'));

  assert.deepEqual(histBefore, histAfter);
  assert.deepEqual(candBefore, candAfter);
  assert.deepEqual(apprBefore, apprAfter);
  assert.deepEqual(decBefore, decAfter);
});

// ---------------------------------------------------------------------------
// [E2E-8] W11 active path does NOT import the legacy Python resolver.
// ---------------------------------------------------------------------------
function stripJsComments(src) {
  let out = src.replace(/\/\*[\s\S]*?\*\//g, '');
  out = out.replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  return out;
}

test('W11 [E2E-8] W11 active path does not import legacy Python resolver', async () => {
  const { readFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const here = dirname(fileURLToPath(import.meta.url));
  const productFiles = [
    join(here, '..', '..', 'src', 'resolution', 'coordinator.js'),
    join(here, '..', '..', 'src', 'resolution', 'installedState.js'),
  ];
  for (const f of productFiles) {
    const raw = await readFile(f, 'utf-8');
    const code = stripJsComments(raw);
    assert.ok(!code.includes('resolve.py'),
      `${f}: must not reference legacy resolve.py in code`);
    assert.ok(!code.includes('materialize_runtime'),
      `${f}: must not reference legacy materialize_runtime.py in code`);
  }
});

// ---------------------------------------------------------------------------
// [E2E-9] W11 active path does NOT produce a Python invocation.
// ---------------------------------------------------------------------------
test('W11 [E2E-9] W11 active path does not spawn a Python process', async () => {
  const { readFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const here = dirname(fileURLToPath(import.meta.url));
  const productFiles = [
    join(here, '..', '..', 'src', 'resolution', 'coordinator.js'),
    join(here, '..', '..', 'src', 'resolution', 'installedState.js'),
  ];
  for (const f of productFiles) {
    const raw = await readFile(f, 'utf-8');
    const code = stripJsComments(raw);
    assert.ok(!code.includes('child_process'),
      `${f}: must not import node:child_process`);
    assert.ok(!code.includes('python'),
      `${f}: must not reference python in code`);
    assert.ok(!code.includes('spawn'),
      `${f}: must not call spawn()`);
  }
});

// ---------------------------------------------------------------------------
// [E2E-10] All 15 scaffolded context files are NOT governed by file
//        presence. Only W10 history governs.
// ---------------------------------------------------------------------------
test('W11 [E2E-10] all 15 scaffolded files are ungoverned by file presence', async () => {
  const dir = await freshInstall();
  // Sanity: scaffold is in place.
  const groups = ['brand', 'strategy', 'design-system'];
  for (const g of groups) {
    const files = await readdir(join(dir, 'domain', 'canonical-context', g));
    assert.ok(files.length > 0, `${g}/ should have scaffolded files`);
  }
  // listGovernedTargets: zero results.
  const governed = await listGovernedTargets({ instanceRoot: dir });
  assert.deepEqual(governed, []);
});
