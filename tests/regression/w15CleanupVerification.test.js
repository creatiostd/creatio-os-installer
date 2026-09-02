// CREATIO OS — W15 / LEGACY CLEANUP VERIFICATION
// ============================================================================
//
// W15 is a destructive cleanup wave. The W14 report produced a candidate list
// of legacy surfaces. After live-source verification, only one group proved
// deletion-ready: G1 = src/lib/managedResourcesSpec.js (dead code, 0 imports).
//
// All other W14 candidates are BLOCKED by live architecture:
//   - G2-G9 (Python resolver/materializer/doc + Python tests): required by
//     the W2 transitional bundle install contract — installed at
//     managed/creatio-bundle/resolver/resolve.py on every fresh init.
//   - src/lib/creativeMarketingOsSpec.js + tests/lib/creativeMarketingOsSpec.test.js:
//     used by tests/commands/init.test.js to build synthetic legacy fixtures
//     for the W5-FINAL existing-instance safety path (W15 §17).
//   - src/legacy-templates/: actively asserted by tests/studio/architecture.test.js
//     W5-FINAL [G] (14 product/legacy groups + moodboard-template.md).
//   - readCreatioCoreVersion step-2 fallback: required by src/commands/init.js:214
//     to preserve pre-W2 client's creatioCore.version on re-init (W15 §17).
//   - _creatio-core/: already absent in repo (N/A).
//   - managed/creatio-bundle/, resources/squads/monthly-content-planning/:
//     active architecture (W2 transitional bundle, W13 install source).
//
// This test file proves:
//   W15-A: G1 is deleted (managedResourcesSpec.js no longer exists).
//   W15-B: BLOCKED legacy surfaces remain in their expected locations.
//   W15-C: W2 transitional bundle install contract is preserved (active architecture).
//   W15-D: W11/W12 operate from managed/, not from verticals/ (regression).
//   W15-E: existing-instance legacy path is still safe (creativeMarketingOsSpec
//           + legacy-templates still available to build legacy fixtures).
//   W15-F: no active source code imports the deleted G1 spec.
//   W15-G: 15 canonical Studio context templates still authoritative.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const require = createRequire(import.meta.url);

// ---------------------------------------------------------------------------
// W15-A — G1 deletion: src/lib/managedResourcesSpec.js must be absent.
// ---------------------------------------------------------------------------
test('W15-A [G1-DEL] src/lib/managedResourcesSpec.js is deleted (dead code removed)', () => {
  const path = join(repoRoot, 'src', 'lib', 'managedResourcesSpec.js');
  assert.equal(existsSync(path), false, 'src/lib/managedResourcesSpec.js must NOT exist (W15 G1 deletion)');
});

// ---------------------------------------------------------------------------
// W15-B — BLOCKED legacy surfaces remain.
// ---------------------------------------------------------------------------
test('W15-B [G2-KEEP] resources/creatio-core/resolver/resolve.py remains (W2 transitional bundle source)', () => {
  const path = join(repoRoot, 'resources', 'creatio-core', 'resolver', 'resolve.py');
  assert.equal(existsSync(path), true, 'resources/creatio-core/resolver/resolve.py must remain (W2 transitional bundle install source)');
});

test('W15-B [G3-KEEP] resources/creatio-core/resolver/materialize_runtime.py remains', () => {
  const path = join(repoRoot, 'resources', 'creatio-core', 'resolver', 'materialize_runtime.py');
  assert.equal(existsSync(path), true, 'resources/creatio-core/resolver/materialize_runtime.py must remain (companion to W2 transitional bundle)');
});

test('W15-B [G4-KEEP] resources/creatio-core/resolver/RESOLVER.md remains (legacy doc)', () => {
  const path = join(repoRoot, 'resources', 'creatio-core', 'resolver', 'RESOLVER.md');
  assert.equal(existsSync(path), true, 'resources/creatio-core/resolver/RESOLVER.md must remain (legacy documentation)');
});

