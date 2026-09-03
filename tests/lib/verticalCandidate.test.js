// PO3 — tests/lib/verticalCandidate.test.js
// ============================================================================
// Tests for the closed Vertical Candidate surface.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildVerticalCandidate,
  buildVerticalCandidateList,
  VERTICAL_CANDIDATE_ERROR_CODES,
  VERTICAL_CANDIDATE_SCHEMA_VERSION,
} from '../../src/product-operations/verticalCandidate.js';
import { CAPABILITY_SCHEMA_VERSION } from '../../src/product-operations/capabilityModel.js';

function makeInstalledState({ verticals = [] } = {}) {
  return {
    schemaVersion: 1,
    installed_artifacts: verticals.map((v) => ({
      kind: `package:${v.id}`,
      content_identity: v.contentIdentity || `sha256:${v.id}content`,
      path: v.path || `managed/verticals/${v.id}`,
    })),
    context_records: [],
    layout_id: 'creatio-client-instance-v1',
  };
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

describe('[A] verticalCandidate module surface', () => {
  it('A.1 schemaVersion matches Capability model', () => {
    assert.equal(VERTICAL_CANDIDATE_SCHEMA_VERSION, CAPABILITY_SCHEMA_VERSION);
  });

  it('A.2 error code set is closed and additive', () => {
    assert.ok('NOT_INSTALLED' in VERTICAL_CANDIDATE_ERROR_CODES);
    assert.ok('MANIFEST_INVALID' in VERTICAL_CANDIDATE_ERROR_CODES);
    assert.ok('INVALID' in VERTICAL_CANDIDATE_ERROR_CODES);
  });
});

// -----------------------------------------------------------------------------
// [B] buildVerticalCandidate
// -----------------------------------------------------------------------------

describe('[B] buildVerticalCandidate', () => {
  it('B.1 throws when neither installedState nor manifest supplied', () => {
    assert.throws(
      () => buildVerticalCandidate({}),
      (err) => err.code === VERTICAL_CANDIDATE_ERROR_CODES.INVALID
    );
  });

  it('B.2 returns ok:false on manifest without vertical_id', () => {
    const r = buildVerticalCandidate({ manifest: { capabilities: ['x'] } });
    assert.equal(r.ok, false);
    assert.equal(r.code, VERTICAL_CANDIDATE_ERROR_CODES.MANIFEST_INVALID);
  });

  it('B.3 returns ok:false on non-object manifest', () => {
    const r = buildVerticalCandidate({ manifest: 'not an object' });
    assert.equal(r.ok, false);
  });

  it('B.4 returns ok:false on array manifest', () => {
    const r = buildVerticalCandidate({ manifest: ['x'] });
    assert.equal(r.ok, false);
  });

  it('B.5 returns frozen candidate from a valid manifest', () => {
    const r = buildVerticalCandidate({
      manifest: makeManifest({
        verticalId: 'v1',
        capabilities: ['a', 'b'],
        bindings: [{ agent_id: 'a1', skill_id: 'a' }],
      }),
      options: { contentIdentity: 'sha256:abc' },
    });
    assert.equal(r.ok, true);
    assert.equal(r.verticalId, 'v1');
    assert.deepEqual([...r.declaredCapabilities], ['a', 'b']);
    assert.deepEqual([...r.realizedCapabilities], ['a']);
    assert.equal(r.source, 'installed');
    assert.equal(r.manifestContentIdentity, 'sha256:abc');
    assert.match(r.candidateId, /^sha256:[0-9a-f]{64}$/);
    assert.equal(Object.isFrozen(r), true);
  });

  it('B.6 filters out non-string capability entries', () => {
    const m = makeManifest({ verticalId: 'v1', capabilities: ['a', 42, null, ''] });
    const r = buildVerticalCandidate({ manifest: m });
    assert.deepEqual([...r.declaredCapabilities], ['a']);
  });

  it('B.7 binds realized capabilities from extension_surface.bindings', () => {
    const m = makeManifest({
      verticalId: 'v1',
      capabilities: ['a', 'b'],
      bindings: [
        { agent_id: 'a1', skill_id: 'a' },
        { agent_id: 'a2', skill_id: 'a' }, // duplicate skill_id
        { agent_id: 'a3', skill_id: 'b' },
      ],
    });
    const r = buildVerticalCandidate({ manifest: m });
    assert.deepEqual([...r.realizedCapabilities], ['a', 'b']);
  });

  it('B.8 omits version fields when absent', () => {
    const r = buildVerticalCandidate({ manifest: { vertical_id: 'v1' } });
    assert.equal(r.verticalVersion, null);
    assert.equal(r.schemaVersionRaw, null);
    assert.equal(r.schemaRef, null);
  });

  it('B.9 picks first schema_ref when present', () => {
    const r = buildVerticalCandidate({
      manifest: {
        vertical_id: 'v1',
        schema_refs: ['platform-core/public/contracts/vertical-manifest.contract.js'],
      },
    });
    assert.equal(r.schemaRef, 'platform-core/public/contracts/vertical-manifest.contract.js');
  });

  it('B.10 candidateId is deterministic for identical closed subset', () => {
    const m = makeManifest({ verticalId: 'v1', capabilities: ['a', 'b'] });
    const r1 = buildVerticalCandidate({ manifest: m });
    const r2 = buildVerticalCandidate({ manifest: m });
    assert.equal(r1.candidateId, r2.candidateId);
  });

  it('B.11 candidateId differs when declared capabilities differ', () => {
    const r1 = buildVerticalCandidate({ manifest: makeManifest({ verticalId: 'v1', capabilities: ['a'] }) });
    const r2 = buildVerticalCandidate({ manifest: makeManifest({ verticalId: 'v1', capabilities: ['b'] }) });
    assert.notEqual(r1.candidateId, r2.candidateId);
  });
});

// -----------------------------------------------------------------------------
// [C] buildVerticalCandidateList
// -----------------------------------------------------------------------------

describe('[C] buildVerticalCandidateList', () => {
  it('C.1 throws on missing installedState', () => {
    assert.throws(
      () => buildVerticalCandidateList({}),
      (err) => err.code === VERTICAL_CANDIDATE_ERROR_CODES.INVALID
    );
  });

  it('C.2 returns empty list when no installed_artifacts', () => {
    const r = buildVerticalCandidateList({
      installedState: { installed_artifacts: [] },
      verticalManifests: {},
    });
    assert.equal(r.candidates.length, 0);
    assert.equal(r.source, 'installed');
  });

  it('C.3 builds a closed candidate per installed vertical', () => {
    const installed = makeInstalledState({
      verticals: [{ id: 'v1' }, { id: 'v2' }],
    });
    const r = buildVerticalCandidateList({
      installedState: installed,
      verticalManifests: {
        v1: makeManifest({ verticalId: 'v1', capabilities: ['a'] }),
        v2: makeManifest({ verticalId: 'v2', capabilities: ['b'] }),
      },
    });
    assert.equal(r.candidates.length, 2);
    assert.deepEqual(
      r.candidates.map((c) => c.verticalId).sort(),
      ['v1', 'v2']
    );
  });

  it('C.4 surfaces ok:false when manifest not supplied for an installed vertical', () => {
    const installed = makeInstalledState({ verticals: [{ id: 'v1' }] });
    const r = buildVerticalCandidateList({
      installedState: installed,
      verticalManifests: {},
    });
    assert.equal(r.candidates.length, 1);
    assert.equal(r.candidates[0].ok, false);
    assert.equal(r.candidates[0].code, VERTICAL_CANDIDATE_ERROR_CODES.MANIFEST_INVALID);
    assert.equal(r.candidates[0].verticalId, 'v1');
  });

  it('C.5 ignores non-package kinds (Studio, core, etc.)', () => {
    const installed = {
      installed_artifacts: [
        { kind: 'studio', content_identity: 'sha256:studio' },
        { kind: 'core', content_identity: 'sha256:core' },
        { kind: 'package:v1', content_identity: 'sha256:v1' },
      ],
    };
    const r = buildVerticalCandidateList({
      installedState: installed,
      verticalManifests: { v1: makeManifest({ verticalId: 'v1' }) },
    });
    // Only the package:v1 kind produces a candidate. Studio and
    // core are out of PO3's surface.
    assert.equal(r.candidates.length, 1);
    assert.equal(r.candidates[0].verticalId, 'v1');
  });

  it('C.6 dedups duplicate package kinds (same vertical twice in artifacts)', () => {
    const installed = {
      installed_artifacts: [
        { kind: 'package:v1', content_identity: 'sha256:a' },
        { kind: 'package:v1', content_identity: 'sha256:b' },
      ],
    };
    const r = buildVerticalCandidateList({
      installedState: installed,
      verticalManifests: { v1: makeManifest({ verticalId: 'v1' }) },
    });
    assert.equal(r.candidates.length, 1);
  });

  it('C.7 list is sorted by verticalId for stable output', () => {
    const installed = makeInstalledState({
      verticals: [{ id: 'zzz' }, { id: 'aaa' }, { id: 'mmm' }],
    });
    const r = buildVerticalCandidateList({
      installedState: installed,
      verticalManifests: {
        zzz: makeManifest({ verticalId: 'zzz' }),
        aaa: makeManifest({ verticalId: 'aaa' }),
        mmm: makeManifest({ verticalId: 'mmm' }),
      },
    });
    assert.deepEqual(
      r.candidates.map((c) => c.verticalId),
      ['aaa', 'mmm', 'zzz']
    );
  });

  it('C.8 result is fully frozen', () => {
    const installed = makeInstalledState({ verticals: [{ id: 'v1' }] });
    const r = buildVerticalCandidateList({
      installedState: installed,
      verticalManifests: { v1: makeManifest({ verticalId: 'v1' }) },
    });
    assert.equal(Object.isFrozen(r), true);
    assert.equal(Object.isFrozen(r.candidates), true);
    for (const c of r.candidates) {
      assert.equal(Object.isFrozen(c), true);
    }
  });

  it('C.9 preserves manifestContentIdentity from artifact', () => {
    const installed = {
      installed_artifacts: [
        { kind: 'package:v1', content_identity: 'sha256:from-w11' },
      ],
    };
    const r = buildVerticalCandidateList({
      installedState: installed,
      verticalManifests: { v1: makeManifest({ verticalId: 'v1' }) },
    });
    assert.equal(r.candidates[0].manifestContentIdentity, 'sha256:from-w11');
  });
});

// -----------------------------------------------------------------------------
// [D] Source independence — PO3 does not walk the filesystem
// -----------------------------------------------------------------------------

describe('[D] Source independence', () => {
  it('D.1 caller supplies manifests; PO3 does not require filesystem access', () => {
    // The candidate surface accepts a pure object input — no
    // instanceRoot or path argument. This is the §57
    // source-independence discipline.
    const installed = makeInstalledState({ verticals: [{ id: 'v1' }] });
    const r = buildVerticalCandidateList({
      installedState: installed,
      verticalManifests: { v1: makeManifest({ verticalId: 'v1' }) },
    });
    assert.equal(r.candidates.length, 1);
  });
});

// -----------------------------------------------------------------------------
// [E] Genericity — no service-specific tokens in production code
// -----------------------------------------------------------------------------

describe('[E] Genericity', () => {
  it('E.1 identical surface for two different domain vertical ids', () => {
    const installed = makeInstalledState({
      verticals: [
        { id: 'design-system-audit' },
        { id: 'engineering-review' },
      ],
    });
    const r = buildVerticalCandidateList({
      installedState: installed,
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
    assert.equal(r.candidates.length, 2);
    assert.ok(r.candidates.find((c) => c.verticalId === 'design-system-audit'));
    assert.ok(r.candidates.find((c) => c.verticalId === 'engineering-review'));
  });
});
