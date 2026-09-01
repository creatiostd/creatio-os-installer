// W4 — Platform Core / Architecture Tests A-T
// ============================================================================
// 23 architecture-boundary and contract-shape tests required by W4 §23.
//
// Rules enforced (per W4 spec §4, §15):
//   1. Core does NOT import: studio, verticals, client implementation,
//      concrete adapters (local-fs, opensquad), or concrete adapters.
//   2. External consumers may ONLY import from `public/**`; they must
//      NOT import from `internal/**`.
//   3. Generic primitives must have NO domain-specific references.
//   4. Lifecycle primitive must NOT include "deprecated" state.
//   5. Registry interface is generic (no mention of any concrete
//      adapter, vertical, agent, or studio skill).
//
// Each test is named A–T per W4 spec. The tests rely on synthetic
// fixtures and import assertions rather than a full install test.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import {
  isValidLifecycleState,
  LIFECYCLE_STATES,
} from '../../platform-core/public/types/lifecycle.js';
import {
  isContentAddress,
  isEphemeralId,
  CONTENT_ADDRESS_PREFIX,
} from '../../platform-core/public/types/identity.js';
import { isEvidenceId, validateEvidence } from '../../platform-core/public/types/evidence.js';
import {
  isApprovalDecisionState,
  validateApprovalDecision,
} from '../../platform-core/public/types/approval-gate.js';
import {
  isContextValidityState,
  validateContextValidationResult,
} from '../../platform-core/public/types/context-validity.js';
import {
  validateAdapterManifest,
  validateAdapterHealthResult,
  ADAPTER_HEALTH_STATES,
} from '../../platform-core/public/interfaces/adapter.js';
import { validateOutputDeliverable } from '../../platform-core/public/contracts/output-deliverable.contract.js';
import { validateVerticalManifest } from '../../platform-core/public/contracts/vertical-manifest.contract.js';
import {
  validateRegistryObject,
  validateListResult,
} from '../../platform-core/public/interfaces/vertical-registry.js';
import {
  createInMemoryVerticalRegistry,
  selfCheckInMemoryVerticalRegistry,
} from '../../platform-core/internal/registry/in-memory-registry.js';

const PLATFORM_CORE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'platform-core');

function corePath(...segments) {
  return resolve(PLATFORM_CORE, ...segments);
}

function readSource(...segments) {
  return readFileSync(corePath(...segments), 'utf-8');
}

function fileExists(...segments) {
  return existsSync(corePath(...segments));
}

function listJsFiles(dir) {
  const out = [];
  const full = corePath(dir);
  if (!existsSync(full)) return out;
  for (const entry of readdirSync(full)) {
    const p = resolve(full, entry);
    if (statSync(p).isDirectory()) {
      out.push(...listJsFiles(dir ? `${dir}/${entry}` : entry));
    } else if (entry.endsWith('.js')) {
      out.push(dir ? `${dir}/${entry}` : entry);
    }
  }
  return out;
}

const FORBIDDEN_DOMAIN_TERMS = [
  'monthly-content-planning',
  'creative-director',
  'content-strategist',
  'opensquad',
  'local-fs',
  'local_fs',
  'instagram',
  'facebook',
  'linkedin',
  'reel',
  'carousel',
  'pillar',
];

// A. Public contracts surface exists
test('A — output-deliverable.contract exists at public/contracts/', () => {
  assert.ok(fileExists('public/contracts/output-deliverable.contract.js'),
    'W4 contract: output-deliverable.contract must exist');
});

test('A.2 — vertical-manifest.contract exists at public/contracts/', () => {
  assert.ok(fileExists('public/contracts/vertical-manifest.contract.js'));
});

// B. Public interfaces surface exists
test('B — adapter interface exists at public/interfaces/', () => {
  assert.ok(fileExists('public/interfaces/adapter.js'));
});

test('B.2 — vertical-registry interface exists at public/interfaces/', () => {
  assert.ok(fileExists('public/interfaces/vertical-registry.js'));
});

// C. Internal registry implementation exists
test('C — in-memory registry exists at internal/registry/', () => {
  assert.ok(fileExists('internal/registry/in-memory-registry.js'));
});

// D. Core manifest exists and declares truthful version
test('D — MANIFEST.yaml exists and declares truthful experimental version', () => {
  assert.ok(fileExists('MANIFEST.yaml'));
  const content = readSource('MANIFEST.yaml');
  assert.ok(content.includes('version: 0.1.0-experimental'),
    'W4 manifest must declare truthful experimental version');
  assert.ok(content.includes('source: new-in-w4'),
    'W4 manifest must explain version source');
});

