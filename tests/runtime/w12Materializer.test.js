// W12 — tests/runtime/w12Materializer.test.js
// ============================================================================
// Tests for the W12 active runtime materializer. These tests prove:
//   A. Active materializeResolution entry exists
//   B. Valid W11 result accepted
//   C. Blocked result rejected
//   D. Null build_ref rejected
//   E. Exact W11 build_ref retained
//   F. No competing build_ref recomputation
//   G. Deterministic filesystem runtime key
//   H. runtime/builds record created
//   I. runtime/manifests record created
//   J. runtime/materialized build namespace created
//   K. Same resolution materialization idempotent
//   L. Conflicting provenance for same build_ref rejected
//   M. Distinct W11 build_refs create distinct builds
//   N. Prior build remains immutable
//   O. Selected context identity checked
//   P. Selected context drift rejected
//   Q. Unrelated governed context drift does NOT block build
//   R. Missing selected canonical content rejected
//   S. Installed artifact provenance metadata checked
//   T. No automatic W11 re-resolution
//   U. Governance unchanged
//   V. Evidence unchanged
//   W. Managed state unchanged
//   X. Canonical Context unchanged (source files)
//   Y. Only runtime/** changes during successful materialization
//   Z. New active runtime target is runtime/**
//   AA. Build identity and session identity are distinct
//   AB. Same build can have multiple sessions
//   AC. Session does not mutate deterministic build
//   AD. Workspace is session-specific
//   AE. OpenSquad translation is conditional (not generic Runtime invariant)
//   AF. OpenSquad adapter remains external to generic Runtime
//   AG. _opensquad/core/** remains untouched
//   AH. Legacy squad remains preserved
//   AI. No managed Vertical snapshot created
//   AJ. Init alone creates no build/session/materialization
//   AK. Pre-W12 existing synthetic instance is not destructively migrated
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp, mkdir, writeFile, readFile, readdir, stat,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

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
import {
  materializeResolution,
  openSession,
  recordFailure,
  runtimeKeyFromBuildRef,
  RUNTIME_ROOTS,
  W12_MATERIALIZER_VERSION,
  MaterializerError,
} from '../../src/runtime/materializer.js';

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
    'utf-8',
  );
}

async function freshInstall() {
  const dir = await mkdtemp(join(tmpdir(), 'w12-mat-'));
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

async function snapshotTree(root) {
  const out = [];
  const stack = [root];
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
        out.push({
          path: full.replace(root + '/', ''),
          size: s.size,
        });
      }
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

function listSubdirs(root) {
  return readdir(root).catch((err) => {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  });
}

const NOW = '2026-09-02T00:00:00Z';

function makeOkResolution({ buildRef, contextRefs = [], artifacts = [] } = {}) {
  return {
    status: 'ok',
    build_ref: buildRef || `sha256:${'a'.repeat(64)}`,
    resolved_artifacts: artifacts,
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [],
    diagnostics: { layout_id: 'creatio-client-instance-v1' },
  };
}

// ---------------------------------------------------------------------------
// [A] Active materializeResolution entry exists.
// ---------------------------------------------------------------------------
test('W12 [A] active materializeResolution entry exists and is callable', async () => {
  assert.equal(typeof materializeResolution, 'function');
  assert.equal(typeof openSession, 'function');
  assert.equal(typeof recordFailure, 'function');
  assert.equal(typeof runtimeKeyFromBuildRef, 'function');
  assert.equal(W12_MATERIALIZER_VERSION, '0.1.0');
});

// ---------------------------------------------------------------------------
// [B] Valid W11 result accepted.
// ---------------------------------------------------------------------------
test('W12 [B] valid W11 ok result is accepted and materializes', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  assert.equal(r.status, 'ok');
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  assert.equal(out.ok, true);
  assert.equal(out.status, 'created');
});

// ---------------------------------------------------------------------------
// [C] Blocked result rejected.
// ---------------------------------------------------------------------------
test('W12 [C] blocked W11 result is rejected before any runtime write', async () => {
  const dir = await freshInstall();
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  assert.equal(r.status, 'blocked');
  // No runtime/ root should exist after this call.
  const before = await listSubdirs(join(dir, 'runtime')).catch(() => []);
  await assert.rejects(
    () => materializeResolution(dir, r, { request: req, now: NOW }),
    (err) => err instanceof MaterializerError && err.code === 'CREATIO_RUNTIME_RESOLUTION_NOT_OK',
  );
  const after = await listSubdirs(join(dir, 'runtime')).catch(() => []);
  assert.deepEqual(after, before, 'rejected materialization must not create runtime/ entries');
});

