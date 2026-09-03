// PO3 — tests/lib/capabilityRegistry.test.js
// ============================================================================
// Tests for the read-only Capability registry. Every test builds a
// real Studio surface in a mkdtemp — PO3 never mocks the
// filesystem.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildCapabilityRegistry,
  getCapabilityEntry,
  getCapabilitiesForVertical,
  getVerticalsRealizingCapability,
  CAPABILITY_REGISTRY_ERROR_CODES,
  CAPABILITY_REGISTRY_SCHEMA_VERSION,
} from '../../src/product-operations/capabilityRegistry.js';
import { CAPABILITY_AVAILABILITY, CAPABILITY_SCHEMA_VERSION } from '../../src/product-operations/capabilityModel.js';

async function emptyDir() {
  return await mkdtemp(join(tmpdir(), 'po3-capreg-'));
}

async function writeStudio(root, { skills = [], manifest = null } = {}) {
  await mkdir(join(root, 'studio/skills'), { recursive: true });
  if (manifest == null) {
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
    manifest = lines.join('\n') + '\n';
  }
  await writeFile(join(root, 'studio/MANIFEST.yaml'), manifest, 'utf-8');
  for (const s of skills) {
    await mkdir(join(root, `studio/skills/${s}`), { recursive: true });
    await writeFile(join(root, `studio/skills/${s}/SKILL.md`), `# ${s}\n`, 'utf-8');
  }
}

function makeManifest({ verticalId, capabilities = [], bindings = [] }) {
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

// -----------------------------------------------------------------------------
// [A] Module surface
// -----------------------------------------------------------------------------

describe('[A] capabilityRegistry module surface', () => {
  it('A.1 schemaVersion matches Capability model', () => {
    assert.equal(CAPABILITY_REGISTRY_SCHEMA_VERSION, CAPABILITY_SCHEMA_VERSION);
  });

  it('A.2 error code set is closed and additive', () => {
    assert.ok('STUDIO_MANIFEST_MISSING' in CAPABILITY_REGISTRY_ERROR_CODES);
    assert.ok('STUDIO_MANIFEST_CORRUPT' in CAPABILITY_REGISTRY_ERROR_CODES);
    assert.ok('INVALID' in CAPABILITY_REGISTRY_ERROR_CODES);
  });
});

// -----------------------------------------------------------------------------
// [B] Argument validation
// -----------------------------------------------------------------------------

describe('[B] buildCapabilityRegistry argument validation', () => {
  it('B.1 throws on missing instanceRoot', async () => {
    await assert.rejects(
      () => buildCapabilityRegistry({}),
      (err) => err.code === CAPABILITY_REGISTRY_ERROR_CODES.INVALID
    );
  });

  it('B.2 throws on non-object verticalManifests', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    await assert.rejects(
      () => buildCapabilityRegistry({ instanceRoot: root, verticalManifests: [] }),
      (err) => err.code === CAPABILITY_REGISTRY_ERROR_CODES.INVALID
    );
  });
});

// -----------------------------------------------------------------------------
// [C] Studio surface
// -----------------------------------------------------------------------------

describe('[C] Studio surface handling', () => {
  it('C.1 returns ok:false with STUDIO_MANIFEST_MISSING when no manifest', async () => {
    const root = await emptyDir();
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, false);
    assert.equal(r.code, CAPABILITY_REGISTRY_ERROR_CODES.STUDIO_MANIFEST_MISSING);
  });

  it('C.2 returns zero entries when no skills declared and no verticals', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    assert.deepEqual([...r.entries], []);
  });

  it('C.3 reads declared skills from studio/MANIFEST.yaml', async () => {
    const root = await emptyDir();
    await writeStudio(root, {
      skills: ['creative-direction', 'content-strategy-formulation'],
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.ok, true);
    const ids = r.entries.map((e) => e.targetCapability).sort();
    assert.deepEqual(ids, ['content-strategy-formulation', 'creative-direction']);
  });

  it('C.4 marks declared-by-Studio entries as DECLARED', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['creative-direction'] });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    const e = getCapabilityEntry(r, 'creative-direction');
    assert.equal(e.declaredByStudio, true);
    assert.equal(e.availability, 'DECLARED');
  });

  it('C.5 mark declaredByStudio=false when skill dir is absent', async () => {
    const root = await emptyDir();
    // Manifest declares a skill but the directory is missing.
    await writeStudio(root, {
      manifest: 'schema_version: 1\ncapability_families:\n  skills:\n    files:\n      - ghost/SKILL.md\n',
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    const e = getCapabilityEntry(r, 'ghost');
    assert.equal(e.declaredByStudio, false);
  });

  it('C.6 verifyStudioFiles:false treats all manifest ids as present', async () => {
    const root = await emptyDir();
    await writeStudio(root, {
      manifest: 'schema_version: 1\ncapability_families:\n  skills:\n    files:\n      - ghost/SKILL.md\n',
    });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      options: { verifyStudioFiles: false },
    });
    const e = getCapabilityEntry(r, 'ghost');
    assert.equal(e.declaredByStudio, true);
  });

  it('C.7 ignores other capability_families (no skill family present)', async () => {
    const root = await emptyDir();
    await writeStudio(root, {
      manifest:
        'schema_version: 1\ncapability_families:\n  agents:\n    files:\n      - foo/SKILL.md\n  standards:\n    files: []\n',
    });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(r.entries.length, 0);
  });
});