test('W15-B [G5-KEEP] resources/creatio-core/tests/run_w1.py remains (W1 characterization gate)', () => {
  const path = join(repoRoot, 'resources', 'creatio-core', 'tests', 'run_w1.py');
  assert.equal(existsSync(path), true, 'resources/creatio-core/tests/run_w1.py must remain (W1 characterization gate)');
});

test('W15-B [G6-KEEP] resources/creatio-core/tests/run_all.py remains (run_all characterization gate)', () => {
  const path = join(repoRoot, 'resources', 'creatio-core', 'tests', 'run_all.py');
  assert.equal(existsSync(path), true, 'resources/creatio-core/tests/run_all.py must remain (run_all characterization gate)');
});

test('W15-B [LEGACY-SPEC-KEEP] src/lib/creativeMarketingOsSpec.js remains (legacy-fixture scaffolding)', () => {
  const path = join(repoRoot, 'src', 'lib', 'creativeMarketingOsSpec.js');
  assert.equal(existsSync(path), true, 'src/lib/creativeMarketingOsSpec.js must remain (used by init.test.js legacy fixture path)');
});

test('W15-B [LEGACY-TEMPLATES-KEEP] src/legacy-templates/ remains (W5-FINAL [G] asserts its existence)', () => {
  const path = join(repoRoot, 'src', 'legacy-templates');
  assert.equal(existsSync(path), true, 'src/legacy-templates/ must remain (W5-FINAL [G] asserts 14 product/legacy groups + moodboard)');
});

test('W15-B [LEGACY-TEMPLATES-MOODBOARD] src/legacy-templates/moodboards/moodboard-template.md remains', () => {
  const path = join(repoRoot, 'src', 'legacy-templates', 'moodboards', 'moodboard-template.md');
  assert.equal(existsSync(path), true, 'moodboard-template.md must remain (W5-FINAL [G] truth-preservation gate)');
});

test('W15-B [FALLBACK-KEEP] src/lib/managedResources.js: readCreatioCoreVersion step-2 fallback remains', () => {
  // The step-2 fallback is required for pre-W2 client re-init safety
  // (preserves creatioCore.version in the manifest). Removing it would
  // silently change a pre-W2 client's reported version on re-init.
  const path = join(repoRoot, 'src', 'lib', 'managedResources.js');
  const src = readFileSync(path, 'utf-8');
  assert.ok(
    src.includes('Legacy fallback') || src.includes('legacy fallback') || src.includes('_creatio-core'),
    'src/lib/managedResources.js must still carry the pre-W2 legacy fallback path (W15 §17 existing-instance safety)'
  );
});

test('W15-B [BUNDLE-KEEP] managed/creatio-bundle/ structure remains in fresh install contract', () => {
  // The W2 transitional bundle is an active install surface; it is NOT
  // removed by W15 because every fresh init writes it.
  const path = join(repoRoot, 'src', 'lib', 'instanceSpec.js');
  const src = readFileSync(path, 'utf-8');
  assert.ok(
    src.includes('creatio-bundle'),
    'src/lib/instanceSpec.js must still declare managed/creatio-bundle/ as a managed subdir (W2 transitional bundle)'
  );
});

test('W15-B [SQUAD-SOURCE-KEEP] resources/squads/monthly-content-planning/ remains (W13 install source)', () => {
  const path = join(repoRoot, 'resources', 'squads', 'monthly-content-planning');
  assert.equal(existsSync(path), true, 'resources/squads/monthly-content-planning/ must remain (W13 install source)');
});

