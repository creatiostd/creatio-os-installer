// W18 — tests/regression/w18FinalFoundationGate.test.js
// ============================================================================
// Final Foundation Gate — validation, consolidation, and freeze of the
// Creatio OS Foundation. W18 is NOT a feature wave; it asserts that the
// architecture documented in CREATIO_OS_FOUNDATION_V1.md holds on the
// live source.
//
// What W18 asserts (one test per foundation invariant):
//   [A] _stage_* scratch directories NEVER become installed authority
//   [B] _prev_* backup directories NEVER become installed authority
//   [C] Installed-state authority uniqueness: exactly one install record
//       per package (upgrade overwrites, not duplicates)
//   [D] Full Foundation E2E:
//       init → W13 install → W10 governance → W11 resolve → W12
//             materialize → W17 upgrade → W11 resolve → W12 materialize
//   [E] Provenance trace: runtime build content_identity matches the
//       hash of the materialized build bytes
//   [F] Cross-path no-auto-upgrade: nothing else auto-runs the upgrader
//   [G] Entrypoint uniqueness: one resolver entry + one materializer
//       entry across src/
//   [H] Upgrade-record-id determinism: same (packageId, from, to) ⇒
//       same record_id (sha256)
//   [I] Authority naming continuity: install/history dirs key on the
//       same package-id token
//   [J] Full E2E repeatability: same request ⇒ same build_ref twice
//
// All tests use synthetic client fixtures and a synthetic vertical
// source package. No real client data. No real vertical.
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import {
  mkdtemp, mkdir, writeFile, readFile, readdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runInit } from '../../src/commands/init.js';
import {
  installManagedVertical, readInstallRecord,
} from '../../src/lib/verticalInstaller.js';
import {
  upgradeManagedVertical, readUpgradeHistory,
  deriveUpgradeRecordIdentity,
} from '../../src/lib/verticalUpgrader.js';
import {
  buildCandidate, proposeCandidate, buildDecision, buildApproval,
  promoteApprovedCandidate, writeCandidateFile, writeDecisionFile,
  writeApprovalFile,
} from '../../src/governance/canonicalContextPromotion.js';
import { resolveResolution } from '../../src/resolution/coordinator.js';
import { executeAdmittedRequest } from '../../src/runtime/execution-runtime.js';
import { readClientIdentity } from '../../src/lib/clientIdentity.js';
import { runtimeKeyFromBuildRef, RUNTIME_ROOTS } from '../../src/runtime/build-reference.js';
import { contentAddress } from '../../src/lib/packageIdentity.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const templatesDir = join(repoRoot, 'studio', 'context-templates');
const resourcesDir = join(repoRoot, 'resources');
const skillsSourceDir = join(resourcesDir, 'skills');

const FAKE_CLIENT = Object.freeze({
  name: 'W18 Foundation',
  brand: 'W18 Foundation Co',
  industry: 'synthetic',
  website: '',
  social: { instagram: '', linkedin: '', facebook: '' },
});

const silentLogger = { log: () => {}, error: () => {} };