// -----------------------------------------------------------------------------
// [D] Vertical surface — closed subset, never parsed fully
// -----------------------------------------------------------------------------

describe('[D] Vertical surface handling', () => {
  it('D.1 surfaces Vertical `capabilities` declarations', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'monthly-content-planning': makeManifest({
          verticalId: 'monthly-content-planning',
          capabilities: ['content-strategy-formulation', 'recurring-planning'],
        }),
      },
    });
    const e1 = getCapabilityEntry(r, 'content-strategy-formulation');
    const e2 = getCapabilityEntry(r, 'recurring-planning');
    assert.ok(e1);
    assert.ok(e2);
    assert.deepEqual(e1.declaredByVerticals, ['monthly-content-planning']);
    assert.deepEqual(e2.declaredByVerticals, ['monthly-content-planning']);
  });

  it('D.2 surfaces Vertical binding.skill_id as REALIZED', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['creative-direction'] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'v1': makeManifest({
          verticalId: 'v1',
          capabilities: ['creative-direction'],
          bindings: [{ agent_id: 'a1', skill_id: 'creative-direction' }],
        }),
      },
    });
    const e = getCapabilityEntry(r, 'creative-direction');
    assert.equal(e.availability, 'REALIZED');
    assert.deepEqual(e.realizedByVerticals, ['v1']);
  });

  it('D.3 surfaces capability declared-only by Vertical as DECLARED', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'v1': makeManifest({
          verticalId: 'v1',
          capabilities: ['recurring-planning'],
        }),
      },
    });
    const e = getCapabilityEntry(r, 'recurring-planning');
    assert.equal(e.availability, 'DECLARED');
    assert.deepEqual(e.realizedByVerticals, []);
  });

  it('D.4 ignores non-string capability entries', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    const m = makeManifest({ verticalId: 'v1', capabilities: ['foo', 42, null, ''] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: { v1: m },
    });
    assert.deepEqual(r.entries.map((e) => e.targetCapability), ['foo']);
  });

  it('D.5 ignores malformed vertical manifest (no vertical_id)', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: { v1: { capabilities: ['foo'] } },
    });
    // No vertical_id → ignored entirely.
    assert.equal(r.entries.length, 0);
  });

  it('D.6 binds multiple verticals to the same capability', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        v1: makeManifest({ verticalId: 'v1', capabilities: ['shared-cap'] }),
        v2: makeManifest({ verticalId: 'v2', capabilities: ['shared-cap'] }),
      },
    });
    const e = getCapabilityEntry(r, 'shared-cap');
    assert.deepEqual(e.declaredByVerticals, ['v1', 'v2']);
  });
});

// -----------------------------------------------------------------------------
// [E] Closed join — Studio skill id == Vertical capability id
// -----------------------------------------------------------------------------

describe('[E] Closed join Studio ↔ Vertical', () => {
  it('E.1 surfaces a single entry when both surfaces name the same id', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['creative-direction'] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'monthly-content-planning': makeManifest({
          verticalId: 'monthly-content-planning',
          capabilities: ['creative-direction'],
        }),
      },
    });
    // Exactly one entry, not two — the join collapses the
    // surfaces by string equality.
    const matches = r.entries.filter((e) => e.targetCapability === 'creative-direction');
    assert.equal(matches.length, 1);
    const e = matches[0];
    assert.equal(e.declaredByStudio, true);
    assert.deepEqual(e.declaredByVerticals, ['monthly-content-planning']);
  });

  it('E.2 promotes to REALIZED when a Vertical also surfaces a binding', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['creative-direction'] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'v1': makeManifest({
          verticalId: 'v1',
          capabilities: ['creative-direction'],
          bindings: [{ agent_id: 'a1', skill_id: 'creative-direction' }],
        }),
      },
    });
    const e = getCapabilityEntry(r, 'creative-direction');
    assert.equal(e.availability, 'REALIZED');
  });

  it('E.3 does not auto-collapse Vertical-only id into Studio-skill semantics', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['creative-direction'] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'v1': makeManifest({
          verticalId: 'v1',
          capabilities: ['recurring-planning'],
        }),
      },
    });
    const e = getCapabilityEntry(r, 'recurring-planning');
    // No Studio skill id match → declaredByStudio is false, even
    // though the Studio MANIFEST has a different `skills.files`
    // entry. PO3 does not infer semantics.
    assert.equal(e.declaredByStudio, false);
    assert.equal(e.availability, 'DECLARED');
  });
});

