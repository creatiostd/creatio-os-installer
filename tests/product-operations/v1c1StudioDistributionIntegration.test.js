// V1-C1 — tests/product-operations/v1c1StudioDistributionIntegration.test.js
// ============================================================================
// V1-C1 end-to-end integration — closed directive surface for Studio managed
// distribution + direct capability enforcement.
//
// Sections:
//   I.  Fresh instance → install managed Studio → registry sees REALIZED
//       → DIRECT_CAPABILITIES binding is CURRENT (happy path).
//   II. Two capabilities — one realized, one declared-only — both bound
//       in the same DIRECT_CAPABILITIES binding. Realized ⇒ CURRENT;
//       declared-only ⇒ INVALID with reason. Mixed freshness, mixed
//       invalidReasons, never auto-promoted.
//   III. Re-evaluation across an executability flip: a CURRENT binding
//       becomes INVALID when the realized Studio package is removed.
//       This is the closed executability gate, not drift.
//   IV. Studio + Vertical co-realize: a capability realized by both
//       paths still appears once in the registry (REALIZED) and
//       remains bindable. No double entries, no precedence change.
//   V.  Version-bump upgrade preserves executability: after upgrading
//       a managed Studio from v0.1.0 to v0.2.0 (adding a new realized
//       capability), the registry reflects both realizations.
//   VI. Non-strict mode + DECLARED cap ⇒ binding is created, freshness
//       is INVALID, invalidReasons are populated — V1-C1 contract
//       surfaces semantics rather than throwing.
//   VII. HYBRID_NOT_SUPPORTED still fires in V1-C1 (no silent acceptance
//       of mixed modes).
//
// This test exercises the full closed V1-C1 surface end-to-end through
// `installManagedStudio → buildCapabilityRegistry →
// createOperationalBinding → evaluateBindingFreshness` — exactly the
// flow the directive says must work for direct capabilities.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildCapabilityRegistry,
} from '../../src/product-operations/capabilityRegistry.js';
import {
  createOperationalBinding,
  evaluateBindingFreshness,
  OPERATIONAL_BINDING_ERROR_CODES,
} from '../../src/product-operations/operationalBinding.js';
import {
  installManagedStudio,
} from '../../src/lib/studioInstaller.js';
import { upgradeManagedStudio as studioUpgradePath } from '../../src/lib/studioUpgrader.js';

// ---------------------------------------------------------------------------
// Helpers (filesystem-aware, isolated)
// ---------------------------------------------------------------------------