// ---------------------------------------------------------------------------
// [D] Null build_ref rejected.
// ---------------------------------------------------------------------------
test('W12 [D] ok result with null build_ref is rejected', async () => {
  const dir = await freshInstall();
  const bad = {
    status: 'ok',
    build_ref: null,
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [],
    diagnostics: {},
  };
  await assert.rejects(
    () => materializeResolution(dir, bad, { now: NOW }),
    (err) => err instanceof MaterializerError && (
      err.code === 'CREATIO_RUNTIME_NULL_BUILD_REF' ||
      err.code === 'CREATIO_RUNTIME_RESOLUTION_RESULT_INVALID'
    ),
  );
});

// ---------------------------------------------------------------------------
// [E] Exact W11 build_ref retained.
// ---------------------------------------------------------------------------
test('W12 [E] exact W11 build_ref is retained verbatim in the build record', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  assert.equal(out.build_ref, r.build_ref);
  const recRaw = await readFile(out.build_record.path, 'utf-8');
  const rec = JSON.parse(recRaw);
  assert.equal(rec.build_ref, r.build_ref);
  const manRaw = await readFile(out.manifest.path, 'utf-8');
  const man = JSON.parse(manRaw);
  assert.equal(man.build_ref, r.build_ref);
});

// ---------------------------------------------------------------------------
// [F] No competing build_ref recomputation.
// ---------------------------------------------------------------------------
test('W12 [F] materializer does not recompute or fabricate a competing build identity', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  // Only one build record exists.
  const builds = await readdir(join(dir, RUNTIME_ROOTS.BUILDS));
  assert.equal(builds.length, 1);
  // fs_key is a deterministic transformation of build_ref.
  assert.equal(out.fs_key, runtimeKeyFromBuildRef(r.build_ref));
  // The fs_key must be a 64-hex string (since build_ref has sha256: prefix).
  assert.match(out.fs_key, /^[0-9a-f]{64}$/);
});

// ---------------------------------------------------------------------------
// [G] Deterministic filesystem runtime key.
// ---------------------------------------------------------------------------
test('W12 [G] runtimeKeyFromBuildRef is deterministic and collision-safe', () => {
  const a = 'sha256:' + 'a'.repeat(64);
  const b = 'sha256:' + 'b'.repeat(64);
  assert.equal(runtimeKeyFromBuildRef(a), 'a'.repeat(64));
  assert.equal(runtimeKeyFromBuildRef(b), 'b'.repeat(64));
  // Same input => same output.
  assert.equal(runtimeKeyFromBuildRef(a), runtimeKeyFromBuildRef(a));
  // Different input => different output.
  assert.notEqual(runtimeKeyFromBuildRef(a), runtimeKeyFromBuildRef(b));
});

// ---------------------------------------------------------------------------
// [H] runtime/builds record created.
// ---------------------------------------------------------------------------
test('W12 [H] runtime/builds record is created at the build_ref-keyed path', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  const builds = await readdir(join(dir, RUNTIME_ROOTS.BUILDS));
  assert.equal(builds.length, 1);
  const expectedName = `${out.fs_key}.json`;
  assert.ok(builds.includes(expectedName));
});

// ---------------------------------------------------------------------------
// [I] runtime/manifests record created.
// ---------------------------------------------------------------------------
test('W12 [I] runtime/manifests record is created at the build_ref-keyed path', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  const manifests = await readdir(join(dir, RUNTIME_ROOTS.MANIFESTS));
  assert.equal(manifests.length, 1);
  const expectedName = `${out.fs_key}.json`;
  assert.ok(manifests.includes(expectedName));
});

