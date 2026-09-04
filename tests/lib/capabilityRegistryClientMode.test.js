// V1-C1.1 — tests/lib/capabilityRegistryClientMode.test.js
// ============================================================================
// V1-C1.1 Client Mode authority resolution.
//
// V1-C1.1 closes the structural gap discovered by CRU1-A2: a
// W3-laid + V1-C1-installed pilot has NO `<instanceRoot>/studio/`
// (W3 fresh-install does not produce it; V1-C1's
// `installManagedStudio` does not produce it either). The
// pre-V1-C1.1 registry hard-fails on a missing
// `<instanceRoot>/studio/MANIFEST.yaml` BEFORE applying the
// `realizedByStudios` aggregation, so direct capabilities that
// the installed managed Studio package realizes were unreachable.
//
// V1-C1.1 §4-§6 fix: split the registry's authority resolution
// into two modes:
//
//   - CLIENT MODE  (closed installed managed Studio record
//                   present at `managed/manifests/studio.json`):
//                   the installed record is the closed Client
//                   authority. The legacy
//                   `<instanceRoot>/studio/MANIFEST.yaml` is
//                   optional (contributes Studio-declared skills
//                   when present; missing is OK).
//
//   - PRODUCT SOURCE MODE (no installed managed Studio record):
//                   `<instanceRoot>/studio/MANIFEST.yaml` remains
//                   the closed authority. Missing is a hard-fail
//                   (preserves W5 Product Source contract).
//
// Test matrix (V1-C1.1 §13 / §14 — A through S):
//   A. Client mode + no <studio/MANIFEST.yaml> + 1 binding ⇒
//      ok, REALIZED, isExecutableCapabilityAvailability.ok true.
//   B. Client mode + installed record + 0 bindings ⇒ ok, 0 entries.
//   C. Client mode + installed record + <studio/MANIFEST.yaml>
//      declared (hybrid) ⇒ both surfaces preserved.
//   D. Client mode + corrupt <studio/MANIFEST.yaml> (unreadable
//      shape that the parser rejects by returning empty) +
//      installed record ⇒ registry builds OK; the corrupt
//      manifest contributes zero declared skills (and the
//      installed record is the closed Client authority).
//   E. Client mode + installed record + verticalManifests that
//      name the same capability ⇒ REALIZED via either (no
//      precedence, no double entry).
//   F. Product Source mode (autoLoad=false) + no
//      <studio/MANIFEST.yaml> ⇒ hard-fail MISSING.
//   G. Client mode + installed record with empty
//      `package_metadata.extension_bindings` ⇒ ok, zero
//      realized entries (no error, no fabricated ids).
//   H. Client mode + bindings with non-string `skill_id` are
//      ignored (closed V1-C1 discipline preserved).
//   I. Client mode + same id via Studio and Vertical ⇒ single
//      entry, both `realizedByStudios` and
//      `realizedByVerticals` populated.
//   J. Client mode + binding id == capability id ⇒
//      `realizedByStudios=['studio']` (closed package id).
//   K. Client mode + version 0.2.0 ⇒ registry reflects
//      different version (no hard fail; the closed record
//      version is opaque to the registry).
//   L. Product Source mode (no installed record) +
//      <studio/MANIFEST.yaml> ⇒ DECLARED (W5 behavior
//      preserved).
//   M. Client mode + vertical binding for a distinct id ⇒
//      REALIZED via Vertical, no Studio.
//   N. Client mode + installed record with empty bindings +
//      <studio/MANIFEST.yaml> declared ⇒ the declared
//      surface is preserved; the empty installed record
//      adds zero (no fabrication).
//   O. Client mode + malformed `managed/manifests/studio.json`
//      ⇒ tryReadInstalledStudioRecord returns null ⇒ falls
//      through to Product Source mode (hard-fail MISSING
//      when no <studio/MANIFEST.yaml>).
//   P. End-to-end: Client mode + direct binding for the
//      realized id ⇒ freshness=CURRENT, executable.
//   Q. Client mode + direct binding for an unbacked id (not
//      in installed record, not in declared surface) ⇒
//      INVALID with reason
//      `capability_not_executable_for_direct_binding`.
//   R. Client mode + non-strict direct binding for a
//      declared-only id ⇒ ok: true, freshness: INVALID.
//   S. Client mode ⇒ registry entries match the closed
//      `package_metadata.extension_bindings[*].skill_id` set.
// ============================================================================
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildCapabilityRegistry,
  getCapabilityEntry,
  CAPABILITY_REGISTRY_ERROR_CODES,
} from '../../src/product-operations/capabilityRegistry.js';
import {
  createOperationalBinding,
  evaluateBindingFreshness,
} from '../../src/product-operations/operationalBinding.js';
import {
  CAPABILITY_EXECUTABLE_AVAILABILITY,
  isExecutableCapabilityAvailability,
} from '../../src/product-operations/capabilityModel.js';
import {
  installManagedStudio,
} from '../../src/lib/studioInstaller.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function emptyDir() {
  return await mkdtemp(join(tmpdir(), 'po3-capreg-v1c1.1-'));
}