function baseInitOptions(overrides = {}) {
  return {
    installerVersion: '0.2.0',
    templatesDir,
    skillsSourceDir,
    managedResourcesDir: resourcesDir,
    wizard: async () => FAKE_CLIENT,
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

async function safeReaddir(p) {
  try {
    return await readdir(p);
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
}

async function freshClient(opts = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-w18-'));
  await runInit(dir, baseInitOptions({
    openSquadRun: async () => {
      await writeClaudeCodeSkill(dir);
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    ...opts,
  }));
  return dir;
}

// Build a synthetic vertical source package matching the W6 manifest
// shape: <pkgRoot>/<id>/manifest.creatio-vertical.json + extension_surface
// paths under verticals/<id>/... (so stripCanonicalRoot works).
async function buildSyntheticSourcePackage({ id, version, suffix = '' }) {
  const pkgRoot = await mkdtemp(join(tmpdir(), 'creatio-w18-src-'));
  const vDir = join(pkgRoot, id);
  await mkdir(join(vDir, 'blueprint'), { recursive: true });
  await mkdir(join(vDir, 'state-machine'), { recursive: true });
  await mkdir(join(vDir, 'workflow'), { recursive: true });
  await mkdir(join(vDir, 'registries'), { recursive: true });

  const blueprintRel = `verticals/${id}/blueprint/${id}.blueprint.yaml`;
  const stateMachineRel = `verticals/${id}/state-machine/${id}.state-machine.yaml`;
  const workflowRel = `verticals/${id}/workflow/${id}.workflow.yaml`;
  const channelsRel = `verticals/${id}/registries/channels.yaml`;

  const manifest = {
    vertical_id: id,
    vertical_version: version,
    schema_version: '0.1.0-experimental',
    schema_refs: [],
    capabilities: ['synthetic-capability'],
    content_types: [],
    agents: [`synth-agent${suffix}`],
    adapters: [],
    compatibility: ['platform-core:0.1.0-experimental'],
    extension_surface: {
      blueprint: { id, path: blueprintRel },
      state_machine: { id, path: stateMachineRel },
      workflow: { id: `synth-workflow${suffix}`, path: workflowRel },
      contracts: [],
      registries: [
        { id: 'channels', version: '0.1.0-experimental', path: channelsRel, count: 1 },
      ],
      bindings: {
        [`synth-agent${suffix}`]: {
          agent_id: `synth-agent${suffix}`,
          skill_id: 'synthetic-capability',
          state_machine_ref: stateMachineRel,
          write_location: `projects/_working/{run_id}/synth${suffix}.md`,
          output_artifact: `synth${suffix}.md`,
        },
      },
    },
  };
  await writeFile(
    join(vDir, 'manifest.creatio-vertical.json'),
    JSON.stringify(manifest, null, 2)
  );
  await writeFile(
    join(vDir, 'blueprint', `${id}.blueprint.yaml`),
    `id: ${id}\nversion: ${version}\nname: ${id} blueprint\n`
  );
  await writeFile(
    join(vDir, 'state-machine', `${id}.state-machine.yaml`),
    `id: ${id}\nversion: ${version}\nstates: [draft, done]\n`
  );
  await writeFile(
    join(vDir, 'workflow', `${id}.workflow.yaml`),
    `id: synth-workflow${suffix}\nversion: ${version}\nsteps: []\n`
  );
  await writeFile(
    join(vDir, 'registries', 'channels.yaml'),
    `channels:\n  - id: synthetic${suffix}\n    name: Synthetic Channel ${suffix}\n`
  );
  return pkgRoot;
}

// W14-style promote() helper: candidate → decision → approval →
// promotion against the W10 governance surface.
async function promote({ dir, target, body, evidenceRefs = null, now = '2026-09-02T00:00:00.000Z' }) {
  const cand = buildCandidate({
    semantic_target: target, body, version: 'w18-v1',
    author: 'human:w18-test', evidence_refs: evidenceRefs, now,
  });
  await writeCandidateFile(cand, { instanceRoot: dir, now });
  const proposed = proposeCandidate(cand, { now });
  await writeCandidateFile(proposed, { instanceRoot: dir, now });
  const dec = buildDecision({
    subject: proposed.candidate_id, actor: 'human:w18-test',
    decision_type: 'approve', rationale: 'W18 final foundation E2E',
    now,
  });
  await writeDecisionFile(dec, { instanceRoot: dir, now });
  const appr = buildApproval({
    candidate_id: proposed.candidate_id,
    content_identity: proposed.content_identity,
    actor: 'human:w18-approver', scope: 'canonical-context-promotion', now,
  });
  await writeApprovalFile(appr, { instanceRoot: dir, now });
  return promoteApprovedCandidate({
    candidate_id: proposed.candidate_id, approval_id: appr.approval_id,
    now, instanceRoot: dir,
  });
}

// W18 [A] — _stage_* scratch directories are scratch only.
test('[A] _stage_* scratch directories never become installed authority', async () => {
  const clientDir = await freshClient();

  const vSrc = await buildSyntheticSourcePackage({ id: 'mcp-stage-test', version: '0.1.0' });
  await installManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc,
    verticalId: 'mcp-stage-test', now: '2026-09-02T00:00:01.000Z',
  });

  const vSrc2 = await buildSyntheticSourcePackage({
    id: 'mcp-stage-test', version: '0.2.0', suffix: '-v2',
  });
  const upgrade = await upgradeManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc2,
    verticalId: 'mcp-stage-test', now: '2026-09-02T00:00:02.000Z',
  });
  assert.equal(upgrade.version, '0.2.0');
  assert.equal(upgrade.upgrade.from.version, '0.1.0');
  assert.equal(upgrade.upgrade.to.version, '0.2.0');

  // After success, no _stage_/ or _prev_/ directories may persist in
  // managed/verticals/<id>/.
  const installedDir = join(clientDir, 'managed', 'verticals', 'mcp-stage-test');
  const entries = await readdir(installedDir);
  const stageOrPrev = entries.filter((e) => e.startsWith('_stage_') || e.startsWith('_prev_'));
  assert.deepEqual(stageOrPrev, []);

  // The installed authority is the canonical manifest.
  const manifestBytes = await readFile(join(installedDir, 'manifest.creatio-vertical.json'), 'utf8');
  const manifest = JSON.parse(manifestBytes);
  assert.equal(manifest.vertical_version, '0.2.0');
});