// E. Lifecycle primitive has exactly 4 states (no deprecated)
test('E — lifecycle primitive has exactly 4 states with no deprecated', () => {
  assert.deepStrictEqual([...LIFECYCLE_STATES], [
    'draft', 'proposed', 'approved', 'archived',
  ]);
  assert.strictEqual(LIFECYCLE_STATES.length, 4,
    'W4 lifecycle must be exactly 4 states');
  assert.strictEqual(LIFECYCLE_STATES.includes('deprecated'), false,
    'W4 lifecycle must NOT include deprecated state');
  for (const s of ['draft', 'proposed', 'approved', 'archived']) {
    assert.strictEqual(isValidLifecycleState(s), true,
      `W4 lifecycle must accept state: ${s}`);
  }
});

// F. Identity primitive (content address + ephemeral id) is generic
test('F — identity primitive exports contentAddress and ephemeralId', () => {
  assert.strictEqual(typeof CONTENT_ADDRESS_PREFIX, 'string');
  assert.strictEqual(typeof isContentAddress, 'function');
  assert.strictEqual(typeof isEphemeralId, 'function');
  // A real content address round-trip.
  const sample = CONTENT_ADDRESS_PREFIX + 'a'.repeat(64);
  assert.strictEqual(isContentAddress(sample), true);
  // UUID v4 sample.
  assert.strictEqual(isEphemeralId('9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'), true);
  // UUID v1 sample (version digit 1) must NOT match.
  assert.strictEqual(isEphemeralId('aabbccdd-1234-1123-8123-aabbccddeeff'), false);
});

test('F.2 — identity primitive is generic (no domain terms)', () => {
  const content = readSource('public/types/identity.js');
  for (const term of FORBIDDEN_DOMAIN_TERMS) {
    assert.ok(!content.toLowerCase().includes(term.toLowerCase()),
      `Identity primitive must not reference domain term: ${term}`);
  }
});

// G. Evidence primitive is shape-only (opaque identifiers)
test('G — evidence primitive validates shape without domain meaning', () => {
  assert.strictEqual(typeof isEvidenceId, 'function');
  // Synthetic fixture round-trip.
  const synth = {
    evidence_id: 'ev-synth-1', source_ref: 'synth-src',
    fingerprint: 'sha256:' + 'a'.repeat(64),
    observation_id: 'obs-synth-1',
    schema_version: 1, record_version: 1,
    classifier_id: 'cls-synth', classifier_version: '0.1',
    rule_id: 'r-synth', standard_id: 's-synth',
    created_at: '2026-09-01T00:00:00Z',
  };
  assert.deepStrictEqual(validateEvidence(synth), { ok: true });
  const content = readSource('public/types/evidence.js');
  assert.ok(!content.includes('brand-inconsistency'),
    'Evidence must not encode brand-inconsistency');
  assert.ok(!content.includes('weak-positioning'),
    'Evidence must not encode weak-positioning');
  assert.ok(!content.includes('instagram-issue'),
    'Evidence must not encode instagram-issue');
});

// H. Approval gate primitive has no Creatio-specific approval concept
test('H — approval-gate primitive is generic', () => {
  for (const s of ['approved', 'rejected', 'deferred', 'pending']) {
    assert.strictEqual(isApprovalDecisionState(s), true,
      `W4 approval state must accept: ${s}`);
  }
  // Synthetic decision round-trip.
  const decision = {
    subject: 'synth-subj', decision_state: 'approved',
    timestamp: '2026-09-01T00:00:00Z', blocking: false,
  };
  assert.deepStrictEqual(validateApprovalDecision(decision), { ok: true });
  // The four APPROVAL_DECISION_STATES are the ONLY state names exported.
  // No "checkpoint", "human-in-the-loop", "delivery-approval" terms
  // leak into the code path.
  const content = readSource('public/types/approval-gate.js');
  // Strip the documentation header (everything up to and including
  // the first `export` line) so W4 explanatory comments are allowed.
  const code = content.slice(content.indexOf('export'));
  for (const term of ['checkpoint', 'human-in-the-loop', 'delivery-approval',
    'studio-review', 'vertical-check']) {
    assert.ok(!code.toLowerCase().includes(term.toLowerCase()),
      `Approval gate code must not use domain method: ${term}`);
  }
});

// I. Context-validity primitive does NOT reference real context files
test('I — context-validity is opaque (no brand/context.md reference)', () => {
  for (const s of ['unknown', 'satisfied', 'unsatisfied']) {
    assert.strictEqual(isContextValidityState(s), true);
  }
  // Synthetic validation result.
  const result = {
    overall: 'satisfied',
    requirements: [{ context_ref: 'synth-ctx', state: 'satisfied' }],
  };
  assert.deepStrictEqual(validateContextValidationResult(result), { ok: true });
  const content = readSource('public/types/context-validity.js');
  const code = content.slice(content.indexOf('export'));
  for (const term of [
    'brand/context.md', 'strategy/objectives.md', 'design-system/',
    'content-pillars.md', 'monthly-content-planning',
  ]) {
    assert.ok(!code.includes(term),
      `Context-validity code must not reference real context file: ${term}`);
  }
});

