// V1-C1 — tests/product-operations/v1c1CapabilityBinding.test.js
// ============================================================================
// V1-C1 Operational Binding × Capability Availability — closed test matrix
// (sections O–X). This is the V1-C1 enforcement surface for DIRECT_CAPABILITIES
// bindings against installed managed Studio realizations.
//
// The directive's closed fix: a DIRECT_CAPABILITIES binding MUST only bind
// executable capabilities. PO3 §22 closes CAPABILITY_EXECUTABLE_AVAILABILITY
// = ['REALIZED']; therefore:
//   - DECLARED  + strict  ⇒ INVALID (CLOSED V1-C1 fix for CRU1-A blocker)
//   - DECLARED  + non-strict ⇒ still INVALID but binding record returned
//                               with freshness=INVALID (semantic gap; never
//                               auto-promoted to REALIZED)
//   - REALIZED  + strict  ⇒ CURRENT
//   - REALIZED  + non-strict ⇒ CURRENT
//   - UNAVAILABLE + strict ⇒ INVALID (capability not in registry)
//   - VERTICAL mode + strict + candidate ok ⇒ CURRENT
//   - UNBOUND mode ⇒ always CURRENT
//   - HYBRID (caps + vertical) ⇒ HYBRID_NOT_SUPPORTED
//
// Matrix sections:
//   O.  module shape + entry-point
//   P.  DECLARED + strict   ⇒ INVALID_CAPABILITY_REFERENCE
//   Q.  DECLARED + non-strict ⇒ binding created, freshness=INVALID
//   R.  REALIZED (via Vertical binding) + strict ⇒ CURRENT
//   S.  REALIZED (via installed managed Studio bindings) + strict ⇒ CURRENT
//   T.  UNAVAILABLE + strict ⇒ INVALID_CAPABILITY_REFERENCE
//   U.  VERTICAL mode + strict + candidate ok ⇒ CURRENT
//   V.  UNBOUND mode ⇒ CURRENT (no references)
//   W.  HYBRID (caps + vertical) ⇒ HYBRID_NOT_SUPPORTED
//   X.  evaluateBindingFreshness downgrades a previously-CURRENT binding
//       when the registry's closed executability gate flips (executability
//       is a hard condition, not drift).
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  mkdir,
  writeFile,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildCapabilityRegistry,
} from '../../src/product-operations/capabilityRegistry.js';
import {
  createOperationalBinding,
  evaluateBindingFreshness,
  OPERATIONAL_BINDING_MODES,
  OPERATIONAL_BINDING_ERROR_CODES,
} from '../../src/product-operations/operationalBinding.js';
import {
  buildVerticalCandidateList,
} from '../../src/product-operations/verticalCandidate.js';
import { installManagedStudio } from '../../src/lib/studioInstaller.js';

// ---------------------------------------------------------------------------
// Helpers (filesystem-aware, isolated)
// ---------------------------------------------------------------------------

async function freshInstance() {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-v1c1-bind-'));
  for (const sub of [
    'domain/works',
    'studio/skills',
    'managed/manifests',
    'managed/studio',
  ]) {
    await mkdir(join(dir, sub), { recursive: true });
  }
  return dir;
}

async function writeStudioManifest(root, { skills = [] }) {
  const lines = [
    'schema_version: 1',
    'studio:',
    '  id: creatio-studio',
    '  version: 0.1.0',
    'capability_families:',
    '  skills:',
    '    files:',
  ];
  for (const s of skills) lines.push(`      - ${s}/SKILL.md`);
  await writeFile(join(root, 'studio/MANIFEST.yaml'), lines.join('\n') + '\n', 'utf-8');
  for (const s of skills) {
    await mkdir(join(root, `studio/skills/${s}`), { recursive: true });
    await writeFile(join(root, `studio/skills/${s}/SKILL.md`), `# ${s}\n`, 'utf-8');
  }
}

function makeVerticalManifest({ verticalId, capabilities = [], bindings = [] }) {
  const m = {
    vertical_id: verticalId,
    vertical_version: '0.1.0',
    schema_version: '0.1.0',
    capabilities,
  };
  if (bindings.length > 0) {
    m.extension_surface = {
      bindings: Object.fromEntries(
        bindings.map((b) => [b.agent_id, { agent_id: b.agent_id, skill_id: b.skill_id }])
      ),
    };
  }
  return m;
}