async function freshInstance() {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-v1c1-int-'));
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
  const src = await mkdtemp(join(tmpdir(), 'creatio-os-v1c1-int-pkg-'));
  await writeFile(join(src, 'MANIFEST.yaml'),
    makeStudioManifestYaml({ version, bindings }), 'utf-8');
  for (const [bindingId, skillId] of Object.entries(bindings)) {
    await mkdir(join(src, 'methods'), { recursive: true });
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
// Section I — happy path: install managed Studio → registry → CURRENT binding
// ---------------------------------------------------------------------------

test('[I] V1-C1 integration: fresh install + managed Studio + DIRECT_CAPABILITIES ⇒ CURRENT', async () => {
  const inst = await freshInstance();
  try {
    // Fresh instance surface: Studio declares the capability.
    await writeStudioManifest(inst, { skills: ['int-happy'] });

    // Install a managed Studio that realizes it directly via
    // extension_surface.bindings.
    const studioSource = await writeStudioPackage(inst, {
      version: '0.1.0',
      bindings: { b1: 'int-happy' },
    });
    const installResult = await installManagedStudio({
      instanceRoot: inst, sourceRoot: studioSource,
    });
    assert.ok(installResult, 'installManagedStudio returns the install record');
    assert.equal(installResult.id, 'studio');
    assert.equal(installResult.version, '0.1.0');
    await cleanAll(studioSource);

    // Registry auto-loads the installed managed Studio and promotes
    // DECLARED → REALIZED for the realized capability.
    const registry = await buildCapabilityRegistry({ instanceRoot: inst });
    assert.ok(registry.ok);

    const entry = registry.entries.find((e) => e.targetCapability === 'int-happy');
    assert.ok(entry, 'capability is in the registry');
    assert.equal(entry.availability, 'REALIZED',
      'managed Studio realization promotes DECLARED to REALIZED');
    assert.ok(entry.realizedByStudios && entry.realizedByStudios.length >= 1,
      'realizedByStudios records the installing studio');

    // V1-C1 closed executability gate: REALIZED + strict ⇒ CURRENT.
    const binding = createOperationalBinding({
      workId: 'work-int-i',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['int-happy'],
      registry,
      options: { strict: true },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'CURRENT');
    assert.equal(binding.capabilityIds.length, 1);
    assert.equal(binding.capabilityIds[0], 'int-happy');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section II — mixed binding: one REALIZED + one DECLARED ⇒ mixed freshness
// ---------------------------------------------------------------------------

test('[II] V1-C1 integration: mixed binding (REALIZED + DECLARED) ⇒ CURRENT + INVALID, never auto-promoted', async () => {
  const inst = await freshInstance();
  try {
    // Studio declares both caps.
    await writeStudioManifest(inst, { skills: ['int-realized', 'int-declared'] });

    // Realize ONLY 'int-realized' via managed Studio.
    const studioSource = await writeStudioPackage(inst, {
      version: '0.1.0',
      bindings: { b1: 'int-realized' },
    });
    await installManagedStudio({ instanceRoot: inst, sourceRoot: studioSource });
    await cleanAll(studioSource);

    const registry = await buildCapabilityRegistry({ instanceRoot: inst });
    assert.ok(registry.ok);

    // Sanity: realized vs declared.
    const realized = registry.entries.find((e) => e.targetCapability === 'int-realized');
    const declared = registry.entries.find((e) => e.targetCapability === 'int-declared');
    assert.equal(realized.availability, 'REALIZED');
    assert.equal(declared.availability, 'DECLARED');

    // Bind BOTH in a single DIRECT_CAPABILITIES binding (non-strict,
    // so the binding record is created with mixed freshness).
    const binding = createOperationalBinding({
      workId: 'work-int-ii',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['int-realized', 'int-declared'],
      registry,
      options: { strict: false },
    });
    assert.equal(binding.ok, true);
    // V1-C1: never auto-promote DECLARED to REALIZED. The closed
    // gate is fail-closed. freshness=INVALID surfaces the partial
    // executability gap, but the binding record is preserved.
    assert.equal(binding.freshness, 'INVALID');
    assert.ok(binding.invalidReasons.length >= 1);
    const declaredReason = binding.invalidReasons.find(
      (r) => r.target === 'int-declared',
    );
    assert.ok(declaredReason, 'invalidReasons names the DECLARED capability');
    assert.equal(declaredReason.reason, 'capability_not_executable_for_direct_binding');
    assert.equal(declaredReason.availability, 'DECLARED');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section III — executability flip on re-evaluation ⇒ CURRENT → INVALID
// ---------------------------------------------------------------------------

test('[III] V1-C1 integration: executability flip on re-eval demotes CURRENT to INVALID (hard condition, not drift)', async () => {
  const inst = await freshInstance();
  try {
    await writeStudioManifest(inst, { skills: ['int-flip'] });

    // First: realized.
    const studioSource = await writeStudioPackage(inst, {
      version: '0.1.0',
      bindings: { b1: 'int-flip' },
    });
    await installManagedStudio({ instanceRoot: inst, sourceRoot: studioSource });
    await cleanAll(studioSource);

    const registry1 = await buildCapabilityRegistry({ instanceRoot: inst });
    const binding = createOperationalBinding({
      workId: 'work-int-iii',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['int-flip'],
      registry: registry1,
      options: { strict: true },
    });
    assert.equal(binding.freshness, 'CURRENT');

    // Remove the managed Studio install record. The capability
    // is still DECLARED by the studio surface, but no longer
    // REALIZED. Closed executability gate ⇒ INVALID.
    await rm(join(inst, 'managed/manifests/studio.json'), { force: true });
    await rm(join(inst, 'managed/studio'), { recursive: true, force: true });

    const registry2 = await buildCapabilityRegistry({ instanceRoot: inst });
    const entry2 = registry2.entries.find((e) => e.targetCapability === 'int-flip');
    assert.ok(entry2);
    assert.equal(entry2.availability, 'DECLARED',
      'after realization source removal, capability drops back to DECLARED');

    const report = evaluateBindingFreshness({
      binding, registry: registry2,
    });
    assert.equal(report.freshness, 'INVALID',
      'executability is a hard condition: loss of realization ⇒ INVALID, not STALE');
    assert.ok(report.invalidReasons.length >= 1);
    assert.equal(report.invalidReasons[0].reason, 'capability_not_executable_for_direct_binding');
    // Drift array is empty — the closure of executability is not drift.
    assert.equal(report.drift.length, 0);
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section IV — Studio + Vertical co-realize (no double entries, no precedence)
// ---------------------------------------------------------------------------

test('[IV] V1-C1 integration: Studio + Vertical co-realize ⇒ REALIZED (single entry, no precedence change)', async () => {
  const inst = await freshInstance();
  try {
    await writeStudioManifest(inst, { skills: ['int-co'] });

    // Realize via managed Studio.
    const studioSource = await writeStudioPackage(inst, {
      version: '0.1.0',
      bindings: { b1: 'int-co' },
    });
    await installManagedStudio({ instanceRoot: inst, sourceRoot: studioSource });
    await cleanAll(studioSource);

    // Also have a Vertical realize the same capability.
    const verticalManifest = {
      vertical_id: 'creative-direction',
      vertical_version: '0.1.0',
      schema_version: '0.1.0',
      capabilities: ['int-co'],
      extension_surface: {
        bindings: {
          'creative-director': { agent_id: 'creative-director', skill_id: 'int-co' },
        },
      },
    };

    const registry = await buildCapabilityRegistry({
      instanceRoot: inst,
      verticalManifests: { 'creative-direction': verticalManifest },
    });
    assert.ok(registry.ok);

    const coEntries = registry.entries.filter((e) => e.targetCapability === 'int-co');
    assert.equal(coEntries.length, 1,
      'a capability realized by both paths yields exactly one registry entry');
    const entry = coEntries[0];
    assert.equal(entry.availability, 'REALIZED');
    assert.ok(entry.realizedByStudios && entry.realizedByStudios.length >= 1,
      'realizedByStudios records the studio path');
    assert.ok(entry.realizedByVerticals && entry.realizedByVerticals.length >= 1,
      'realizedByVerticals records the vertical path');

    // Binding still works as CURRENT.
    const binding = createOperationalBinding({
      workId: 'work-int-iv',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['int-co'],
      registry,
      options: { strict: true },
    });
    assert.equal(binding.freshness, 'CURRENT');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section V — managed Studio upgrade preserves executability
// ---------------------------------------------------------------------------

test('[V] V1-C1 integration: upgrading a managed Studio (v0.1.0 → v0.2.0) preserves executability and adds new realized caps', async () => {
  const inst = await freshInstance();
  try {
    await writeStudioManifest(inst, { skills: ['int-up-a', 'int-up-b'] });

    // v0.1.0 realizes only 'int-up-a'.
    const v010Source = await writeStudioPackage(inst, {
      version: '0.1.0',
      bindings: { b1: 'int-up-a' },
    });
    const installV010 = await installManagedStudio({
      instanceRoot: inst, sourceRoot: v010Source,
    });
    assert.ok(installV010, 'install v0.1.0 succeeded');
    assert.equal(installV010.version, '0.1.0');
    await cleanAll(v010Source);

    const registry1 = await buildCapabilityRegistry({ instanceRoot: inst });
    const a1 = registry1.entries.find((e) => e.targetCapability === 'int-up-a');
    const b1 = registry1.entries.find((e) => e.targetCapability === 'int-up-b');
    assert.equal(a1.availability, 'REALIZED');
    assert.equal(b1.availability, 'DECLARED');

    // Upgrade to v0.2.0 that now realizes both.
    const v020Source = await writeStudioPackage(inst, {
      version: '0.2.0',
      bindings: { b1: 'int-up-a', b2: 'int-up-b' },
    });
    const upgradeResult = await studioUpgradePath({
      instanceRoot: inst, sourceRoot: v020Source,
    });
    assert.ok(upgradeResult);
    await cleanAll(v020Source);

    const registry2 = await buildCapabilityRegistry({ instanceRoot: inst });
    const a2 = registry2.entries.find((e) => e.targetCapability === 'int-up-a');
    const b2 = registry2.entries.find((e) => e.targetCapability === 'int-up-b');
    assert.equal(a2.availability, 'REALIZED', 'a remains realized after upgrade');
    assert.equal(b2.availability, 'REALIZED', 'b is now realized after upgrade');

    // Both bindable as CURRENT.
    const binding = createOperationalBinding({
      workId: 'work-int-v',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['int-up-a', 'int-up-b'],
      registry: registry2,
      options: { strict: true },
    });
    assert.equal(binding.freshness, 'CURRENT');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section VI — non-strict mode + DECLARED cap ⇒ binding record, freshness=INVALID
// ---------------------------------------------------------------------------

test('[VI] V1-C1 integration: non-strict mode + DECLARED cap surfaces semantics (binding kept, freshness=INVALID, reasons populated)', async () => {
  const inst = await freshInstance();
  try {
    // Only Studio declares; no managed Studio installed.
    await writeStudioManifest(inst, { skills: ['int-nonstrict'] });
    const registry = await buildCapabilityRegistry({ instanceRoot: inst });
    assert.ok(registry.ok);
    const entry = registry.entries.find((e) => e.targetCapability === 'int-nonstrict');
    assert.equal(entry.availability, 'DECLARED');

    const binding = createOperationalBinding({
      workId: 'work-int-vi',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['int-nonstrict'],
      registry,
      options: { strict: false },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'INVALID');
    assert.ok(binding.invalidReasons.length >= 1);
    assert.equal(binding.invalidReasons[0].reason, 'capability_not_executable_for_direct_binding');
    assert.equal(binding.invalidReasons[0].availability, 'DECLARED');
    assert.equal(binding.invalidReasons[0].target, 'int-nonstrict');
  } finally {
    await cleanAll(inst);
  }
});

// ---------------------------------------------------------------------------
// Section VII — HYBRID_NOT_SUPPORTED still fires in V1-C1
// ---------------------------------------------------------------------------

test('[VII] V1-C1 integration: HYBRID_NOT_SUPPORTED still fires (no silent acceptance of mixed modes)', async () => {
  const inst = await freshInstance();
  try {
    assert.throws(
      () => createOperationalBinding({
        workId: 'work-int-vii',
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
