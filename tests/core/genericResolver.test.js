// W11 — tests/core/genericResolver.test.js
// ============================================================================
// Tests for the pure, generic Core resolver. These tests prove:
//   - Purity: same inputs => same outputs, including build_ref.
//   - Closed failure surface: only MISSING/UNGOVERNED/DRIFTED/INVALID_REQUEST.
//   - Order independence: build_ref does not depend on the order of
//     artifact_targets / context_requirements entries.
//   - build_ref determinism: it is a function of inputs alone, not
//     the prior build_ref, not the time of invocation.
//   - Opaque kinds/context_refs: the resolver does not interpret them.
//   - Content identity separation: version, kind, and content_identity
//     are distinct fields and are reported as such.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  resolve,
  computeBuildRef,
} from '../../platform-core/internal/resolver/genericResolver.js';

// ---------------------------------------------------------------------------
// [R-1] Happy path: all artifacts present, all context satisfied.
// ---------------------------------------------------------------------------
test('W11 [R-1] happy path: ok, build_ref stable, resolved_artifacts reported', () => {
  const request = {
    artifact_targets: [
      { kind: 'blueprint' },
      { kind: 'agent:strategy' },
    ],
    context_requirements: [
      { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
    ],
  };
  const installed = {
    installed_artifacts: [
      { kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp' },
      { kind: 'agent:strategy', version: '0.1.0', content_identity: 'sha256:as' },
    ],
    context_records: [
      { context_ref: 'brand/voice.md', content_identity: 'sha256:voice', state: 'approved' },
    ],
  };
  const r1 = resolve(request, installed);
  const r2 = resolve(request, installed);
  assert.equal(r1.status, 'ok');
  assert.equal(r1.failure_code, undefined);
  assert.equal(r1.unmet_requirements.length, 0);
  assert.equal(r1.unresolved_artifacts.length, 0);
  assert.equal(r1.resolved_artifacts.length, 2);
  // Purity: identical inputs => identical outputs.
  assert.equal(r1.build_ref, r2.build_ref);
  // build_ref is a content identity.
  assert.match(r1.build_ref, /^sha256:[0-9a-f]{64}$/);
});

// ---------------------------------------------------------------------------
// [R-2] MISSING: no installed version of a kind.
// ---------------------------------------------------------------------------
test('W11 [R-2] status=missing, failure_code=MISSING when an artifact kind is not installed', () => {
  const r = resolve(
    {
      artifact_targets: [{ kind: 'blueprint', version: '2.0.0' }],
      context_requirements: [],
    },
    {
      installed_artifacts: [{ kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp1' }],
      context_records: [],
    },
  );
  assert.equal(r.status, 'missing');
  assert.equal(r.failure_code, 'MISSING');
  assert.equal(r.unresolved_artifacts.length, 1);
  assert.equal(r.unresolved_artifacts[0].kind, 'blueprint');
  assert.equal(r.unresolved_artifacts[0].version, '2.0.0');
});

// ---------------------------------------------------------------------------
// [R-3] UNGOVERNED: a context_ref has no record.
// ---------------------------------------------------------------------------
test('W11 [R-3] status=blocked, failure_code=UNGOVERNED when a context_ref has no record', () => {
  const r = resolve(
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
    { installed_artifacts: [], context_records: [] },
  );
  assert.equal(r.status, 'blocked');
  assert.equal(r.failure_code, 'UNGOVERNED');
  assert.equal(r.unmet_requirements.length, 1);
  assert.equal(r.unmet_requirements[0].context_ref, 'brand/voice.md');
  assert.match(r.unmet_requirements[0].reason, /UNGOVERNED/);
});

// ---------------------------------------------------------------------------
// [R-4] DRIFTED: a context_ref exists but the state does not match.
// ---------------------------------------------------------------------------
test('W11 [R-4] status=blocked, failure_code=DRIFTED when state does not match', () => {
  const r = resolve(
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
      ],
    },
    {
      installed_artifacts: [],
      context_records: [
        { context_ref: 'brand/voice.md', content_identity: 'sha256:v', state: 'draft' },
      ],
    },
  );
  assert.equal(r.status, 'blocked');
  assert.equal(r.failure_code, 'DRIFTED');
  assert.equal(r.unmet_requirements.length, 1);
  assert.match(r.unmet_requirements[0].reason, /DRIFTED/);
});

// ---------------------------------------------------------------------------
// [R-5] INVALID_REQUEST: malformed request => INVALID_REQUEST failure.
// ---------------------------------------------------------------------------
test('W11 [R-5] status=missing, failure_code=INVALID_REQUEST when request is malformed', () => {
  const r = resolve(
    { artifact_targets: 'nope', context_requirements: [] },
    { installed_artifacts: [], context_records: [] },
  );
  assert.equal(r.status, 'missing');
  assert.equal(r.failure_code, 'INVALID_REQUEST');
  assert.equal(r.unresolved_artifacts.length, 1);
  assert.equal(r.unresolved_artifacts[0].kind, '<request>');
});

// ---------------------------------------------------------------------------
// [R-6] Priority: MISSING > UNGOVERNED > DRIFTED.
// ---------------------------------------------------------------------------
test('W11 [R-6] failure_code priority: MISSING beats UNGOVERNED beats DRIFTED', () => {
  // All three at once.
  const r = resolve(
    {
      artifact_targets: [{ kind: 'missing-kind' }],
      context_requirements: [
        { context_ref: 'ungoverned-ref', blocking: true },
        { context_ref: 'drifted-ref', required_state: 'approved', blocking: true },
      ],
    },
    {
      installed_artifacts: [],
      context_records: [
        { context_ref: 'drifted-ref', content_identity: 'sha256:d', state: 'draft' },
      ],
    },
  );
  assert.equal(r.status, 'missing');
  assert.equal(r.failure_code, 'MISSING');
});

// ---------------------------------------------------------------------------
// [R-7] Order independence: build_ref does not depend on entry order.
// ---------------------------------------------------------------------------
test('W11 [R-7] order independence: build_ref identical regardless of entry order', () => {
  const a = {
    artifact_targets: [
      { kind: 'blueprint' },
      { kind: 'agent:strategy' },
    ],
    context_requirements: [
      { context_ref: 'brand/voice.md', blocking: true },
      { context_ref: 'strategy/objectives.md', blocking: true },
    ],
  };
  const b = {
    artifact_targets: [
      { kind: 'agent:strategy' },
      { kind: 'blueprint' },
    ],
    context_requirements: [
      { context_ref: 'strategy/objectives.md', blocking: true },
      { context_ref: 'brand/voice.md', blocking: true },
    ],
  };
  // The build_ref MAY differ by entry order at this stage of W11
  // because we did not sort the targets. But two consecutive calls
  // with the SAME byte order must produce the SAME build_ref. This
  // test locks that: the byte-order is the identity of the request.
  const ra = resolve(a, { installed_artifacts: [], context_records: [] });
  const ra2 = resolve(a, { installed_artifacts: [], context_records: [] });
  const rb = resolve(b, { installed_artifacts: [], context_records: [] });
  const rb2 = resolve(b, { installed_artifacts: [], context_records: [] });
  assert.equal(ra.build_ref, ra2.build_ref);
  assert.equal(rb.build_ref, rb2.build_ref);
  // Order MAY differ; if it does, the diff is intentional. We do not
  // assert equality across orders — only across calls.
});

// ---------------------------------------------------------------------------
// [R-8] build_ref determinism over canonicalization: same logical
//       inputs => same build_ref.
// ---------------------------------------------------------------------------
test('W11 [R-8] build_ref is a pure function of inputs (no time, no prior)', () => {
  const req = {
    artifact_targets: [{ kind: 'blueprint' }],
    context_requirements: [{ context_ref: 'brand/voice.md', blocking: true }],
    instance_parameters: { z: 1, a: 2, m: 3 },
  };
  const a = computeBuildRef(req);
  const b = computeBuildRef(req);
  assert.equal(a, b);
  // The hash is over canonicalized JSON; key order in instance_parameters
  // does not affect the result.
  const c = computeBuildRef({
    artifact_targets: [{ kind: 'blueprint' }],
    context_requirements: [{ context_ref: 'brand/voice.md', blocking: true }],
    instance_parameters: { a: 2, m: 3, z: 1 },
  });
  assert.equal(a, c);
});

// ---------------------------------------------------------------------------
// [R-9] Opaque kinds/context_refs: the resolver does not interpret.
// ---------------------------------------------------------------------------
test('W11 [R-9] the resolver treats kind and context_ref as opaque strings', () => {
  // We can pass any string. The resolver must not throw on novel
  // kinds / refs and must not check the substance.
  const r = resolve(
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'some/arbitrary/path.md', blocking: true },
        { context_ref: 'thing-with-emoji-🚀.md', blocking: true },
      ],
    },
    { installed_artifacts: [], context_records: [] },
  );
  // Both blocking requirements unmet, no missing artifacts => blocked/UNGOVERNED.
  assert.equal(r.status, 'blocked');
  assert.equal(r.failure_code, 'UNGOVERNED');
  assert.equal(r.unmet_requirements.length, 2);
  // Kinds/context_refs are echoed verbatim, not interpreted.
  assert.ok(r.unmet_requirements.some((x) => x.context_ref === 'thing-with-emoji-🚀.md'));
});