function makeStudioManifestYaml({ version, schemaVersion = '1', bindings = {} }) {
  const lines = [
    'manifest:',
    '  layer: studio',
    `  version: "${version}"`,
    '  status: experimental',
    `  schema_version: "${schemaVersion}"`,
  ];
  const entries = Object.entries(bindings);
  if (entries.length > 0) {
    lines.push('', 'extension_surface:', '  bindings:');
    for (const [bindingId, skillId] of entries) {
      lines.push(`    ${bindingId}:`);
      lines.push(`      skill_id: ${skillId}`);
    }
  }
  return lines.join('\n') + '\n';
}

async function writeStudioPackage(root, { version, bindings = {} }) {
  const src = await mkdtemp(join(tmpdir(), 'creatio-os-v1c1-studio-src-'));
  await writeFile(join(src, 'MANIFEST.yaml'),
    makeStudioManifestYaml({ version, bindings }), 'utf-8');
  for (const [bindingId, skillId] of Object.entries(bindings)) {
    await mkdir(join(src, `methods`), { recursive: true });
    await writeFile(join(src, `methods/${bindingId}.md`),
      `# ${skillId} realization (binding ${bindingId})\n`, 'utf-8');
  }
  return src;
}

async function cleanAll(...dirs) {
  for (const d of dirs) {
    try { await rm(d, { recursive: true, force: true }); } catch {}
  }
}

// ---------------------------------------------------------------------------
// Section O — module shape
// ---------------------------------------------------------------------------

test('[O] V1-C1 binding: module + entry points and closed mode set', async () => {
  const mod = await import('../../src/product-operations/operationalBinding.js');
  assert.equal(typeof mod.createOperationalBinding, 'function');
  assert.equal(typeof mod.evaluateBindingFreshness, 'function');
  assert.deepEqual([...mod.OPERATIONAL_BINDING_MODES], [
    'DIRECT_CAPABILITIES',
    'VERTICAL',
    'UNBOUND',
  ]);
});

// ---------------------------------------------------------------------------
// Section P — DECLARED + strict ⇒ INVALID (the closed V1-C1 fix)
// ---------------------------------------------------------------------------