// -----------------------------------------------------------------------------
// [F] Determinism, source-independence, frozenness
// -----------------------------------------------------------------------------

describe('[F] Determinism and source independence', () => {
  it('F.1 same inputs → same registry', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['a', 'b'] });
    const v = {
      v1: makeManifest({ verticalId: 'v1', capabilities: ['a'] }),
    };
    const r1 = await buildCapabilityRegistry({ instanceRoot: root, verticalManifests: v });
    const r2 = await buildCapabilityRegistry({ instanceRoot: root, verticalManifests: v });
    assert.equal(r1.entries.length, r2.entries.length);
    for (let i = 0; i < r1.entries.length; i++) {
      assert.equal(r1.entries[i].capabilityId, r2.entries[i].capabilityId);
    }
  });

  it('F.2 entries are sorted by capabilityId', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['z-cap', 'a-cap', 'm-cap'] });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    for (let i = 1; i < r.entries.length; i++) {
      assert.ok(r.entries[i - 1].capabilityId <= r.entries[i].capabilityId);
    }
  });

  it('F.3 all result fields are frozen', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['x'] });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(Object.isFrozen(r), true);
    assert.equal(Object.isFrozen(r.entries), true);
    for (const e of r.entries) {
      assert.equal(Object.isFrozen(e), true);
      assert.equal(Object.isFrozen(e.declaredByVerticals), true);
      assert.equal(Object.isFrozen(e.realizedByVerticals), true);
    }
  });

  it('F.4 studio-only registry is buildable', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['a', 'b'] });
    const r = await buildCapabilityRegistry({ instanceRoot: root, verticalManifests: {} });
    assert.equal(r.ok, true);
    assert.equal(r.entries.length, 2);
  });

  it('F.5 vertical-only registry is buildable (Studio absent is non-fatal)', async () => {
    const root = await emptyDir();
    // No studio manifest — but registry still surfaces Vertical
    // declarations with a top-level ok:false (manifest is read).
    // This is the documented surface: missing Studio is reported
    // but Vertical input is preserved as a possible caller-input
    // mode for V2.
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        v1: makeManifest({ verticalId: 'v1', capabilities: ['foo'] }),
      },
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, CAPABILITY_REGISTRY_ERROR_CODES.STUDIO_MANIFEST_MISSING);
  });
});

// -----------------------------------------------------------------------------
// [G] Lookup helpers
// -----------------------------------------------------------------------------

describe('[G] lookup helpers', () => {
  it('G.1 getCapabilityEntry returns null for unknown id', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    const r = await buildCapabilityRegistry({ instanceRoot: root });
    assert.equal(getCapabilityEntry(r, 'unknown'), null);
  });

  it('G.2 getCapabilityEntry returns null for null/invalid registry', async () => {
    assert.equal(getCapabilityEntry(null, 'x'), null);
    assert.equal(getCapabilityEntry({ ok: false }, 'x'), null);
    assert.equal(getCapabilityEntry({}, 'x'), null);
  });

  it('G.3 getCapabilitiesForVertical returns capabilities named/realized by vertical', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['a', 'b'] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        v1: makeManifest({
          verticalId: 'v1',
          capabilities: ['a'],
          bindings: [{ agent_id: 'a1', skill_id: 'a' }],
        }),
      },
    });
    const caps = getCapabilitiesForVertical(r, 'v1');
    assert.deepEqual(caps.map((c) => c.targetCapability), ['a']);
  });

  it('G.4 getVerticalsRealizingCapability returns closed realized list', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: ['a'] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        v1: makeManifest({
          verticalId: 'v1',
          capabilities: ['a'],
          bindings: [{ agent_id: 'a1', skill_id: 'a' }],
        }),
      },
    });
    const list = getVerticalsRealizingCapability(r, 'a');
    assert.deepEqual([...list], ['v1']);
  });
});

// -----------------------------------------------------------------------------
// [H] Generic — no service tokens in production code
// -----------------------------------------------------------------------------

describe('[H] Genericity', () => {
  it('H.1 identical surface for two different domain vertical ids', async () => {
    const root = await emptyDir();
    await writeStudio(root, { skills: [] });
    const r = await buildCapabilityRegistry({
      instanceRoot: root,
      verticalManifests: {
        'design-system-audit': makeManifest({
          verticalId: 'design-system-audit',
          capabilities: ['design-token-triage'],
        }),
        'engineering-review': makeManifest({
          verticalId: 'engineering-review',
          capabilities: ['pr-review'],
        }),
      },
    });
    assert.equal(r.ok, true);
    const e1 = getCapabilityEntry(r, 'design-token-triage');
    const e2 = getCapabilityEntry(r, 'pr-review');
    assert.equal(e1.availability, 'DECLARED');
    assert.equal(e2.availability, 'DECLARED');
  });
});