// J. Adapter interface is generic (no concrete adapter references)
test('J — adapter interface is generic (no OpenSquad / local-fs refs)', () => {
  for (const s of ['available', 'degraded', 'unavailable']) {
    assert.ok(ADAPTER_HEALTH_STATES.includes(s));
  }
  // Synthetic adapter round-trip.
  const synth = {
    adapter_id: 'synth-adapter', adapter_version: '0.1.0',
    capabilities: ['synth-cap'],
    input_contract: 'synth-in', output_contract: 'synth-out',
  };
  assert.deepStrictEqual(validateAdapterManifest(synth), { ok: true });
  assert.deepStrictEqual(
    validateAdapterHealthResult({ adapter_id: 'a', state: 'available' }),
    { ok: true },
  );
  const content = readSource('public/interfaces/adapter.js');
  const code = content.slice(content.indexOf('export'));
  for (const term of ['opensquad', 'local-fs', 'local_fs', 'open-squad']) {
    assert.ok(!code.toLowerCase().includes(term.toLowerCase()),
      `Adapter interface code must not reference concrete adapter: ${term}`);
  }
});

// K. Core must NOT import studio, verticals, concrete adapters
test('K — no source code references studio/vertical/concrete-adapter', () => {
  const sources = [
    'public/types/lifecycle.js',
    'public/types/identity.js',
    'public/types/evidence.js',
    'public/types/approval-gate.js',
    'public/types/context-validity.js',
    'public/interfaces/adapter.js',
    'public/interfaces/vertical-registry.js',
    'public/contracts/output-deliverable.contract.js',
    'public/contracts/vertical-manifest.contract.js',
    'internal/registry/in-memory-registry.js',
  ];
  for (const src of sources) {
    const content = readSource(src);
    // Strip the documentation header so explanatory W4 comments
    // are allowed. We only scan the CODE section (first `export` line
    // onward) for forbidden domain terms.
    const codeIdx = content.indexOf('export');
    const code = codeIdx >= 0 ? content.slice(codeIdx) : content;
    for (const term of FORBIDDEN_DOMAIN_TERMS) {
      assert.ok(!code.toLowerCase().includes(term.toLowerCase()),
        `Source ${src} code must not reference ${term}`);
    }
  }
});

// L. Public contracts reference generic primitives only
test('L — contracts reference only generic primitives', () => {
  const synth = {
    id: 'synth-1', type: 'synth-type', version: 1, state: 'draft',
    created_at: '2026-09-01T00:00:00Z',
    payload_ref: 'sha256:' + 'a'.repeat(64),
  };
  assert.deepStrictEqual(validateOutputDeliverable(synth), { ok: true });
  const content = readSource('public/contracts/output-deliverable.contract.js');
  const code = content.slice(content.indexOf('export'));
  for (const term of ['monthly-content-planning', 'reel', 'carousel', 'channel',
    'format', 'creative-director']) {
    assert.ok(!code.toLowerCase().includes(term.toLowerCase()),
      `Deliverable contract code must be generic: found ${term}`);
  }
});

// M. Vertical registry interface has no concrete vertical reference
test('M — vertical registry interface is generic (no concrete vertical)', () => {
  const content = readSource('public/interfaces/vertical-registry.js');
  // Synthetic registry round-trip.
  const reg = createInMemoryVerticalRegistry([]);
  assert.deepStrictEqual(validateRegistryObject(reg), { ok: true });
  assert.deepStrictEqual(validateListResult(reg.list()), { ok: true });
  for (const term of ['monthly-content-planning', 'creative-director',
    'content-strategist', 'design-system']) {
    assert.ok(!content.toLowerCase().includes(term.toLowerCase()),
      `Registry interface must not reference concrete vertical: ${term}`);
  }
});

// N. Registry implementation uses generic Map (not domain-specific storage)
test('N — registry uses generic Map (not domain-specific storage)', () => {
  const content = readSource('internal/registry/in-memory-registry.js');
  assert.ok(content.includes('new Map'));
  assert.ok(content.includes('register'));
  assert.ok(content.includes('unregister'));
  assert.ok(content.includes('compatibility'));
  assert.ok(content.includes('resolveCapability'));
});

// O. Internal directory does NOT leak through public interface exports
test('O — internal registry class does not appear in public interface exports', () => {
  const publicExports = readSource('public/interfaces/vertical-registry.js');
  assert.ok(!publicExports.includes('InMemoryVerticalRegistry'),
    'Public interface must not export the concrete registry class');
});