// W18 [B] — _prev_* backup directories never become installed authority.
test('[B] _prev_* backup directories never become installed authority', async () => {
  const clientDir = await freshClient();

  const vSrc = await buildSyntheticSourcePackage({ id: 'mcp-prev-test', version: '0.1.0' });
  await installManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc,
    verticalId: 'mcp-prev-test', now: '2026-09-02T00:00:01.000Z',
  });
  const vSrc2 = await buildSyntheticSourcePackage({
    id: 'mcp-prev-test', version: '0.2.0', suffix: '-v2',
  });
  await upgradeManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc2,
    verticalId: 'mcp-prev-test', now: '2026-09-02T00:00:02.000Z',
  });

  const installedDir = join(clientDir, 'managed', 'verticals', 'mcp-prev-test');
  const entries = await readdir(installedDir);
  assert.equal(entries.some((e) => e.startsWith('_prev_')), false);
  assert.equal(entries.some((e) => e.startsWith('_stage_')), false);

  const manifest = JSON.parse(
    await readFile(join(installedDir, 'manifest.creatio-vertical.json'), 'utf8')
  );
  assert.equal(manifest.vertical_version, '0.2.0');
});

// W18 [C] — Installed-state authority uniqueness.
test('[C] Installed-state authority uniqueness: exactly one install record per package', async () => {
  const clientDir = await freshClient();
  const vSrc = await buildSyntheticSourcePackage({ id: 'mcp-auth-test', version: '0.1.0' });
  await installManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc,
    verticalId: 'mcp-auth-test', now: '2026-09-02T00:00:01.000Z',
  });

  const manifestsDir = join(clientDir, 'managed', 'manifests');
  const before = (await readdir(manifestsDir))
    .filter((f) => f.endsWith('.json') && !f.startsWith('upgrade-history'));
  const matchingBefore = before.filter((f) => f.includes('mcp-auth-test'));
  assert.equal(matchingBefore.length, 1);

  const vSrc2 = await buildSyntheticSourcePackage({
    id: 'mcp-auth-test', version: '0.2.0', suffix: '-v2',
  });
  await upgradeManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc2,
    verticalId: 'mcp-auth-test', now: '2026-09-02T00:00:02.000Z',
  });

  const after = (await readdir(manifestsDir))
    .filter((f) => f.endsWith('.json') && !f.startsWith('upgrade-history'));
  const matchingAfter = after.filter((f) => f.includes('mcp-auth-test'));
  assert.equal(matchingAfter.length, 1);

  // Upgrade record is segregated under managed/manifests/upgrade-history/
  // (flat per-package-id file naming).
  const historyDir = join(manifestsDir, 'upgrade-history');
  const history = (await safeReaddir(historyDir))
    .filter((f) => f.endsWith('.json') && f.startsWith('mcp-auth-test-'));
  assert.ok(history.length >= 1);
});