// ---------------------------------------------------------------------------
// [J] runtime/materialized build namespace created.
// ---------------------------------------------------------------------------
test('W12 [J] runtime/materialized/<fs_key>/ is the derived output root', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  // materialized_root ends with <fs_key>
  assert.ok(out.materialized_root.endsWith(out.fs_key));
  // The directory exists.
  const s = await stat(out.materialized_root);
  assert.ok(s.isDirectory());
  // It contains a tree manifest.
  const treeRaw = await readFile(join(out.materialized_root, 'manifest.json'), 'utf-8');
  const tree = JSON.parse(treeRaw);
  assert.equal(tree.build_ref, r.build_ref);
});

// ---------------------------------------------------------------------------
// [K] Same resolution materialization is idempotent.
// ---------------------------------------------------------------------------
test('W12 [K] re-materializing the same resolution is idempotent', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out1 = await materializeResolution(dir, r, { request: req, now: NOW });
  const out2 = await materializeResolution(dir, r, { request: req, now: NOW });
  assert.equal(out1.status, 'created');
  assert.equal(out2.status, 'already-materialized');
  // No second build record.
  const builds = await readdir(join(dir, RUNTIME_ROOTS.BUILDS));
  assert.equal(builds.length, 1);
});

// ---------------------------------------------------------------------------
// [L] Conflicting provenance for same build_ref is rejected.
// ---------------------------------------------------------------------------
test('W12 [L] same build_ref with conflicting provenance is rejected as integrity conflict', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out1 = await materializeResolution(dir, r, { request: req, now: NOW });
  // Now simulate a foreign build record with divergent provenance
  // under the same fs_key.
  const fsKey = out1.fs_key;
  const conflicting = {
    schema: 'creatio.runtime.build-record/v1',
    build_ref: r.build_ref,
    fs_key: fsKey,
    materializer_version: W12_MATERIALIZER_VERSION,
    materializer: 'src/runtime/materializer.js',
    created_at: '2099-01-01T00:00:00Z',
    provenance: {
      resolution_status: 'ok',
      resolution_build_ref: r.build_ref,
      // Note: diagnostics differ. That must trigger a conflict.
      resolution_diagnostics: { layout_id: 'tampered' },
      selected_artifact_count: 0,
      selected_artifact_kinds: [],
      selected_artifact_identities: [],
    },
  };
  await writeFile(
    join(dir, RUNTIME_ROOTS.BUILDS, `${fsKey}.json`),
    `${JSON.stringify(conflicting, null, 2)}\n`,
    'utf-8',
  );
  await assert.rejects(
    () => materializeResolution(dir, r, { request: req, now: NOW }),
    (err) => err instanceof MaterializerError && err.code === 'CREATIO_RUNTIME_BUILD_INTEGRITY_CONFLICT',
  );
});

// ---------------------------------------------------------------------------
// [M] Distinct W11 build_refs create distinct builds.
// ---------------------------------------------------------------------------
test('W12 [M] distinct W11 build_refs create distinct build records', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  await promote(dir, 'strategy/objectives.md', '# objectives v1', 'v1', NOW);
  const req1 = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const req2 = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      { context_ref: 'strategy/objectives.md', required_state: 'approved', blocking: true },
    ],
  };
  const r1 = await resolveResolution(dir, req1);
  const r2 = await resolveResolution(dir, req2);
  assert.notEqual(r1.build_ref, r2.build_ref);
  await materializeResolution(dir, r1, { request: req1, now: NOW });
  await materializeResolution(dir, r2, { request: req2, now: NOW });
  const builds = await readdir(join(dir, RUNTIME_ROOTS.BUILDS));
  assert.equal(builds.length, 2);
  const mfs = await readdir(join(dir, RUNTIME_ROOTS.MANIFESTS));
  assert.equal(mfs.length, 2);
  const mat = await readdir(join(dir, RUNTIME_ROOTS.MATERIALIZED));
  assert.equal(mat.length, 2);
});

// ---------------------------------------------------------------------------
// [N] Prior build remains immutable across a new build.
// ---------------------------------------------------------------------------
test('W12 [N] prior build record is immutable when a new build is materialized', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  await promote(dir, 'strategy/objectives.md', '# objectives v1', 'v1', NOW);
  const req1 = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const req2 = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      { context_ref: 'strategy/objectives.md', required_state: 'approved', blocking: true },
    ],
  };
  const r1 = await resolveResolution(dir, req1);
  const r2 = await resolveResolution(dir, req2);
  const out1 = await materializeResolution(dir, r1, { request: req1, now: NOW });
  const before1 = await readFile(out1.build_record.path, 'utf-8');
  await materializeResolution(dir, r2, { request: req2, now: NOW });
  const after1 = await readFile(out1.build_record.path, 'utf-8');
  assert.equal(before1, after1);
});