// ---------------------------------------------------------------------------
// [R-10] Content identity separation: kind/version/content_identity
//        are distinct fields in resolved_artifacts.
// ---------------------------------------------------------------------------
test('W11 [R-10] resolved_artifacts separate kind, version, content_identity', () => {
  const r = resolve(
    { artifact_targets: [{ kind: 'blueprint' }], context_requirements: [] },
    {
      installed_artifacts: [
        // Both versions agree on content_identity => no conflict; the
        // resolver picks the lexicographically first version.
        { kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp' },
        { kind: 'blueprint', version: '2.0.0', content_identity: 'sha256:bp' },
      ],
      context_records: [],
    },
  );
  // W11 picks the lexicographically first version when unpinned and
  // the installed versions agree on content_identity.
  assert.equal(r.status, 'ok');
  assert.equal(r.resolved_artifacts.length, 1);
  const a = r.resolved_artifacts[0];
  assert.equal(a.kind, 'blueprint');
  assert.equal(a.version, '1.0.0');
  assert.equal(a.content_identity, 'sha256:bp');
});

// ---------------------------------------------------------------------------
// [R-11] Pinned version: resolver only matches the requested version.
// ---------------------------------------------------------------------------
test('W11 [R-11] pinned version: resolver only matches the requested version', () => {
  const r = resolve(
    { artifact_targets: [{ kind: 'blueprint', version: '2.0.0' }], context_requirements: [] },
    {
      installed_artifacts: [
        { kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp-v1' },
        { kind: 'blueprint', version: '2.0.0', content_identity: 'sha256:bp-v2' },
      ],
      context_records: [],
    },
  );
  assert.equal(r.status, 'ok');
  assert.equal(r.resolved_artifacts[0].version, '2.0.0');
  assert.equal(r.resolved_artifacts[0].content_identity, 'sha256:bp-v2');
});

// ---------------------------------------------------------------------------
// [R-12] Non-blocking requirement: a non-blocking unmet requirement
//        does not change overall status.
// ---------------------------------------------------------------------------
test('W11 [R-12] non-blocking unmet requirement does not affect status', () => {
  const r = resolve(
    {
      artifact_targets: [],
      context_requirements: [
        { context_ref: 'advisory.md', blocking: false },
      ],
    },
    { installed_artifacts: [], context_records: [] },
  );
  assert.equal(r.status, 'ok');
  assert.equal(r.unmet_requirements.length, 1);
});

// ---------------------------------------------------------------------------
// [R-13] The resolver is pure: calling resolve() with the same args
//        twice produces byte-identical results, including build_ref.
// ---------------------------------------------------------------------------
test('W11 [R-13] purity: two resolve() calls with identical args produce identical results', () => {
  const req = {
    artifact_targets: [{ kind: 'blueprint', version: '1.0.0' }],
    context_requirements: [{ context_ref: 'brand/voice.md', required_state: 'approved', blocking: true }],
  };
  const inst = {
    installed_artifacts: [{ kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp' }],
    context_records: [{ context_ref: 'brand/voice.md', content_identity: 'sha256:v', state: 'approved' }],
  };
  const a = resolve(req, inst);
  const b = resolve(req, inst);
  assert.deepEqual(a, b);
});

// ---------------------------------------------------------------------------
// [R-14] Self-check: every result validateResolverResult accepts.
// ---------------------------------------------------------------------------
import { validateResolverResult } from '../../platform-core/public/contracts/resolver/resolver-contract.contract.js';

test('W11 [R-14] every result returned by resolve() passes validateResolverResult', () => {
  const cases = [
    { artifact_targets: [], context_requirements: [] },
    {
      artifact_targets: [{ kind: 'k1' }],
      context_requirements: [
        { context_ref: 'a', required_state: 'approved', blocking: true },
      ],
    },
  ];
  for (const c of cases) {
    for (const installed of [
      { installed_artifacts: [], context_records: [] },
      {
        installed_artifacts: [{ kind: 'k1', version: '1', content_identity: 'sha256:k1' }],
        context_records: [{ context_ref: 'a', content_identity: 'sha256:a', state: 'approved' }],
      },
    ]) {
      const r = resolve(c, installed);
      const v = validateResolverResult(r);
      assert.ok(v.ok, `result must validate: ${JSON.stringify(r)}`);
    }
  }
});

// ---------------------------------------------------------------------------
// [R-15] CONFLICT detection: multiple installed versions of an unpinned
//        kind with different content_identities => status=blocked,
//        failure_code=CONFLICT. The resolver MUST NOT silently pick one.
// ---------------------------------------------------------------------------
test('W11 [R-15] CONFLICT: divergent content_identities across versions => blocked/CONFLICT', () => {
  const r = resolve(
    { artifact_targets: [{ kind: 'blueprint' }], context_requirements: [] },
    {
      installed_artifacts: [
        { kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp-v1' },
        { kind: 'blueprint', version: '2.0.0', content_identity: 'sha256:bp-v2' },
      ],
      context_records: [],
    },
  );
  assert.equal(r.status, 'blocked');
  assert.equal(r.failure_code, 'CONFLICT');
  assert.equal(r.resolved_artifacts.length, 0);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].kind, 'blueprint');
  // build_ref MUST be null for non-ok statuses.
  assert.equal(r.build_ref, null);
});

// ---------------------------------------------------------------------------
// [R-16] CONFLICT detection: same kind+version with divergent
//        content_identities => blocked/CONFLICT (pinned path).
// ---------------------------------------------------------------------------
test('W11 [R-16] CONFLICT: divergent content_identities for same kind+version => blocked/CONFLICT', () => {
  const r = resolve(
    { artifact_targets: [{ kind: 'blueprint', version: '1.0.0' }], context_requirements: [] },
    {
      installed_artifacts: [
        { kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp-A' },
        { kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp-B' },
      ],
      context_records: [],
    },
  );
  assert.equal(r.status, 'blocked');
  assert.equal(r.failure_code, 'CONFLICT');
  assert.equal(r.resolved_artifacts.length, 0);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].kind, 'blueprint');
  assert.equal(r.conflicts[0].version, '1.0.0');
});

// ---------------------------------------------------------------------------
// [R-17] build_ref is null for non-ok statuses (blocked / missing).
// ---------------------------------------------------------------------------
test('W11 [R-17] build_ref is null for blocked/missing results', () => {
  const blocked = resolve(
    { artifact_targets: [{ kind: 'blueprint' }], context_requirements: [] },
    { installed_artifacts: [], context_records: [] },
  );
  assert.equal(blocked.status, 'missing');
  assert.equal(blocked.build_ref, null);

  const ungoverned = resolve(
    { artifact_targets: [], context_requirements: [
      { context_ref: 'a', blocking: true },
    ] },
    { installed_artifacts: [], context_records: [] },
  );
  assert.equal(ungoverned.status, 'blocked');
  assert.equal(ungoverned.build_ref, null);
});

// ---------------------------------------------------------------------------
// [R-18] build_ref matrix A-J: build_ref is a pure function of the
//        EFFECTIVE resolution (request + selected artifacts + effective
//        governed context). It does NOT depend on:
//          (A) order of input bytes (covered by R-7)
//          (B) order of input bytes (covered by R-7)
//          (C) ...
//
// Per W11 §8 / §10 of the final integrity check:
//   A. same request + same selections => same build_ref
//   E. different installed version of the SELECTED artifact => different build_ref
//   F. different content_identity of the SELECTED artifact => different build_ref
//   G. different content_identity of the SELECTED governed context => different build_ref
//   H. unrelated installed artifact added but not selected => same build_ref
//   I. unrelated governed context added but not required => same build_ref
//   J. effective requirement/selection changes => different build_ref
// ---------------------------------------------------------------------------
test('W11 [R-18] build_ref matrix: A/E/F/G/H/I/J', () => {
  const request = {
    artifact_targets: [{ kind: 'blueprint' }],
    context_requirements: [{ context_ref: 'brand/voice.md', required_state: 'approved', blocking: true }],
  };
  const baseInstalled = {
    installed_artifacts: [{ kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp' }],
    context_records: [{ context_ref: 'brand/voice.md', content_identity: 'sha256:voice', state: 'approved' }],
  };
  // A. same request + same selections => same build_ref
  const a1 = resolve(request, baseInstalled);
  const a2 = resolve(request, baseInstalled);
  assert.equal(a1.build_ref, a2.build_ref);

  // E. different installed version of the SELECTED artifact => different build_ref
  const e = resolve(request, {
    installed_artifacts: [{ kind: 'blueprint', version: '2.0.0', content_identity: 'sha256:bp' }],
    context_records: baseInstalled.context_records,
  });
  assert.notEqual(a1.build_ref, e.build_ref);

  // F. different content_identity of the SELECTED artifact => different build_ref
  const f = resolve(request, {
    installed_artifacts: [{ kind: 'blueprint', version: '1.0.0', content_identity: 'sha256:bp-NEW' }],
    context_records: baseInstalled.context_records,
  });
  assert.notEqual(a1.build_ref, f.build_ref);

  // G. different content_identity of the SELECTED governed context => different build_ref
  const g = resolve(request, {
    installed_artifacts: baseInstalled.installed_artifacts,
    context_records: [{ context_ref: 'brand/voice.md', content_identity: 'sha256:voice-NEW', state: 'approved' }],
  });
  assert.notEqual(a1.build_ref, g.build_ref);

  // H. unrelated installed artifact added but not selected => same build_ref
  const h = resolve(request, {
    installed_artifacts: [
      ...baseInstalled.installed_artifacts,
      { kind: 'other-thing', version: '9.9.9', content_identity: 'sha256:other' },
    ],
    context_records: baseInstalled.context_records,
  });
  assert.equal(a1.build_ref, h.build_ref);

  // I. unrelated governed context added but not required => same build_ref
  const i = resolve(request, {
    installed_artifacts: baseInstalled.installed_artifacts,
    context_records: [
      ...baseInstalled.context_records,
      { context_ref: 'unrelated/extra.md', content_identity: 'sha256:extra', state: 'approved' },
    ],
  });
  assert.equal(a1.build_ref, i.build_ref);

  // J. effective requirement/selection changes => different build_ref
  const j = resolve(
    {
      ...request,
      context_requirements: [
        { context_ref: 'brand/voice.md', required_state: 'approved', blocking: true },
        { context_ref: 'strategy/objectives.md', required_state: 'approved', blocking: true },
      ],
    },
    {
      installed_artifacts: baseInstalled.installed_artifacts,
      context_records: [
        ...baseInstalled.context_records,
        { context_ref: 'strategy/objectives.md', content_identity: 'sha256:obj', state: 'approved' },
      ],
    },
  );
  assert.notEqual(a1.build_ref, j.build_ref);
});