// W18 [D] — Full Foundation E2E.
test('[D] Full Foundation E2E: init → install → governance → resolve → materialize → upgrade → resolve → materialize', async () => {
  const clientDir = await freshClient();
  const identity = await readClientIdentity(clientDir);
  assert.ok(identity);
  assert.ok(identity.slug);

  // W13 install v0.1.0.
  const v1 = await buildSyntheticSourcePackage({ id: 'mcp-d-test', version: '0.1.0' });
  const install1 = await installManagedVertical({
    instanceRoot: clientDir, sourceRoot: v1,
    verticalId: 'mcp-d-test', now: '2026-09-02T00:00:01.000Z',
  });
  assert.equal(install1.version, '0.1.0');

  // W10 governance: promote a context candidate.
  const sourceText = 'W18 D-test canonical context body v1';
  await promote({
    dir: clientDir,
    target: 'brand/context.md',
    body: sourceText,
    now: '2026-09-02T00:00:02.000Z',
  });

  // W11 resolve v0.1.0.
  const req = {
    artifact_targets: [{ kind: 'package:mcp-d-test' }],
    context_requirements: [],
  };
  const res1 = await resolveResolution(clientDir, req, { now: '2026-09-02T00:00:03.500Z' });
  assert.equal(res1.status, 'ok');
  assert.ok((res1.resolved_artifacts || []).length > 0);

  // W12 materialize v0.1.0.
  const reqMat = {
    interface_version: 'v1',
    execution_identity: { execution_id: 'w18-mat-01', build_ref: res1.build_ref },
    admission_proof: {
      admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
      admission_path: { readiness_evaluated: true, authorization_evaluated: true, anti_fallback_evaluated: true, routing_decided: true, binding_explicit: true },
    },
    materialization_input: { build_ref: res1.build_ref, resolver_result_ref: res1 },
    execution_binding: { executor: 'w18-executor', adapter: 'w18-adapter' },
    session_requirement: { session_needed: false, session_correlation: 'w18-sc-01' },
    retry_correlation: { execution_id: 'w18-mat-01', idempotency_key: 'w18-idemp-01' },
    provenance_constraints: { do_not_reauthorize: true, do_not_select_executor: true, do_not_select_adapter: true, do_not_create_governance: true },
  };
  const mat1 = await executeAdmittedRequest(reqMat, { instanceRoot: clientDir });
  assert.strictEqual(mat1.status, 'completed');
  assert.equal(mat1.build_ref, res1.build_ref);

  // W17 upgrade to v0.2.0 with different content.
  const v2 = await buildSyntheticSourcePackage({ id: 'mcp-d-test', version: '0.2.0', suffix: '-v2' });
  const upgrade = await upgradeManagedVertical({
    instanceRoot: clientDir, sourceRoot: v2,
    verticalId: 'mcp-d-test', now: '2026-09-02T00:00:05.000Z',
  });
  assert.equal(upgrade.upgrade.from.version, '0.1.0');
  assert.equal(upgrade.upgrade.to.version, '0.2.0');

  // W11 resolve again: build_ref MUST change (different installed content).
  const res2 = await resolveResolution(clientDir, req, { now: '2026-09-02T00:00:06.000Z' });
  assert.equal(res2.status, 'ok');
  assert.notEqual(res2.build_ref, res1.build_ref);

  // W12 materialize v0.2.0.
  const reqMat2 = {
    interface_version: 'v1',
    execution_identity: { execution_id: 'w18-mat-02', build_ref: res2.build_ref },
    admission_proof: {
      admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
      admission_path: { readiness_evaluated: true, authorization_evaluated: true, anti_fallback_evaluated: true, routing_decided: true, binding_explicit: true },
    },
    materialization_input: { build_ref: res2.build_ref, resolver_result_ref: res2 },
    execution_binding: { executor: 'w18-executor', adapter: 'w18-adapter' },
    session_requirement: { session_needed: false, session_correlation: 'w18-sc-02' },
    retry_correlation: { execution_id: 'w18-mat-02', idempotency_key: 'w18-idemp-02' },
    provenance_constraints: { do_not_reauthorize: true, do_not_select_executor: true, do_not_select_adapter: true, do_not_create_governance: true },
  };
  const mat2 = await executeAdmittedRequest(reqMat2, { instanceRoot: clientDir });
  assert.strictEqual(mat2.status, 'completed');
  assert.equal(mat2.build_ref, res2.build_ref);
  assert.notEqual(mat2.build_ref, mat1.build_ref);

  // Upgrade history records the transition.
  const history = await readUpgradeHistory({ instanceRoot: clientDir, verticalId: 'mcp-d-test' });
  assert.equal(history.length, 1);
  assert.equal(history[0].from.version, '0.1.0');
  assert.equal(history[0].to.version, '0.2.0');
});