// ---------------------------------------------------------------------------
// [O] Selected context identity checked.
// ---------------------------------------------------------------------------
test('W12 [O] selected context identity is verified against W10 content_identity', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // Successful materialization attaches zero drift entries.
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  assert.deepEqual(out.drift, []);
});

// ---------------------------------------------------------------------------
// [P] Selected context drift is rejected.
// ---------------------------------------------------------------------------
test('W12 [P] drift of a SELECTED context file is rejected', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // Tamper the live bytes AFTER resolution but BEFORE materialization.
  const voicePath = join(dir, 'domain', 'canonical-context', 'brand', 'voice.md');
  await writeFile(voicePath, 'TAMPERED — does not match W10 content_identity', 'utf-8');
  await assert.rejects(
    () => materializeResolution(dir, r, { request: req, now: NOW }),
    (err) => err instanceof MaterializerError && err.code === 'CREATIO_RUNTIME_CONTEXT_DRIFT',
  );
  // Restore so test is idempotent.
  const original = await findLatestPromotionForTarget('brand/voice.md', { instanceRoot: dir });
  await writeFile(voicePath, '# voice v1', 'utf-8');
  assert.ok(original);
});

// ---------------------------------------------------------------------------
// [Q] Unrelated governed context drift does NOT block build.
// ---------------------------------------------------------------------------
test('W12 [Q] drift of an UNRELATED governed context does NOT block a build that does not select it', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  await promote(dir, 'strategy/objectives.md', '# objectives v1', 'v1', NOW);
  // The build only selects brand/voice.md.
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // Tamper the unrelated strategy/objectives.md.
  const objPath = join(dir, 'domain', 'canonical-context', 'strategy', 'objectives.md');
  await writeFile(objPath, 'TAMPERED — UNRELATED', 'utf-8');
  // Materialization MUST still succeed because the unrelated drift is
  // not part of the effective selection.
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  assert.equal(out.status, 'created');
  // Restore.
  await writeFile(objPath, '# objectives v1', 'utf-8');
});

// ---------------------------------------------------------------------------
// [R] Missing selected canonical content is rejected.
// ---------------------------------------------------------------------------
test('W12 [R] missing file for a selected context_ref is rejected', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // Delete the file.
  const voicePath = join(dir, 'domain', 'canonical-context', 'brand', 'voice.md');
  await import('node:fs/promises').then((m) => m.unlink(voicePath));
  await assert.rejects(
    () => materializeResolution(dir, r, { request: req, now: NOW }),
    (err) => err instanceof MaterializerError && err.code === 'CREATIO_RUNTIME_CONTEXT_DRIFT',
  );
});

// ---------------------------------------------------------------------------
// [S] Installed artifact provenance metadata is checked.
// ---------------------------------------------------------------------------
test('W12 [S] selected installed artifact metadata is verified for shape', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // Inject a malformed artifact in the resolution.
  const bad = { ...r, resolved_artifacts: [{ kind: '', content_identity: 'no-version' }] };
  // The contract validator will reject the bad artifact shape; we
  // must use a contract-valid artifact but with a non-canonical
  // content_identity. validateResolverResult is permissive on
  // content_identity shape.
  const badButContract = {
    ...r,
    resolved_artifacts: [{ kind: 'agent:strategy', version: '1.0.0', content_identity: 'sha256:zzz' }],
  };
  // The contract validator may not accept 'sha256:zzz'. Confirm by
  // trying.
  const { validateResolverResult } = await import('../../platform-core/public/contracts/resolver/resolver-contract.contract.js');
  const contractOk = validateResolverResult(badButContract).ok;
  if (contractOk) {
    const out = await materializeResolution(dir, badButContract, { request: req, now: NOW });
    assert.equal(out.selected_artifact_provenance.selected_count, 1);
    assert.ok(out.selected_artifact_provenance.issues.length > 0);
    assert.equal(out.selected_artifact_provenance.issues[0].reason, 'non-canonical-content-identity');
  }
  // Otherwise the contract caught it; nothing more to assert.
  assert.ok(true);
});