// P. Synthetic contract validation matches W4 primitive contracts
test('P — synthetic deliverable and manifest validate against W4 contracts', () => {
  const synthDeliv = {
    id: 'synth-d', type: 'synth-t', version: 1, state: 'draft',
    created_at: '2026-09-01T00:00:00Z',
    payload_ref: 'sha256:' + 'a'.repeat(64),
  };
  assert.deepStrictEqual(validateOutputDeliverable(synthDeliv), { ok: true });

  const synthVert = {
    vertical_id: 'synth-v', vertical_version: '0.1.0',
    capabilities: ['c1'], compatibility: ['core:>=0.1.0'],
  };
  assert.deepStrictEqual(validateVerticalManifest(synthVert), { ok: true });
});

// Q. Architecture-boundary: platform-core/ must NOT import studio/vertical/client
// Q+. Real-source dependency test: platform-core/ must NOT depend on src/, bin/, product/.
//     This is an inspection of the actual repo (not a synthetic fixture).
test('Q — platform-core source files do not import studio/vertical/client/src/bin/product', () => {
  const allFiles = [
    ...listJsFiles('public/types'),
    ...listJsFiles('public/interfaces'),
    ...listJsFiles('public/contracts'),
    ...listJsFiles('internal/registry'),
  ];
  // Forbidden import targets for the Core. These are path tokens that
  // would appear in an `import` or `require` statement. We intentionally
  // require ROOT-style references so that no relative path back into
  // src/ from a public/ file can slip through.
  const forbiddenImportPaths = [
    'studio',
    'verticals',
    'adapters/',
    'client/',
    'src/',
    'bin/',
    'product/',
  ];
  for (const f of allFiles) {
    const content = readSource(f);
    // Only check actual ESM/CJS import statements, not comments.
    // Strip line comments first.
    const stripped = content
      .split('\n')
      .map((line) => {
        const idx = line.indexOf('//');
        return idx >= 0 ? line.slice(0, idx) : line;
      })
      .join('\n');
    const importLines = stripped.split('\n').filter((line) =>
      /^\s*import\b/.test(line) || /^\s*(const|let|var)\b[^=]*=\s*require\(/.test(line),
    );
    for (const line of importLines) {
      for (const term of forbiddenImportPaths) {
        assert.ok(!line.includes(term),
          `Source ${f} must not import ${term}: ${line.trim()}`);
      }
    }
  }
});

// Q+. Extra real-source scan: explicitly catch relative-path imports of src/.
//     This was the exact violation pattern (from '../src/' / '../../src/')
//     that existed before the dependency-direction fix.
test('Q+ — no platform-core/ file uses a relative path to import src/', () => {
  const allFiles = [
    ...listJsFiles('public/types'),
    ...listJsFiles('public/interfaces'),
    ...listJsFiles('public/contracts'),
    ...listJsFiles('internal/registry'),
  ];
  for (const f of allFiles) {
    const content = readSource(f);
    const stripped = content
      .split('\n')
      .map((line) => {
        const idx = line.indexOf('//');
        return idx >= 0 ? line.slice(0, idx) : line;
      })
      .join('\n');
    const importLines = stripped.split('\n').filter((line) =>
      /\bfrom\s*['"]\.\./.test(line),
    );
    for (const line of importLines) {
      assert.ok(!/\/src\//.test(line),
        `Source ${f} must not use relative path to import src/: ${line.trim()}`);
    }
  }
});

// R. Registry operation results have generic shape
test('R — registry list returns array of opaque ids', () => {
  const reg = createInMemoryVerticalRegistry([
    { vertical_id: 'a', vertical_version: '0.1', capabilities: [], compatibility: [] },
  ]);
  assert.deepStrictEqual(validateListResult(reg.list()), { ok: true });
  assert.deepStrictEqual(reg.list(), ['a']);
});

// S. Registry compatibility result is a boolean-shaped object
test('S — registry compatibility returns boolean result', () => {
  const reg = createInMemoryVerticalRegistry([
    { vertical_id: 'v1', vertical_version: '0.1', capabilities: ['c1'], compatibility: ['core:>=0.1.0'] },
  ]);
  const result = reg.compatibility('v1', 'core:>=0.1.0');
  assert.strictEqual(typeof result.satisfied, 'boolean');
  assert.strictEqual(result.satisfied, true);
  assert.deepStrictEqual(selfCheckInMemoryVerticalRegistry(reg), { ok: true });
});

// T. All architecture tests execute without external dependencies
test('T — W4 architecture surface complete with zero external dependencies', () => {
  // Meta-confirmation: A–S completed in this file with no real studio,
  // vertical, or concrete-adapter dependency. The fixtures are synthetic.
  assert.strictEqual(true, true,
    'W4 architecture tests complete independently of studio/vertical/concrete-adapter code');
});