test('[P] V1-C1 binding: DECLARED + strict ⇒ INVALID_CAPABILITY_REFERENCE', async () => {
  const inst = await freshInstance();
  try {
    // Studio declares 'declared-cap', but no Vertical realizes it.
    await writeStudioManifest(inst, { skills: ['declared-cap'] });
    const registry = await buildCapabilityRegistry({ instanceRoot: inst });
    assert.ok(registry.ok);

    // Sanity: availability is DECLARED.
    const entry = registry.entries.find((e) => e.targetCapability === 'declared-cap');
    assert.ok(entry, 'capability is in the registry');
    assert.equal(entry.availability, 'DECLARED');

    // V1-C1 closed fix: DECLARED in DIRECT_CAPABILITIES strict mode
    // is INVALID. This is the corrected executability gate.
    // createOperationalBinding is synchronous — throws directly, no
    // Promise wrapper.
    assert.throws(
      () => createOperationalBinding({
        workId: 'work-p-001',
        mode: 'DIRECT_CAPABILITIES',
        capabilityIds: ['declared-cap'],
        registry,
        options: { strict: true },
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE,
    );
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section Q — DECLARED + non-strict ⇒ binding created, freshness=INVALID
// ---------------------------------------------------------------------------

test('[Q] V1-C1 binding: DECLARED + non-strict ⇒ binding created, freshness=INVALID', async () => {
  const inst = await freshInstance();
  try {
    await writeStudioManifest(inst, { skills: ['declared-cap'] });
    const registry = await buildCapabilityRegistry({ instanceRoot: inst });
    assert.ok(registry.ok);

    const binding = createOperationalBinding({
      workId: 'work-q-001',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['declared-cap'],
      registry,
      options: { strict: false },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'INVALID');
    // The reason is captured under invalidReasons, NOT a thrown error.
    assert.ok(Array.isArray(binding.invalidReasons));
    assert.ok(binding.invalidReasons.length >= 1);
    assert.equal(binding.invalidReasons[0].reason, 'capability_not_executable_for_direct_binding');
    assert.equal(binding.invalidReasons[0].availability, 'DECLARED');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section R — REALIZED (via Vertical binding) + strict ⇒ CURRENT
// ---------------------------------------------------------------------------

test('[R] V1-C1 binding: REALIZED via Vertical binding + strict ⇒ CURRENT', async () => {
  const inst = await freshInstance();
  try {
    // Studio declares the capability.
    await writeStudioManifest(inst, { skills: ['realized-via-vertical'] });
    // A Vertical realizes it via extension_surface.bindings.
    const verticalManifest = makeVerticalManifest({
      verticalId: 'creative-direction',
      capabilities: ['realized-via-vertical'],
      bindings: [{ agent_id: 'creative-director', skill_id: 'realized-via-vertical' }],
    });
    const registry = await buildCapabilityRegistry({
      instanceRoot: inst,
      verticalManifests: { 'creative-direction': verticalManifest },
    });
    assert.ok(registry.ok);

    // Sanity: availability is REALIZED.
    const entry = registry.entries.find((e) => e.targetCapability === 'realized-via-vertical');
    assert.equal(entry.availability, 'REALIZED');

    // V1 still works: REALIZED + strict ⇒ CURRENT.
    const binding = createOperationalBinding({
      workId: 'work-r-001',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['realized-via-vertical'],
      registry,
      options: { strict: true },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'CURRENT');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section S — REALIZED (via installed managed Studio bindings) + strict ⇒ CURRENT
// ---------------------------------------------------------------------------

test('[S] V1-C1 binding: REALIZED via installed managed Studio bindings + strict ⇒ CURRENT', async () => {
  const inst = await freshInstance();
  try {
    // Studio surface declares the capability id.
    await writeStudioManifest(inst, { skills: ['realized-via-studio'] });

    // Install a managed Studio package that realizes 'realized-via-studio'
    // directly via extension_surface.bindings[*].skill_id.
    const studioSource = await writeStudioPackage(inst, {
      version: '0.1.0',
      bindings: { studioBinding: 'realized-via-studio' },
    });
    await installManagedStudio({ instanceRoot: inst, sourceRoot: studioSource });
    await cleanAll(studioSource);

    // Build the registry; it should auto-load the installed managed
    // Studio record and mark the capability REALIZED.
    const registry = await buildCapabilityRegistry({ instanceRoot: inst });
    assert.ok(registry.ok);

    const entry = registry.entries.find((e) => e.targetCapability === 'realized-via-studio');
    assert.ok(entry, 'capability is in the registry');
    assert.equal(entry.availability, 'REALIZED',
      'installed managed Studio realization promotes DECLARED to REALIZED');
    assert.ok(entry.realizedByStudios && entry.realizedByStudios.includes('studio'),
      'realizedByStudios records the studio package id');

    // V1-C1 closed fix: REALIZED + strict ⇒ CURRENT.
    const binding = createOperationalBinding({
      workId: 'work-s-001',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['realized-via-studio'],
      registry,
      options: { strict: true },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'CURRENT');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section T — UNAVAILABLE + strict ⇒ INVALID
// ---------------------------------------------------------------------------

test('[T] V1-C1 binding: UNAVAILABLE + strict ⇒ INVALID_CAPABILITY_REFERENCE', async () => {
  const inst = await freshInstance();
  try {
    // Studio declares a different capability; target is unknown to registry.
    await writeStudioManifest(inst, { skills: ['some-other-cap'] });
    const registry = await buildCapabilityRegistry({ instanceRoot: inst });
    assert.ok(registry.ok);

    assert.throws(
      () => createOperationalBinding({
        workId: 'work-t-001',
        mode: 'DIRECT_CAPABILITIES',
        capabilityIds: ['unknown-cap'],
        registry,
        options: { strict: true },
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE,
    );
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section U — VERTICAL mode + strict + candidate ok ⇒ CURRENT
// ---------------------------------------------------------------------------

test('[U] V1-C1 binding: VERTICAL mode + strict + candidate ok ⇒ CURRENT', async () => {
  const inst = await freshInstance();
  try {
    await writeStudioManifest(inst, { skills: ['vertical-cap'] });
    const verticalManifest = makeVerticalManifest({
      verticalId: 'creative-direction',
      capabilities: ['vertical-cap'],
      bindings: [{ agent_id: 'creative-director', skill_id: 'vertical-cap' }],
    });
    const registry = await buildCapabilityRegistry({
      instanceRoot: inst,
      verticalManifests: { 'creative-direction': verticalManifest },
    });
    assert.ok(registry.ok);

    const installedState = {
      schemaVersion: 1,
      installed_artifacts: [
        {
          kind: 'package:creative-direction',
          content_identity: 'sha256:placeholder',
          path: 'managed/verticals/creative-direction',
        },
      ],
      context_records: [],
      layout_id: 'creatio-client-instance-v1',
    };
    const candidateList = buildVerticalCandidateList({
      installedState,
      verticalManifests: { 'creative-direction': verticalManifest },
    });
    const okCandidate = candidateList.candidates.find((c) => c.verticalId === 'creative-direction');
    assert.ok(okCandidate);
    assert.equal(okCandidate.ok, true);

    const binding = createOperationalBinding({
      workId: 'work-u-001',
      mode: 'VERTICAL',
      verticalId: 'creative-direction',
      candidateList,
      options: { strict: true },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'CURRENT');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section V — UNBOUND mode ⇒ CURRENT (no references)
// ---------------------------------------------------------------------------

test('[V] V1-C1 binding: UNBOUND mode ⇒ CURRENT (no references to drift)', async () => {
  const inst = await freshInstance();
  try {
    const binding = createOperationalBinding({
      workId: 'work-v-001',
      mode: 'UNBOUND',
      options: { strict: true },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'CURRENT');
    assert.equal(binding.capabilityIds.length, 0);
    assert.equal(binding.verticalId, null);

    // Re-evaluate — UNBOUND stays CURRENT.
    const report = evaluateBindingFreshness({ binding, registry: null, candidateList: null });
    assert.equal(report.freshness, 'CURRENT');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section W — HYBRID (caps + vertical) ⇒ HYBRID_NOT_SUPPORTED
// ---------------------------------------------------------------------------

test('[W] V1-C1 binding: HYBRID (caps + vertical) ⇒ HYBRID_NOT_SUPPORTED', async () => {
  const inst = await freshInstance();
  try {
    assert.throws(
      () => createOperationalBinding({
        workId: 'work-w-001',
        mode: 'DIRECT_CAPABILITIES',
        capabilityIds: ['some-cap'],
        verticalId: 'some-vertical',
        options: { strict: true },
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.HYBRID_NOT_SUPPORTED,
    );
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section X — executability gate on re-evaluation: a previously-CURRENT
// binding becomes INVALID when realization is removed (executability is a
// hard condition, not drift).
// ---------------------------------------------------------------------------

test('[X] V1-C1 binding: evaluateBindingFreshness downgrades CURRENT to INVALID when executability flips', async () => {
  const inst = await freshInstance();
  try {
    // First: capability is REALIZED via Vertical.
    await writeStudioManifest(inst, { skills: ['exec-cap'] });
    const verticalManifest = makeVerticalManifest({
      verticalId: 'creative-direction',
      capabilities: ['exec-cap'],
      bindings: [{ agent_id: 'creative-director', skill_id: 'exec-cap' }],
    });
    const registryWithRealization = await buildCapabilityRegistry({
      instanceRoot: inst,
      verticalManifests: { 'creative-direction': verticalManifest },
    });
    assert.ok(registryWithRealization.ok);

    const binding = createOperationalBinding({
      workId: 'work-x-001',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['exec-cap'],
      registry: registryWithRealization,
      options: { strict: true },
    });
    assert.equal(binding.freshness, 'CURRENT');

    // Now: re-evaluate with a registry where the Vertical is gone
    // (no bindings → DECLARED at most). The closed executability gate
    // demotes freshness to INVALID, not STALE.
    const registryWithoutRealization = await buildCapabilityRegistry({
      instanceRoot: inst,
      verticalManifests: {},
    });
    assert.ok(registryWithoutRealization.ok);
    // The capability still appears (Studio-declared) but is now DECLARED.
    const entry = registryWithoutRealization.entries.find((e) => e.targetCapability === 'exec-cap');
    assert.ok(entry);
    assert.equal(entry.availability, 'DECLARED');

    const report = evaluateBindingFreshness({
      binding,
      registry: registryWithoutRealization,
    });
    assert.equal(report.freshness, 'INVALID',
      'executability is a hard condition: loss of REALIZATION ⇒ INVALID, not STALE');
    assert.ok(report.invalidReasons.length >= 1);
    assert.equal(report.invalidReasons[0].reason, 'capability_not_executable_for_direct_binding');
  } finally {
    await cleanAll(inst);
  }
});