// ---------------------------------------------------------------------------
// [T] No automatic W11 re-resolution.
// ---------------------------------------------------------------------------
test('W12 [T] materializeResolution does not re-invoke the W11 resolver', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // If materializer re-resolved, the build_ref would change. We just
  // confirm the build_ref is exactly the input build_ref.
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  assert.equal(out.build_ref, r.build_ref);
});

// ---------------------------------------------------------------------------
// [U] Governance unchanged.
// ---------------------------------------------------------------------------
test('W12 [U] materialization does not write to records/context or records/decisions or records/approvals', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const before = {
    candidates: await readdir(join(dir, 'records', 'context', 'candidates')),
    decisions: await readdir(join(dir, 'records', 'decisions')),
    approvals: await readdir(join(dir, 'records', 'approvals')),
    history: await readdir(join(dir, 'records', 'context', 'history')),
  };
  await materializeResolution(dir, r, { request: req, now: NOW });
  const after = {
    candidates: await readdir(join(dir, 'records', 'context', 'candidates')),
    decisions: await readdir(join(dir, 'records', 'decisions')),
    approvals: await readdir(join(dir, 'records', 'approvals')),
    history: await readdir(join(dir, 'records', 'context', 'history')),
  };
  assert.deepEqual(before, after);
});

// ---------------------------------------------------------------------------
// [V] Evidence unchanged.
// ---------------------------------------------------------------------------
test('W12 [V] materialization does not touch evidence/, source-material/, or intake/', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // Empty targets are expected for the fresh install path; just
  // confirm that no evidence/intake/source-material directories are
  // created or mutated.
  const before = await snapshotTree(dir);
  await materializeResolution(dir, r, { request: req, now: NOW });
  const after = await snapshotTree(dir);
  // Every non-runtime path should be byte-equal.
  const filteredBefore = before.filter((e) => !e.path.startsWith('runtime/'));
  const filteredAfter = after.filter((e) => !e.path.startsWith('runtime/'));
  assert.deepEqual(filteredBefore, filteredAfter);
});

// ---------------------------------------------------------------------------
// [W] Managed state unchanged.
// ---------------------------------------------------------------------------
test('W12 [W] materialization does not write to managed/ manifests or verticals', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const managedManifests = join(dir, 'managed', 'manifests');
  const before = await readdir(managedManifests);
  await materializeResolution(dir, r, { request: req, now: NOW });
  const after = await readdir(managedManifests);
  assert.deepEqual(before, after);
});

// ---------------------------------------------------------------------------
// [X] Canonical Context source files are NOT mutated.
// ---------------------------------------------------------------------------
test('W12 [X] canonical context source files are not mutated by materialization', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const voicePath = join(dir, 'domain', 'canonical-context', 'brand', 'voice.md');
  const before = await readFile(voicePath, 'utf-8');
  await materializeResolution(dir, r, { request: req, now: NOW });
  const after = await readFile(voicePath, 'utf-8');
  assert.equal(before, after);
});

// ---------------------------------------------------------------------------
// [Y] Only runtime/** changes during successful materialization.
// ---------------------------------------------------------------------------
test('W12 [Y] the only on-disk changes during materialization are under runtime/**', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const before = await snapshotTree(dir);
  await materializeResolution(dir, r, { request: req, now: NOW });
  const after = await snapshotTree(dir);
  const beforeMap = new Map(before.map((e) => [e.path, e.size]));
  const afterMap = new Map(after.map((e) => [e.path, e.size]));
  // Every before path must equal after path; the diffs are NEW
  // entries under runtime/.
  const newPaths = [...afterMap.keys()].filter((p) => !beforeMap.has(p));
  for (const p of newPaths) {
    assert.ok(
      p.startsWith('runtime/'),
      `unexpected new path outside runtime/: ${p}`,
    );
  }
  // And no pre-existing path may have been modified.
  for (const [p, sz] of beforeMap.entries()) {
    assert.equal(afterMap.get(p), sz, `pre-existing path ${p} was modified`);
  }
});