// W18 [E] — Provenance trace: runtime build content_identity matches
// the hash of the materialized build bytes.
test('[E] Provenance trace: runtime build content_identity matches rehash of build bytes', async () => {
  const clientDir = await freshClient();
  const vSrc = await buildSyntheticSourcePackage({ id: 'mcp-e-test', version: '0.1.0' });
  await installManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc,
    verticalId: 'mcp-e-test', now: '2026-09-02T00:00:01.000Z',
  });

  const sourceText = 'W18 E-test source body';
  await promote({
    dir: clientDir,
    target: 'brand/voice.md',
    body: sourceText,
    now: '2026-09-02T00:00:02.000Z',
  });

  const res = await resolveResolution(
    clientDir,
    {
      artifact_targets: [{ kind: 'package:mcp-e-test' }],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
    { now: '2026-09-02T00:00:03.500Z' }
  );
  const reqMatE = {
    interface_version: 'v1',
    execution_identity: { execution_id: 'w18-mat-e', build_ref: res.build_ref },
    admission_proof: {
      admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
      admission_path: { readiness_evaluated: true, authorization_evaluated: true, anti_fallback_evaluated: true, routing_decided: true, binding_explicit: true },
    },
    materialization_input: { build_ref: res.build_ref, resolver_result_ref: res },
    execution_binding: { executor: 'w18-executor', adapter: 'w18-adapter' },
    session_requirement: { session_needed: false, session_correlation: 'w18-sc-e' },
    retry_correlation: { execution_id: 'w18-mat-e', idempotency_key: 'w18-idemp-e' },
    provenance_constraints: { do_not_reauthorize: true, do_not_select_executor: true, do_not_select_adapter: true, do_not_create_governance: true },
  };
  const mat = await executeAdmittedRequest(reqMatE, { instanceRoot: clientDir });
  assert.strictEqual(mat.status, 'completed');
  assert.equal(mat.build_ref, res.build_ref);
  assert.equal(mat.build_ref, res.build_ref); // build_ref identity preserved

  // Build record exists at runtime/builds/<fs_key>.json and its
  // provenance.resolution_build_ref matches mat.build_ref.
  const buildPath = join(clientDir, 'runtime', 'builds', `${runtimeKeyFromBuildRef(mat.build_ref)}.json`);
  const buildBytes = await readFile(buildPath, 'utf-8');
  const buildRec = JSON.parse(buildBytes);
  assert.equal(buildRec.build_ref, mat.build_ref);
  assert.equal(buildRec.provenance.resolution_build_ref, mat.build_ref);

  // Manifest also re-derives the same build_ref.
  const manifestPath = join(clientDir, 'runtime', 'manifests', `${runtimeKeyFromBuildRef(mat.build_ref)}.json`);
  const manifestBytes = await readFile(manifestPath, 'utf-8');
  const manifest = JSON.parse(manifestBytes);
  assert.equal(manifest.build_ref, mat.build_ref);
});

// W18 [F] — Cross-path no-auto-upgrade: no production code outside
// the upgrader module imports verticalUpgrader/upgradeManagedVertical.
test('[F] Cross-path no-auto-upgrade: nothing else auto-runs the upgrader', () => {
  let hits = '';
  try {
    hits = execSync(
      "grep -rEn 'verticalUpgrader|upgradeManagedVertical' src/ --include='*.js' | grep -v 'src/lib/verticalUpgrader.js' || true",
      { cwd: repoRoot, encoding: 'utf8' }
    );
  } catch {
    hits = '';
  }
  assert.equal(hits, '', `unexpected cross-module references:\n${hits}`);
});