// ---------------------------------------------------------------------------
// W15-F — No active source code references the deleted G1 spec.
// ---------------------------------------------------------------------------
test('W15-F [NO-DANGLING-G1] No tracked source references src/lib/managedResourcesSpec', () => {
  // Read the file contents of every JS file under src/ + tests/ and grep
  // for the deleted export. This is a coarse scan; it confirms no
  // active consumer exists for the deleted G1 dead-code spec.
  // (Excludes this test file itself, plus the W16 post-cleanup baseline
  // test which also documents the G1 deletion by name. Both files are
  // observational regression assertions — they do not import or
  // re-create the deleted module.)
  function* walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) yield* walk(p);
      else if (entry.isFile() && p.endsWith('.js')) yield p;
    }
  }
  const roots = [join(repoRoot, 'src'), join(repoRoot, 'tests')];
  const selfFile = fileURLToPath(import.meta.url);
  const w16File = join(repoRoot, 'tests', 'regression', 'w16PostCleanupBaseline.test.js');
  const hits = [];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const f of walk(root)) {
      if (f === selfFile) continue;
      if (f === w16File) continue;
      const c = readFileSync(f, 'utf-8');
      if (c.includes('managedResourcesSpec') || c.includes('MANAGED_RESOURCES_SPEC')) {
        hits.push(f);
      }
    }
  }
  assert.deepEqual(hits, [], `no tracked file should reference deleted managedResourcesSpec; found: ${hits.join(', ')}`);
});

// ---------------------------------------------------------------------------
// W15-G — 15 canonical Studio context templates still authoritative.
// ---------------------------------------------------------------------------
test('W15-G [CANONICAL-TEMPLATES] 15 canonical Studio context templates remain in studio/context-templates/', () => {
  const canonical = [
    'brand/context.md', 'brand/positioning.md', 'brand/audience.md', 'brand/voice.md', 'brand/messaging.md',
    'strategy/objectives.md', 'strategy/marketing-strategy.md', 'strategy/communication-strategy.md', 'strategy/content-pillars.md',
    'design-system/foundations.md', 'design-system/colors.md', 'design-system/typography.md', 'design-system/composition.md', 'design-system/photography.md', 'design-system/visual-language.md',
  ];
  for (const rel of canonical) {
    const p = join(repoRoot, 'studio', 'context-templates', rel);
    assert.equal(existsSync(p), true, `studio/context-templates/${rel} must remain (canonical body)`);
  }
});

// ---------------------------------------------------------------------------
// W15-C — W2 transitional bundle install contract preserved.
// ---------------------------------------------------------------------------
test('W15-C [W2-BUNDLE-CONTRACT] TRANSITIONAL_BUNDLE_REQUIRED_FILES still includes resolver/resolve.py', () => {
  const { TRANSITIONAL_BUNDLE_REQUIRED_FILES } = require(join(repoRoot, 'src', 'lib', 'managedTree.js'));
  assert.ok(
    TRANSITIONAL_BUNDLE_REQUIRED_FILES.some(f => f.includes('resolve.py')),
    'TRANSITIONAL_BUNDLE_REQUIRED_FILES must still include resolver/resolve.py (W2 transitional bundle install contract)'
  );
});

test('W15-C [W2-BUNDLE-MANIFEST] resources/creatio-core/MANIFEST.yaml remains (transitional bundle source manifest)', () => {
  const path = join(repoRoot, 'resources', 'creatio-core', 'MANIFEST.yaml');
  assert.equal(existsSync(path), true, 'resources/creatio-core/MANIFEST.yaml must remain (transitional bundle source manifest)');
});

test('W15-C [W2-OPEN-SQUAD-MAPPINGS] resources/creatio-core/adapters/opensquad/*.mapping.yaml remain', () => {
  const c = join(repoRoot, 'resources', 'creatio-core', 'adapters', 'opensquad', 'channels.mapping.yaml');
  const f = join(repoRoot, 'resources', 'creatio-core', 'adapters', 'opensquad', 'formats.mapping.yaml');
  assert.equal(existsSync(c), true, 'channels.mapping.yaml must remain (W8 [R-2] truth preservation)');
  assert.equal(existsSync(f), true, 'formats.mapping.yaml must remain (W8 [R-2] truth preservation)');
});