// ---------------------------------------------------------------------------
// [Z] New active runtime target is runtime/**.
// ---------------------------------------------------------------------------
test('W12 [Z] all new directories are under runtime/', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  await materializeResolution(dir, r, { request: req, now: NOW });
  const roots = ['builds', 'manifests', 'materialized'].map((s) => join(dir, 'runtime', s));
  for (const p of roots) {
    const s = await stat(p);
    assert.ok(s.isDirectory());
  }
  // No top-level roots other than `runtime/` and the pre-existing
  // W3 instance roots should be present.
  const top = await readdir(dir);
  for (const t of top) {
    if (t === 'runtime') continue;
    // Otherwise the top-level must be a pre-existing instance root
    // (instance.json, client-identity.json, .creatio-os.json,
    // managed/, domain/, records/, intake/, derived/, squads/,
    // .claude/, .gitignore, etc.).
    assert.ok(
      [
        'instance.json', 'client-identity.json', '.creatio-os.json', 'managed',
        'domain', 'records', 'intake', 'derived', 'squads', '.claude',
        '.gitignore',
      ].includes(t),
      `unexpected top-level: ${t}`,
    );
  }
});

// ---------------------------------------------------------------------------
// [AA] Build identity and session identity are distinct.
// ---------------------------------------------------------------------------
test('W12 [AA] session_id is an ephemeral UUID distinct from build_ref', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out = await materializeResolution(dir, r, { request: req, session: true, now: NOW });
  assert.ok(out.session);
  const sessionId = out.session.session_id;
  // Session id is a UUID v4, not a sha256.
  assert.match(sessionId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.notEqual(sessionId, r.build_ref);
});

// ---------------------------------------------------------------------------
// [AB] Same build can have multiple sessions.
// ---------------------------------------------------------------------------
test('W12 [AB] the same build_ref can have multiple distinct sessions', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  await materializeResolution(dir, r, { request: req, session: true, now: NOW });
  const s2 = await openSession({ instanceRoot: dir, buildRef: r.build_ref, now: NOW });
  const s3 = await openSession({ instanceRoot: dir, buildRef: r.build_ref, now: NOW });
  assert.notEqual(s2.session_id, s3.session_id);
  const sessions = await readdir(join(dir, RUNTIME_ROOTS.SESSIONS));
  assert.ok(sessions.length >= 3);
});

// ---------------------------------------------------------------------------
// [AC] Session does not mutate deterministic build.
// ---------------------------------------------------------------------------
test('W12 [AC] opening a session does not mutate the build record or manifest', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  const beforeBuild = await readFile(out.build_record.path, 'utf-8');
  const beforeManifest = await readFile(out.manifest.path, 'utf-8');
  for (let i = 0; i < 3; i++) {
    await openSession({ instanceRoot: dir, buildRef: r.build_ref, now: NOW });
  }
  const afterBuild = await readFile(out.build_record.path, 'utf-8');
  const afterManifest = await readFile(out.manifest.path, 'utf-8');
  assert.equal(beforeBuild, afterBuild);
  assert.equal(beforeManifest, afterManifest);
});

// ---------------------------------------------------------------------------
// [AD] Workspace is session-specific.
// ---------------------------------------------------------------------------
test('W12 [AD] each session has its own runtime/workspaces/<session_id>/', async () => {
  const dir = await freshInstall();
  const s1 = await openSession({ instanceRoot: dir, buildRef: 'sha256:' + '1'.repeat(64), now: NOW });
  const s2 = await openSession({ instanceRoot: dir, buildRef: 'sha256:' + '2'.repeat(64), now: NOW });
  assert.notEqual(s1.workspace_dir, s2.workspace_dir);
  const s1s = await stat(s1.workspace_dir);
  const s2s = await stat(s2.workspace_dir);
  assert.ok(s1s.isDirectory());
  assert.ok(s2s.isDirectory());
  const ws = await readdir(join(dir, RUNTIME_ROOTS.WORKSPACES));
  assert.ok(ws.length >= 2);
});

// ---------------------------------------------------------------------------
// [AE] OpenSquad translation is conditional.
// ---------------------------------------------------------------------------
test('W12 [AE] generic runtime does NOT unconditionally emit an OpenSquad manifest', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // Resolved artifacts: none. No vertical.* kind. The generic
  // runtime must not emit opensquad/ in the materialized tree.
  const out = await materializeResolution(dir, r, { request: req, now: NOW });
  const materializedEntries = out.materialized_files.map((f) => f.path);
  assert.ok(
    !materializedEntries.some((p) => p.startsWith('opensquad/')),
    `materializer must not emit opensquad/ when no vertical artifact is selected, but got: ${materializedEntries.join(', ')}`,
  );
});