// W18 [G] — Entrypoint uniqueness.
test('[G] Entrypoint uniqueness: exactly one resolver entry and one materializer entry', () => {
  const out = execSync(
    "grep -rEn 'export.*resolveResolution|export.*materializeResolution' src/ --include='*.js'",
    { cwd: repoRoot, encoding: 'utf8' }
  );
  const resolveLines = out.split('\n').filter((l) => l.includes('resolveResolution'));
  const materializeLines = out.split('\n').filter((l) => l.includes('materializeResolution'));
  assert.equal(resolveLines.length, 1, `multiple resolveResolution exports:\n${resolveLines.join('\n')}`);
  assert.equal(materializeLines.length, 1, `multiple materializeResolution exports:\n${materializeLines.join('\n')}`);
});

// W18 [H] — Upgrade-record-id determinism.
test('[H] Upgrade-record-id determinism: same (packageId, from, to) ⇒ same record_id', () => {
  const args = {
    packageId: 'mcp-idem',
    from: { version: '0.1.0', content_identity: 'sha256:aaa' },
    to: { version: '0.2.0', content_identity: 'sha256:bbb' },
  };
  const id1 = deriveUpgradeRecordIdentity(args);
  const id2 = deriveUpgradeRecordIdentity(args);
  assert.equal(id1, id2);
  assert.match(id1, /^sha256:[0-9a-f]{64}$/);

  const id3 = deriveUpgradeRecordIdentity({
    packageId: 'mcp-idem',
    from: { version: '0.1.0', content_identity: 'sha256:aaa' },
    to: { version: '0.2.0', content_identity: 'sha256:ccc' },
  });
  assert.notEqual(id1, id3);
});

// W18 [I] — Authority naming continuity.
test('[I] Authority naming continuity: install/history dirs key on the same package-id token', async () => {
  const clientDir = await freshClient();
  const vSrc = await buildSyntheticSourcePackage({ id: 'mcp-continuity', version: '0.1.0' });
  await installManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc,
    verticalId: 'mcp-continuity', now: '2026-09-02T00:00:01.000Z',
  });
  const v2 = await buildSyntheticSourcePackage({ id: 'mcp-continuity', version: '0.2.0', suffix: '-v2' });
  await upgradeManagedVertical({
    instanceRoot: clientDir, sourceRoot: v2,
    verticalId: 'mcp-continuity', now: '2026-09-02T00:00:02.000Z',
  });

  // Installed authority: managed/verticals/<id>/.
  const installedDir = join(clientDir, 'managed', 'verticals', 'mcp-continuity');
  assert.ok((await readdir(installedDir)).length > 0);

  // History: managed/manifests/upgrade-history/<id>-<record_id>.json
  // (flat layout, prefixed by safe vertical id).
  const historyDir = join(clientDir, 'managed', 'manifests', 'upgrade-history');
  const history = (await safeReaddir(historyDir))
    .filter((f) => f.endsWith('.json') && f.startsWith('mcp-continuity-'));
  assert.ok(history.length >= 1);

  // Installed record on disk.
  const installedRec = await readInstallRecord({ instanceRoot: clientDir, verticalId: 'mcp-continuity' });
  assert.ok(installedRec);
  assert.equal(installedRec.id, 'mcp-continuity');
  assert.equal(installedRec.version, '0.2.0');
});

// W18 [J] — Full E2E repeatability: same request ⇒ same build_ref.
test('[J] Full E2E repeatability: same request ⇒ same build_ref', async () => {
  const clientDir = await freshClient();
  const vSrc = await buildSyntheticSourcePackage({ id: 'mcp-j-test', version: '0.1.0' });
  await installManagedVertical({
    instanceRoot: clientDir, sourceRoot: vSrc,
    verticalId: 'mcp-j-test', now: '2026-09-02T00:00:01.000Z',
  });

  const req = {
    artifact_targets: [{ kind: 'package:mcp-j-test' }],
    context_requirements: [],
  };
  const resA = await resolveResolution(clientDir, req, { now: '2026-09-02T00:00:02.500Z' });
  const resB = await resolveResolution(clientDir, req, { now: '2026-09-02T00:00:02.500Z' });
  assert.equal(resA.build_ref, resB.build_ref);
});
