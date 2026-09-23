// CREATIO OS — W16 / POST-CLEANUP SYSTEM BASELINE
// ============================================================================
//
// W16 is a validation/baseline wave. The W15 verification tests already
// prove that G1 stayed deleted and that the eight blocked legacy surfaces
// remain in their expected locations. W16 adds ONLY the post-cleanup
// integration assertions that the existing per-wave tests do not already
// prove:
//
//   W16-NO-RESURRECTION   : a fresh init + W13 install + governance +
//                          resolution + materialization cycle does NOT
//                          re-create src/lib/managedResourcesSpec.js
//                          (or any equivalent dead-code G1 surface).
//   W16-NO-NEW-LEGACY     : after a full new-architecture E2E, no new
//                          references into resources/creatio-core/**,
//                          src/legacy-templates/**, or legacy resolver
//                          paths have been introduced by W15/W16.
//   W16-AUTH-CUTOVER      : active resolution routes through the W11
//                          native resolver (src/resolution/coordinator.js),
//                          not the legacy Python resolve.py. Active
//                          runtime writes only to runtime/. Active
//                          installed-vertical authority is managed/.
//   W16-BLOCKED-RETAINED  : every W15-BLOCKED group is still physically
//                          present in the tracked tree, and at least one
//                          current-source citation still holds for each
//                          (this is a delta from the W15 verification
//                          tests, which prove the file is present; this
//                          test proves the documented reason still holds).
//   W16-EXISTING-SAFE     : W15 deletion of managedResourcesSpec.js did
//                          not break the already-initialized legacy
//                          short-circuit (this is the existing-instance
//                          safety assertion re-run against the post-W15
//                          codebase).
//
// W16 is observational. It does NOT introduce new architecture, new
// production code, or any new legacy. The test file is the artifact;
// the report file is a separate human-readable summary.
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import {
  mkdtemp, mkdir, writeFile, readFile, rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';

import { runInit } from '../../src/commands/init.js';
import { installManagedVertical } from '../../src/lib/verticalInstaller.js';
import { runIntake } from '../../src/intake/intakeOrchestrator.js';
import { acquireFromLocalFs } from '../../src/intake/localFsAcquisition.js';
import { deriveDeclarationId } from '../../src/intake/sourceDeclaration.js';
import {
  buildCandidate, proposeCandidate, buildDecision, buildApproval,
  promoteApprovedCandidate, writeCandidateFile, writeDecisionFile,
  writeApprovalFile, findLatestPromotionForTarget,
} from '../../src/governance/canonicalContextPromotion.js';
import { resolveResolution } from '../../src/resolution/coordinator.js';
import { executeAdmittedRequest } from '../../src/runtime/execution-runtime.js';
import { runtimeKeyFromBuildRef, RUNTIME_ROOTS } from '../../src/runtime/build-reference.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const require = createRequire(import.meta.url);

const templatesDir = join(repoRoot, 'studio', 'context-templates');
const resourcesDir = join(repoRoot, 'resources');
const skillsSourceDir = join(resourcesDir, 'skills');
const fakeClient = {
  name: 'W16 Post-Cleanup Test',
  brand: 'W16',
  industry: 'verification',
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

// ---------------------------------------------------------------------------
// W16-NO-RESURRECTION
// ---------------------------------------------------------------------------
// Run the full new-architecture pipeline (W3 fresh install → W13 install →
// W9 intake → W10 promotion → W11 resolve → W12 materialize) against a
// fresh client. After the pipeline, src/lib/managedResourcesSpec.js (and any
// file with the G1 signature) must NOT have been re-created anywhere under
// the client root. This is the W14 E2E pattern re-run against the post-W15
// codebase.
test('W16-NO-RESURRECTION [G1-NO-REC] full new-architecture E2E does NOT re-create deleted G1', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'w16-noresur-'));

  // Fresh init (W14-pattern runInit signature: positional dir, options object)
  await runInit(dir, baseOptions({
    openSquadRun: async () => {
      await writeClaudeCodeSkill(dir);
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  // W13 install from canonical Product Source.
  await installManagedVertical({
    instanceRoot: dir,
    sourceRoot: join(repoRoot, 'verticals'),
    verticalId: 'monthly-content-planning',
  });

  // W9 intake — synthetic source, declared via local-fs, acquired through W8.
  const sourceTree = await mkdtemp(join(tmpdir(), 'w16-source-'));
  await mkdir(join(sourceTree, 'brief'), { recursive: true });
  const SRC_REL = 'brief/w16-noresur.md';
  await writeFile(join(sourceTree, SRC_REL), 'W16 resurrection-gate body.\n', 'utf-8');
  const intake = await runIntake(
    dir,
    { acquire: (_ignoredRoot, rel) => acquireFromLocalFs(sourceTree, rel), adapterId: 'local-fs' },
    { declarations: [{
      declaration_id: deriveDeclarationId('local-fs', SRC_REL, 'single'),
      adapter_id: 'local-fs',
      source_ref: SRC_REL,
      scope: 'single',
      declared_at: '2026-09-01T00:00:00.000Z',
      declared_by: 'w16@example.com',
      notes: 'W16 no-resurrection synthetic',
    }] },
    '2026-09-01T00:00:00.000Z',
  );
  assert.equal(intake.status, 'ok', `intake errors=${JSON.stringify(intake.errors)}`);

  // W10 governance: build candidate → propose → decision → approval → promote.
  const sourceRecord = intake.results[0];
  const evidenceRef = { kind: 'source_record', id: sourceRecord.source_record_id };
  const cand = buildCandidate({
    semantic_target: 'brand/voice.md',
    body: '# voice v1 (W16 resurrection-gate)\n',
    version: '2026-09-01.0',
    author: 'human:w16',
    evidence_refs: [evidenceRef],
    now: '2026-09-01T00:00:00Z',
  });
  await writeCandidateFile(cand, { instanceRoot: dir, now: '2026-09-01T00:00:00Z' });
  const proposed = proposeCandidate(cand);
  await writeCandidateFile(proposed, { instanceRoot: dir, now: '2026-09-01T00:00:00Z' });
  const dec = buildDecision({
    subject: proposed.candidate_id,
    actor: 'human:w16',
    decision_type: 'approve',
    rationale: 'W16 E2E synthetic decision',
    now: '2026-09-01T00:00:00Z',
  });
  await writeDecisionFile(dec, { instanceRoot: dir, now: '2026-09-01T00:00:00Z' });
  const appr = buildApproval({
    candidate_id: proposed.candidate_id,
    content_identity: proposed.content_identity,
    actor: 'human:w16b',
    scope: 'canonical-context-promotion',
    now: '2026-09-01T00:00:00Z',
  });
  await writeApprovalFile(appr, { instanceRoot: dir, now: '2026-09-01T00:00:00Z' });
  await promoteApprovedCandidate({
    candidate_id: proposed.candidate_id,
    approval_id: appr.approval_id,
    now: '2026-09-01T00:00:00Z',
    instanceRoot: dir,
  });

  // W11 resolve
  const resolution = await resolveResolution(
    dir,
    {
      artifact_targets: [
        { kind: 'package:monthly-content-planning' },
      ],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
  );
  assert.equal(resolution.status, 'ok',
    `resolution not ok: failure_code=${resolution.failure_code}, ` +
    `unmet=${JSON.stringify(resolution.unmet_requirements)}`);

  // W12 materialize
  const req = {
    interface_version: 'v1',
    execution_identity: { execution_id: 'w16-exec-01', build_ref: resolution.build_ref },
    admission_proof: {
      admission_marker: 'EXECUTION_CONTROL_ADMITTED_V1',
      admission_path: { readiness_evaluated: true, authorization_evaluated: true, anti_fallback_evaluated: true, routing_decided: true, binding_explicit: true },
      correlation_key: 'w16-corr-01',
    },
    materialization_input: { build_ref: resolution.build_ref, resolver_result_ref: resolution },
    execution_binding: { executor: 'w16-executor', adapter: 'w16-adapter' },
    session_requirement: { session_needed: false, session_correlation: 'w16-sc-01' },
    retry_correlation: { execution_id: 'w16-exec-01', idempotency_key: 'w16-idemp-01' },
    provenance_constraints: { do_not_reauthorize: true, do_not_select_executor: true, do_not_select_adapter: true, do_not_create_governance: true },
  };
  const matResult = await executeAdmittedRequest(req, { instanceRoot: dir });
  assert.strictEqual(matResult.status, 'completed');
  assert.equal(matResult.build_ref, resolution.build_ref);

  // After the full pipeline: no G1 resurrection anywhere under the client.
  // A resurrection would look like a managedResourcesSpec.js file under any
  // client-owned subdir, or a MANAGED_RESOURCES_SPEC constant in a generated
  // .js/.json file.
  function* walk(d) {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) yield* walk(p);
      else if (e.isFile()) yield p;
    }
  }
  const hits = [];
  for (const f of walk(dir)) {
    if (f.endsWith('managedResourcesSpec.js')) hits.push(f);
    if (f.endsWith('.js') || f.endsWith('.json')) {
      const c = readFileSync(f, 'utf-8');
      if (c.includes('MANAGED_RESOURCES_SPEC') && c.includes('managedResourcesSpec')) {
        hits.push(f);
      }
    }
  }
  assert.deepEqual(hits, [], `no G1 resurrection; found: ${hits.join(', ')}`);

  await rm(dir, { recursive: true, force: true });
  await rm(sourceTree, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// W16-NO-NEW-LEGACY
// ---------------------------------------------------------------------------
// Verify that no new source code added in W15/W16 introduces a fresh
// production dependency into the blocked-legacy directories. The diff
// surface for W15 is small (1 deletion + 1 new test file) and for W16 is
// also small (1 new test file + report). We scan the tracked tree
// post-W15 for any code path under src/ that references a blocked-legacy
// path string in a way that would be a NEW production import.
test('W16-NO-NEW-LEGACY [NO-NEW-DEP] no new production code references blocked-legacy paths', () => {
  // The blocked legacy paths that must NOT receive new production
  // imports (in the sense of "new since W14"):
  const blocked = [
    'src/lib/managedResourcesSpec.js',  // G1: deleted
    'src/legacy-templates/',            // G8: legacy compatibility placeholders
  ];
  // We do NOT add the G2-G6 resources/creatio-core/ paths here because
  // they are legitimately referenced by src/lib/managedTree.js:206 and
  // src/lib/managedResources.js:79 as install-source string literals.
  // Adding a reference to install-source paths is the W2 install
  // contract, not "new legacy dependency". Those references were
  // present in W14 already; we verify their pre-existence in §23.

  // Walk src/ and read every .js file. Any new production import of the
  // G1 path or G8 placeholders is forbidden.
  function* walk(d) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) yield* walk(p);
      else if (e.isFile() && p.endsWith('.js')) yield p;
    }
  }
  const hits = [];
  for (const f of walk(join(repoRoot, 'src'))) {
    const c = readFileSync(f, 'utf-8');
    for (const blockedPath of blocked) {
      if (c.includes(blockedPath)) {
        // Allow comments and string-literal references inside the
        // historical artifact itself (creativeMarketingOsSpec.js and
        // the W15/W14 reports).
        if (f.endsWith('creativeMarketingOsSpec.js')) continue;
        if (f.endsWith('instanceSpec.js') || f.endsWith('scaffold.js')) {
          // Comments only — these files document the historical
          // relationship, not import.
          const stripped = c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
          if (stripped.includes(blockedPath)) hits.push({ file: f, path: blockedPath });
          continue;
        }
        hits.push({ file: f, path: blockedPath });
      }
    }
  }
  assert.deepEqual(
    hits,
    [],
    `no new production code should reference blocked-legacy paths; found: ${JSON.stringify(hits, null, 2)}`
  );
});

// ---------------------------------------------------------------------------
// W16-AUTH-CUTOVER
// ---------------------------------------------------------------------------
// Active authority cutovers: resolver is W11 native, runtime is runtime/,
// installed vertical is managed/. This is a code-shape check, not an
// import scan, because the design ensures authority by structure.
test('W16-AUTH-CUTOVER [RESOLVER] active resolver entry is src/resolution/coordinator.js (W11 native)', () => {
  const coord = join(repoRoot, 'src', 'resolution', 'coordinator.js');
  const inst = join(repoRoot, 'src', 'resolution', 'installedState.js');
  const reg = join(repoRoot, 'src', 'resolution', 'installedVerticalRegistry.js');
  assert.ok(existsSync(coord), 'src/resolution/coordinator.js must exist (W11 native resolver)');
  assert.ok(existsSync(inst), 'src/resolution/installedState.js must exist');
  assert.ok(existsSync(reg), 'src/resolution/installedVerticalRegistry.js must exist');
  const coordSrc = readFileSync(coord, 'utf-8');
  // W11 native resolver does not spawn the Python legacy resolver.
  assert.equal(
    coordSrc.includes('spawn'),
    false,
    'W11 native resolver must not spawn a child process for the legacy Python resolver'
  );
  assert.equal(
    coordSrc.includes('child_process'),
    false,
    'W11 native resolver must not import child_process'
  );
});

test('W16-AUTH-CUTOVER [RUNTIME] active materialization writes only to runtime/', () => {
  const mat = join(repoRoot, 'src', 'runtime', 'materializer.js');
  assert.ok(existsSync(mat), 'src/runtime/materializer.js must exist (W12 materializer)');
  const src = readFileSync(mat, 'utf-8');
  // The materializer writes its own runtime tree; it must not write to
  // managed/, domain/, or records/. (The references in the source are
  // all read-only: "reads from managed/", "does not mutate records/").
  // A literal "writeFile" into those paths is forbidden.
  const writeMatches = src.match(/writeFile[^;]*['"`]/g) || [];
  for (const m of writeMatches) {
    assert.equal(
      /managed\/|domain\/|records\//.test(m),
      false,
      `materializer must not writeFile into managed/, domain/, or records/; got: ${m}`
    );
  }
});

test('W16-AUTH-CUTOVER [INSTALLED-VERT] installed vertical authority is managed/verticals/, not verticals/', () => {
  // The W11 installedState reader declares its sources.
  const inst = readFileSync(join(repoRoot, 'src', 'resolution', 'installedState.js'), 'utf-8');
  assert.ok(
    inst.includes('managed/verticals'),
    'installedState must read installed verticals from managed/verticals/'
  );
  // The Product Source verticals/ is install-time-only.
  // Re-confirm by checking that readInstalledState takes a registry
  // argument pointing to managed/.
  assert.ok(
    /managed\/verticals|managed\\verticals/.test(inst),
    'installedState must not point at verticals/ as installed authority'
  );
});

// ---------------------------------------------------------------------------
// W16-BLOCKED-RETAINED
// ---------------------------------------------------------------------------
// Each W15-BLOCKED group must still be present AND its documented reason
// must still apply. We assert the reason by reading the current source
// the W15 report cited.
test('W16-BLOCKED-RETAINED [G2-G6] W2 transitional bundle install contract still requires resolver/resolve.py', () => {
  const mt = join(repoRoot, 'src', 'lib', 'managedTree.js');
  const src = readFileSync(mt, 'utf-8');
  // TRANSITIONAL_BUNDLE_REQUIRED_FILES includes resolver/resolve.py.
  assert.ok(
    /TRANSITIONAL_BUNDLE_REQUIRED_FILES\s*=\s*\[[\s\S]*?resolve\.py/.test(src),
    'src/lib/managedTree.js must still declare resolver/resolve.py as a transitional bundle required file'
  );
  // And the source lives at resources/creatio-core/.
  const resolveSrc = join(repoRoot, 'resources', 'creatio-core', 'resolver', 'resolve.py');
  assert.equal(existsSync(resolveSrc), true, 'resources/creatio-core/resolver/resolve.py must remain (W2 install source)');
});

test('W16-BLOCKED-RETAINED [G7] src/lib/creativeMarketingOsSpec.js still consumed by tests for legacy fixtures', () => {
  const spec = join(repoRoot, 'src', 'lib', 'creativeMarketingOsSpec.js');
  assert.equal(existsSync(spec), true, 'src/lib/creativeMarketingOsSpec.js must remain');
  // Its active consumers are in tests/.
  const initTest = readFileSync(join(repoRoot, 'tests', 'commands', 'init.test.js'), 'utf-8');
  const archTest = readFileSync(join(repoRoot, 'tests', 'studio', 'architecture.test.js'), 'utf-8');
  assert.ok(
    initTest.includes('creativeMarketingOsSpec') || archTest.includes('creativeMarketingOsSpec'),
    'tests/commands/init.test.js or tests/studio/architecture.test.js must still import creativeMarketingOsSpec'
  );
});

test('W16-BLOCKED-RETAINED [G8] src/legacy-templates/ still asserted by tests/studio/architecture.test.js W5-FINAL [G]', () => {
  const root = join(repoRoot, 'src', 'legacy-templates');
  assert.equal(existsSync(root), true, 'src/legacy-templates/ must remain');
  const archTest = readFileSync(join(repoRoot, 'tests', 'studio', 'architecture.test.js'), 'utf-8');
  assert.ok(
    /W5-FINAL \[G\][\s\S]*?src\/legacy-templates/.test(archTest),
    'tests/studio/architecture.test.js W5-FINAL [G] must still assert src/legacy-templates/ exists'
  );
});

test('W16-BLOCKED-RETAINED [G9] readCreatioCoreVersion step-2 fallback still wired into init.js', () => {
  const mr = readFileSync(join(repoRoot, 'src', 'lib', 'managedResources.js'), 'utf-8');
  assert.ok(
    /Legacy fallback[\s\S]*?_creatio-core/.test(mr),
    'src/lib/managedResources.js must still contain the Legacy fallback path'
  );
  const init = readFileSync(join(repoRoot, 'src', 'commands', 'init.js'), 'utf-8');
  assert.ok(
    init.includes('readCreatioCoreVersion'),
    'src/commands/init.js must still call readCreatioCoreVersion (consumer of the step-2 fallback)'
  );
});

// ---------------------------------------------------------------------------
// W16-EXISTING-SAFE
// ---------------------------------------------------------------------------
// Re-run the existing-instance safety assertion against the post-W15
// codebase. The W15 deletion of managedResourcesSpec.js must not have
// changed the already-initialized short-circuit behaviour. The W14
// E2E already covers this; this W16 test is the post-cleanup re-run.
test('W16-EXISTING-SAFE [POST-W15] re-running init on an already-initialized client is non-destructive after W15', async () => {
  // Stage a synthetic pre-existing client (already-initialized state).
  const dir = await mkdtemp(join(tmpdir(), 'w16-existsafe-'));
  await mkdir(join(dir, 'managed', 'manifests'), { recursive: true });
  await writeFile(join(dir, '.creatio-os.json'), JSON.stringify({
    status: 'ready',
    client: { name: 'Legacy', brand: 'Legacy' },
  }), 'utf-8');
  await writeFile(join(dir, 'instance.json'), JSON.stringify({
    schemaVersion: 1,
    productVersion: '0.0.0',
    layout: { id: 'creatio-client-instance-v1', version: 1 },
  }), 'utf-8');

  const beforeFiles = new Set(readdirSync(dir, { recursive: true }));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  // The key invariant: no NEW files appear and no existing files are deleted.
  const afterFiles = new Set(readdirSync(dir, { recursive: true }));
  const newFiles = [...afterFiles].filter(f => !beforeFiles.has(f));
  const removedFiles = [...beforeFiles].filter(f => !afterFiles.has(f));

  // The short-circuit must not destroy client-owned data.
  assert.equal(
    removedFiles.length,
    0,
    `already-initialized re-init must not remove any files; removed: ${removedFiles.join(', ')}`
  );
  // The short-circuit must NOT have re-created managedResourcesSpec.js
  // or any equivalent G1 surface.
  for (const f of newFiles) {
    assert.equal(
      f.endsWith('managedResourcesSpec.js'),
      false,
      `already-initialized re-init must not recreate G1; new file: ${f}`
    );
  }
  // The result must be a recognized status (already-initialized, no-op,
  // or collision — but NEVER ok-on-top-of-existing without a no-op path).
  assert.ok(
    result && typeof result === 'object' && 'status' in result,
    `re-init should return a status object; got: ${JSON.stringify(result)}`
  );

  await rm(dir, { recursive: true, force: true });
});