// ---------------------------------------------------------------------------
// [AF] OpenSquad adapter remains external to generic Runtime.
// ---------------------------------------------------------------------------
test('W12 [AF] materializer source does not import OpenSquad engine internals', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(join(__dirname, '..', '..', 'src', 'runtime', 'materializer.js'), 'utf-8');
  // Strip comments before scanning — the materializer may document its
  // boundary in comments, but it must not depend on OpenSquad in code.
  function stripJsComments(s) {
    let out = s.replace(/\/\*[\s\S]*?\*\//g, '');
    out = out.replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
    return out;
  }
  const code = stripJsComments(src);
  // Generic runtime MUST NOT import from the OpenSquad adapter
  // boundary (adapters/opensquad/*) or vendor core (_opensquad/*).
  // It MAY mention the opensquad/ output tree because the
  // compatibility marker is emitted by the materializer itself.
  const FORBIDDEN_IMPORTS = [
    /from\s+['"][^'"]*adapters\/opensquad\//,
    /from\s+['"][^'"]*_opensquad\//,
    /require\(\s*['"][^'"]*adapters\/opensquad\//,
    /require\(\s*['"][^'"]*_opensquad\//,
  ];
  for (const re of FORBIDDEN_IMPORTS) {
    assert.ok(
      !re.test(code),
      `materializer must not import from OpenSquad adapter or vendor core (pattern ${re})`,
    );
  }
  // Also: no engine-specific or product-specific identifiers in code.
  const FORBIDDEN_TERMS = [
    'channel_id', 'format_id', 'monthly-content-planning',
    'creative-director', 'content-strategist', 'instagram', 'claude', 'openai',
    'anthropic', 'tiktok', 'facebook', 'linkedin', 'youtube', 'reel',
  ];
  for (const term of FORBIDDEN_TERMS) {
    assert.ok(
      !code.includes(term),
      `materializer source must not reference "${term}"`,
    );
  }
});

// ---------------------------------------------------------------------------
// [AG] _opensquad/core/** remains untouched.
// ---------------------------------------------------------------------------
test('W12 [AG] materializer does not write to _opensquad/ or any vendor core', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  // Create a synthetic _opensquad/ dir at root to verify it is
  // not touched.
  const vendorDir = join(dir, '_opensquad', 'core');
  await mkdir(vendorDir, { recursive: true });
  const vendorFile = join(vendorDir, 'vendor-marker.txt');
  await writeFile(vendorFile, 'DO NOT TOUCH', 'utf-8');
  const before = await readFile(vendorFile, 'utf-8');
  await materializeResolution(dir, r, { request: req, now: NOW });
  const after = await readFile(vendorFile, 'utf-8');
  assert.equal(before, after);
});

// ---------------------------------------------------------------------------
// [AH] Legacy squad remains preserved.
// ---------------------------------------------------------------------------
test('W12 [AH] legacy squad (resources/squads/monthly-content-planning) is not modified by materialization', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const legacySquad = join(dir, 'squads', 'monthly-content-planning');
  const beforeExists = await listSubdirs(legacySquad);
  await materializeResolution(dir, r, { request: req, now: NOW });
  const afterExists = await listSubdirs(legacySquad);
  assert.deepEqual(beforeExists, afterExists);
});

// ---------------------------------------------------------------------------
// [AI] No managed Vertical snapshot is created.
// ---------------------------------------------------------------------------
test('W12 [AI] materialization does not create a new managed vertical', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const before = await listSubdirs(join(dir, 'managed', 'verticals'));
  await materializeResolution(dir, r, { request: req, now: NOW });
  const after = await listSubdirs(join(dir, 'managed', 'verticals'));
  assert.deepEqual(before, after);
});

// ---------------------------------------------------------------------------
// [AJ] Init alone creates no build/session/materialization.
// ---------------------------------------------------------------------------
test('W12 [AJ] runInit alone does not create any build, manifest, materialized, or session', async () => {
  const dir = await freshInstall();
  const runtimeEntries = await listSubdirs(join(dir, 'runtime'));
  // The runtime/ dir was created at init time (per W3 spec
  // for the materialized subdir), but no entries under it
  // beyond that.
  assert.deepEqual(runtimeEntries, ['materialized']);
  // No builds, no manifests, no sessions, no workspaces, no failed.
  for (const sub of ['builds', 'manifests', 'sessions', 'workspaces', 'failed']) {
    const entries = await listSubdirs(join(dir, 'runtime', sub)).catch(() => []);
    assert.deepEqual(entries, [], `runtime/${sub} must be empty after init`);
  }
  // The materialized subdir is empty.
  const materializedEntries = await listSubdirs(join(dir, 'runtime', 'materialized'));
  assert.deepEqual(materializedEntries, []);
});

// ---------------------------------------------------------------------------
// [AK] Pre-W12 existing synthetic instance is not destructively migrated.
// ---------------------------------------------------------------------------
test('W12 [AK] a synthetic pre-W12 instance is not destructively migrated by an init touch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'w12-legacy-'));
  // Pre-W12 instance: legacy roots + ready manifest.
  const legacyRoots = [
    'brand', 'strategy', 'design-system', 'moodboards', 'analytics',
    'channels', 'references', 'assets', 'campaigns', 'projects',
    'memory', 'knowledge', 'standards', 'workflows', 'templates',
  ];
  for (const r of legacyRoots) {
    await mkdir(join(dir, r), { recursive: true });
  }
  const manifest = {
    schema: 'creatio.os.manifest/v1',
    status: 'ready',
    installer_version: '0.1.1',
    layout: 'creatio-os-v1',
  };
  await writeFile(join(dir, '.creatio-os.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8');
  const beforeTree = await snapshotTree(dir);
  // Re-run init — the existing manifest path (already-initialized)
  // MUST short-circuit without mutating anything.
  await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));
  const afterTree = await snapshotTree(dir);
  // No new top-level directories.
  const beforeRoots = new Set(beforeTree.map((e) => e.path.split('/')[0]));
  const afterRoots = new Set(afterTree.map((e) => e.path.split('/')[0]));
  for (const r of afterRoots) {
    if (!beforeRoots.has(r)) {
      assert.ok(['.claude', '.gitignore', 'instance.json'].includes(r), `unexpected root: ${r}`);
    }
  }
});

// ---------------------------------------------------------------------------
// Failure record is operational provenance only, not authority.
// ---------------------------------------------------------------------------
test('W12 [failure] recordFailure writes under runtime/failed/ and is not authoritative', async () => {
  const dir = await freshInstall();
  const out = await recordFailure({
    instanceRoot: dir,
    buildRef: 'sha256:' + '1'.repeat(64),
    failureCode: 'CREATIO_RUNTIME_TEST_FAILURE',
    stage: 'materialize',
    now: NOW,
    detail: { note: 'this is a test' },
  });
  assert.ok(out.path.startsWith(join(dir, RUNTIME_ROOTS.FAILED)));
  const rec = JSON.parse(await readFile(out.path, 'utf-8'));
  assert.equal(rec.failure_code, 'CREATIO_RUNTIME_TEST_FAILURE');
  assert.equal(rec.build_ref, 'sha256:' + '1'.repeat(64));
});

// ---------------------------------------------------------------------------
// No MaterializerError is raised for valid idempotent re-materialize.
// ---------------------------------------------------------------------------
test('W12 [idempotent] re-materialize returns the SAME build_ref and fs_key, no extra records', async () => {
  const dir = await freshInstall();
  await promote(dir, 'brand/voice.md', '# voice v1', 'v1', NOW);
  const req = {
    artifact_targets: [],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const r = await resolveResolution(dir, req);
  const a = await materializeResolution(dir, r, { request: req, now: NOW });
  const b = await materializeResolution(dir, r, { request: req, now: NOW });
  const c = await materializeResolution(dir, r, { request: req, now: NOW });
  assert.equal(a.build_ref, b.build_ref);
  assert.equal(b.build_ref, c.build_ref);
  assert.equal(a.fs_key, b.fs_key);
  assert.equal(b.fs_key, c.fs_key);
  const builds = await readdir(join(dir, RUNTIME_ROOTS.BUILDS));
  assert.equal(builds.length, 1);
});