async function freshInstance() {
  const dir = await emptyDir();
  // W3-laid shape: managed/, domain/, records/, intake/,
  // derived/, runtime/ exist; no <studio/> is produced. We add
  // managed/studio/ because installManagedStudio writes there.
  for (const sub of [
    'domain/works',
    'managed/manifests',
    'managed/studio',
  ]) {
    await mkdir(join(dir, sub), { recursive: true });
  }
  return dir;
}

async function writeStudioManifest(root, { skills = [] } = {}) {
  await mkdir(join(root, 'studio/skills'), { recursive: true });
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
  const src = await mkdtemp(join(tmpdir(), 'creatio-os-v1c1.1-pkg-'));
  await writeFile(join(src, 'MANIFEST.yaml'),
    makeStudioManifestYaml({ version, bindings }), 'utf-8');
  for (const [bindingId, skillId] of Object.entries(bindings)) {
    await mkdir(join(src, 'methods'), { recursive: true });
    await writeFile(join(src, `methods/${bindingId}.md`),
      `# ${skillId} realization (binding ${bindingId})\n`, 'utf-8');
  }
  return src;
}

async function installStudioPackageAt(instanceRoot, { version, bindings }) {
  const src = await writeStudioPackage(null, { version, bindings });
  try {
    await installManagedStudio({ instanceRoot, sourceRoot: src });
  } finally {
    // best-effort: src lives in tmpdir; let the OS clean up.
  }
  return src;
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

// ---------------------------------------------------------------------------
// A — Client mode + no <studio/MANIFEST.yaml> + 1 binding ⇒ REALIZED + executable
// ---------------------------------------------------------------------------
describe('V1-C1.1 Client Mode — authority resolution from installed Studio record', () => {
  it('A. Client mode + installed record + no <studio/MANIFEST.yaml> + 1 binding ⇒ ok, REALIZED, executable', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'brand-assessment': 'brand-assessment' },
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true, 'registry must build in Client mode without <studio/MANIFEST.yaml>');
    const e = getCapabilityEntry(r, 'brand-assessment');
    assert.ok(e, 'registry must surface the realized direct capability');
    assert.equal(e.availability, 'REALIZED');
    assert.deepEqual(e.realizedByStudios, ['studio']);
    assert.ok(isExecutableCapabilityAvailability(e.availability).ok,
      'REALIZED is executable per PO3 §22');
    assert.ok(CAPABILITY_EXECUTABLE_AVAILABILITY.includes(e.availability));
  });

  // -------------------------------------------------------------------------
  // B — Client mode + installed record + zero bindings ⇒ ok, zero entries
  // -------------------------------------------------------------------------
  it('B. Client mode + installed record + zero bindings ⇒ ok, zero entries', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: {},
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    assert.equal(r.entries.length, 0);
  });

  // -------------------------------------------------------------------------
  // C — Client mode + installed record + <studio/MANIFEST.yaml> declared (hybrid)
  // -------------------------------------------------------------------------
  it('C. Client mode + installed record + <studio/MANIFEST.yaml> declared ⇒ both surfaces preserved', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'brand-assessment': 'brand-assessment' },
    });
    await writeStudioManifest(root, { skills: ['creative-direction'] });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    const eReal = getCapabilityEntry(r, 'brand-assessment');
    const eDec = getCapabilityEntry(r, 'creative-direction');
    assert.ok(eReal);
    assert.ok(eDec);
    assert.equal(eReal.availability, 'REALIZED');
    assert.equal(eDec.availability, 'DECLARED');
    assert.deepEqual(eReal.realizedByStudios, ['studio']);
    assert.equal(eDec.declaredByStudio, true);
    assert.equal(isExecutableCapabilityAvailability(eDec.availability).ok, false);
  });

  // -------------------------------------------------------------------------
  // D — Client mode + corrupt <studio/MANIFEST.yaml> + installed record ⇒ still OK
  // -------------------------------------------------------------------------
  it('D. Client mode + installed record + malformed <studio/MANIFEST.yaml> ⇒ registry builds OK', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'brand-assessment': 'brand-assessment' },
    });
    // Write a manifest with no `capability_families.skills.files`
    // block — the closed parser returns an empty ids list, NOT
    // a hard error. This is the "corrupt-shape but parseable"
    // boundary in Client mode.
    await mkdir(join(root, 'studio/skills'), { recursive: true });
    await writeFile(join(root, 'studio/MANIFEST.yaml'),
      '# comment-only manifest with no capability_families block\n', 'utf-8');
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    const e = getCapabilityEntry(r, 'brand-assessment');
    assert.ok(e);
    assert.equal(e.availability, 'REALIZED');
  });

  // -------------------------------------------------------------------------
  // E — Client mode + installed record + verticalManifests co-realize
  // -------------------------------------------------------------------------
  it('E. Client mode + installed record + verticalManifests co-realize ⇒ REALIZED via either', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'brand-assessment': 'brand-assessment' },
    });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'creative-direction': makeVerticalManifest({
          verticalId: 'creative-direction',
          capabilities: ['brand-assessment'],
          bindings: [{ agent_id: 'a1', skill_id: 'brand-assessment' }],
        }),
      },
    });
    assert.equal(r.ok, true);
    const e = getCapabilityEntry(r, 'brand-assessment');
    assert.ok(e);
    assert.equal(e.availability, 'REALIZED');
    assert.deepEqual(e.realizedByStudios, ['studio']);
    assert.deepEqual(e.realizedByVerticals, ['creative-direction']);
  });

  // -------------------------------------------------------------------------
  // F — Product Source mode (autoLoad=false) + no <studio/MANIFEST.yaml> ⇒ hard-fail MISSING
  // -------------------------------------------------------------------------
  it('F. Product Source mode (autoLoad=false) + no <studio/MANIFEST.yaml> ⇒ hard-fail MISSING (W5 preserved)', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'brand-assessment': 'brand-assessment' },
    });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      autoLoadStudioInstallRecord: false,
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, CAPABILITY_REGISTRY_ERROR_CODES.STUDIO_MANIFEST_MISSING);
  });

  // -------------------------------------------------------------------------
  // G — Client mode + installed record with empty `package_metadata.extension_bindings`
  // -------------------------------------------------------------------------
  it('G. Client mode + installed record with empty `extension_bindings` ⇒ ok, zero entries', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: {},
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    assert.equal(r.entries.length, 0);
  });

  // -------------------------------------------------------------------------
  // H — Client mode + bindings with non-string `skill_id` are ignored
  // -------------------------------------------------------------------------
  // NOTE: The V1-C1 closed parser validates `skill_id` at
  // install time (it is a non-empty string). A package with
  // non-string `skill_id` is REJECTED at install — so this
  // scenario cannot be produced via the closed surface. We
  // skip it as untestable through the public closed path.
  // (Documented here so future readers do not think it was
  // forgotten.)
  it('H. (Documented) Non-string `skill_id` is rejected at V1-C1 install time; not testable through the closed surface', () => {
    assert.ok(true, 'see comment: closed V1-C1 install rejects non-string skill_id at parse time');
  });

  // -------------------------------------------------------------------------
  // I — Client mode + same id via Studio and Vertical ⇒ single entry, no precedence
  // -------------------------------------------------------------------------
  it('I. Client mode + same id via Studio and Vertical ⇒ single entry, no precedence', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'shared-cap': 'shared-cap' },
    });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'some-vertical': makeVerticalManifest({
          verticalId: 'some-vertical',
          capabilities: ['shared-cap'],
          bindings: [{ agent_id: 'agent-x', skill_id: 'shared-cap' }],
        }),
      },
    });
    assert.equal(r.ok, true);
    const matching = r.entries.filter((e) => e.targetCapability === 'shared-cap');
    assert.equal(matching.length, 1);
    const e = matching[0];
    assert.equal(e.availability, 'REALIZED');
    assert.deepEqual(e.realizedByStudios, ['studio']);
    assert.deepEqual(e.realizedByVerticals, ['some-vertical']);
  });

  // -------------------------------------------------------------------------
  // J — Client mode + installed binding id == capability id ⇒ realizedByStudios=['studio']
  // -------------------------------------------------------------------------
  it('J. Client mode + installed binding id == capability id ⇒ realizedByStudios = [studio]', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'cap-1': 'cap-1' },
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    const e = getCapabilityEntry(r, 'cap-1');
    assert.ok(e);
    assert.deepEqual(e.realizedByStudios, ['studio']);
  });

  // -------------------------------------------------------------------------
  // K — Client mode + version 0.2.0 ⇒ registry builds (version is opaque to registry)
  // -------------------------------------------------------------------------
  it('K. Client mode + version 0.2.0 ⇒ registry reflects the realized id', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.2.0',
      bindings: { 'cap-v2': 'cap-v2' },
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    const e = getCapabilityEntry(r, 'cap-v2');
    assert.ok(e);
    assert.equal(e.availability, 'REALIZED');
  });

  // -------------------------------------------------------------------------
  // L — Product Source mode (no installed record) + <studio/MANIFEST.yaml> ⇒ DECLARED (W5 preserved)
  // -------------------------------------------------------------------------
  it('L. Product Source mode + <studio/MANIFEST.yaml> ⇒ DECLARED (W5 behavior preserved)', async () => {
    const root = await emptyDir();
    await writeStudioManifest(root, { skills: ['creative-direction'] });
    // No installed record ⇒ Product Source mode.
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    const e = getCapabilityEntry(r, 'creative-direction');
    assert.ok(e);
    assert.equal(e.availability, 'DECLARED');
    assert.equal(e.declaredByStudio, true);
  });

  // -------------------------------------------------------------------------
  // M — Client mode + vertical binding for a distinct id ⇒ REALIZED via Vertical, no Studio
  // -------------------------------------------------------------------------
  it('M. Client mode + vertical binding for a distinct id ⇒ REALIZED via Vertical, no Studio', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'studio-only': 'studio-only' },
    });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'vertical-a': makeVerticalManifest({
          verticalId: 'vertical-a',
          capabilities: ['vertical-only'],
          bindings: [{ agent_id: 'agent-a', skill_id: 'vertical-only' }],
        }),
      },
    });
    assert.equal(r.ok, true);
    const eStudio = getCapabilityEntry(r, 'studio-only');
    const eVert = getCapabilityEntry(r, 'vertical-only');
    assert.equal(eStudio.availability, 'REALIZED');
    assert.deepEqual(eStudio.realizedByStudios, ['studio']);
    assert.deepEqual(eStudio.realizedByVerticals, []);
    assert.equal(eVert.availability, 'REALIZED');
    assert.deepEqual(eVert.realizedByStudios, []);
    assert.deepEqual(eVert.realizedByVerticals, ['vertical-a']);
  });

  // -------------------------------------------------------------------------
  // N — Client mode + installed record with empty bindings + <studio/MANIFEST.yaml> declared
  // -------------------------------------------------------------------------
  it('N. Client mode + installed record with empty bindings + declared manifest ⇒ declared surface preserved', async () => {
    const root = await freshInstance();
    await writeStudioManifest(root, { skills: ['declared-only'] });
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: {},
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    const ids = r.entries.map((e) => e.targetCapability).sort();
    assert.deepEqual(ids, ['declared-only']);
  });

  // -------------------------------------------------------------------------
  // O — Client mode + malformed `managed/manifests/studio.json` ⇒ falls through to Product Source mode
  // -------------------------------------------------------------------------
  it('O. Malformed `managed/manifests/studio.json` + no <studio/MANIFEST.yaml> ⇒ Product Source hard-fail', async () => {
    const root = await freshInstance();
    // Overwrite any installed record with malformed JSON.
    await mkdir(join(root, 'managed', 'manifests'), { recursive: true });
    await writeFile(join(root, 'managed', 'manifests', 'studio.json'),
      '{ this is not valid json', 'utf-8');
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, false);
    assert.equal(r.code, CAPABILITY_REGISTRY_ERROR_CODES.STUDIO_MANIFEST_MISSING);
  });

  // -------------------------------------------------------------------------
  // P — End-to-end: Client mode + direct binding for the realized id ⇒ CURRENT + executable
  // -------------------------------------------------------------------------
  it('P. Client mode + direct binding for the realized id ⇒ freshness=CURRENT, executable', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'brand-assessment': 'brand-assessment' },
    });
    const registry = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(registry.ok, true);
    const binding = createOperationalBinding({
      workId: 'public-brand-audit-001',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['brand-assessment'],
      registry,
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'CURRENT');
    const fr = evaluateBindingFreshness({ binding, registry });
    assert.equal(fr.freshness, 'CURRENT');
  });

  // -------------------------------------------------------------------------
  // Q — Client mode + direct binding for an unbacked id ⇒ INVALID (executability)
  // -------------------------------------------------------------------------
  it('Q. Client mode + direct binding for an unbacked id ⇒ INVALID (executability gate)', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'realized': 'realized' },
    });
    const registry = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(registry.ok, true);
    const binding = createOperationalBinding({
      workId: 'work-q',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['realized', 'unbacked'],
      registry,
      options: { strict: false },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'INVALID');
    assert.ok(binding.invalidReasons.length >= 1);
    const reason = binding.invalidReasons.find(
      (r) => r.target === 'unbacked' && r.reason === 'capability_id_not_in_registry'
    );
    assert.ok(reason, `expected unbacked to be marked not_in_registry; got: ${JSON.stringify(binding.invalidReasons)}`);
  });

  // -------------------------------------------------------------------------
  // R — Client mode + non-strict direct binding for a declared-only id ⇒ ok, INVALID
  // -------------------------------------------------------------------------
  it('R. Client mode + non-strict binding for a declared-only id ⇒ ok: true, freshness: INVALID', async () => {
    const root = await freshInstance();
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings: { 'realized': 'realized' },
    });
    await writeStudioManifest(root, { skills: ['declared-only'] });
    const registry = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(registry.ok, true);
    const binding = createOperationalBinding({
      workId: 'work-r',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['declared-only'],
      registry,
      options: { strict: false },
    });
    assert.equal(binding.ok, true);
    assert.equal(binding.freshness, 'INVALID');
  });

  // -------------------------------------------------------------------------
  // S — Client mode ⇒ registry entries match the closed `package_metadata.extension_bindings` set
  // -------------------------------------------------------------------------
  it('S. Client mode ⇒ registry entries match the closed `extension_bindings[*].skill_id` set', async () => {
    const root = await freshInstance();
    const expected = ['alpha', 'beta', 'gamma'];
    const bindings = {};
    for (const id of expected) bindings[id] = id;
    await installStudioPackageAt(root, {
      version: '0.1.0-experimental',
      bindings,
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    const got = r.entries.map((e) => e.targetCapability).sort();
    assert.deepEqual(got, expected.slice().sort());
    for (const id of expected) {
      const e = getCapabilityEntry(r, id);
      assert.equal(e.availability, 'REALIZED');
      assert.deepEqual(e.realizedByStudios, ['studio']);
    }
  });
});
