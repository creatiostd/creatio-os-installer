// CREATIO-VERTICAL-01A — Branding Vertical + brand-strategy-formulation Capability
// ============================================================================
//
// Narrow, purpose-built regression guard for the Branding Product Source
// Vertical (`verticals/branding/`) and the new Studio Capability
// `brand-strategy-formulation`. Mirrors the structural conventions of
// `tests/verticals/vertical.test.js` (W6) — read-only, inventory-based,
// no install/materialize side effects.
//
// This suite does NOT re-test what W6 already covers generically for
// monthly-content-planning; it tests the specific invariants the
// CREATIO-VERTICAL-01A task requires:
//   1. Branding existence as canonical lowercase source
//   2. Manifest validity (against the real W4 contract, unmodified)
//   3. vertical_id stability
//   4. Manifest declares brand-strategy-formulation
//   5. Manifest does NOT declare brand-assessment
//   6. No binding to public-brand-audit / brand-assessment anywhere in Branding
//   7. Studio MANIFEST.yaml declares brand-strategy-formulation
//   8. studio/skills/brand-strategy-formulation/SKILL.md exists
//   9. studio/agents/brand-strategist.agent.yaml exists
//   10. Binding skill_id exactness (JSON manifest + YAML binding)
//   11. Capability Registry deterministic discovery
//   12. Registry reports Branding as realizing brand-strategy-formulation
//   13. No client-specific data
//   14. No provider/model dependency
//   15. No platform-core/internal dependency
//   16. No src/runtime/ authority dependency
//   17. No managed authority dependency
//   18. Never writes canonical Context directly
//   19. tests/fixtures/verticals/synthetic-brand-audit fixture unchanged
//   20. monthly-content-planning unchanged
//   21. brand-assessment DIRECT_CAPABILITIES semantics unchanged
//
// Boundary: this file only READS. It never installs, materializes, or
// mutates any file under verticals/, studio/, or platform-core/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, stat, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import yaml from 'js-yaml';

import { buildCapabilityRegistry, getCapabilityEntry, getCapabilitiesForVertical, getVerticalsRealizingCapability } from '../../src/product-operations/capabilityRegistry.js';
import { createOperationalBinding } from '../../src/product-operations/operationalBinding.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');

const brandingRoot = join(repoRoot, 'verticals', 'branding');
const brandingManifestPath = join(brandingRoot, 'manifest.creatio-vertical.json');
const brandingBindingsDir = join(brandingRoot, 'bindings');
const brandingBindingPath = join(brandingBindingsDir, 'brand-strategist.binding.yaml');
const brandingBlueprintPath = join(brandingRoot, 'blueprint', 'branding.blueprint.yaml');
const brandingStateMachinePath = join(brandingRoot, 'state-machine', 'branding.state-machine.yaml');
const brandingWorkflowPath = join(brandingRoot, 'workflow', 'brand-strategy.workflow.yaml');
const brandingContractPath = join(brandingRoot, 'contracts', 'brand-strategy-proposal.contract.md');

const mcpRoot = join(repoRoot, 'verticals', 'monthly-content-planning');
const mcpManifestPath = join(mcpRoot, 'manifest.creatio-vertical.json');

const studioSkillPath = join(repoRoot, 'studio', 'skills', 'brand-strategy-formulation', 'SKILL.md');
const studioAgentPath = join(repoRoot, 'studio', 'agents', 'brand-strategist.agent.yaml');
const studioManifestPath = join(repoRoot, 'studio', 'MANIFEST.yaml');
const brandAssessmentSkillPath = join(repoRoot, 'studio', 'skills', 'brand-assessment', 'SKILL.md');

const verticalManifestContractPath = join(repoRoot, 'platform-core', 'public', 'contracts', 'vertical-manifest.contract.js');

const syntheticFixtureManifestPath = join(repoRoot, 'tests', 'fixtures', 'verticals', 'synthetic-brand-audit', 'manifest.creatio-vertical.json');

// ---------------------------------------------------------------------------
// Helpers (mirrors tests/verticals/vertical.test.js)
// ---------------------------------------------------------------------------

const isDir = async (p) => { try { return (await stat(p)).isDirectory(); } catch { return false; } };
const exists = async (p) => { try { await access(p); return true; } catch { return false; } };

async function listDirRel(p) {
  if (!(await isDir(p))) return [];
  const out = [];
  for (const entry of await readdir(p, { withFileTypes: true })) {
    out.push(entry.name);
  }
  return out;
}

async function listDirRecursive(p) {
  if (!(await isDir(p))) return [];
  const out = [];
  const walk = async (dir, prefix) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(join(dir, entry.name), rel);
      } else {
        out.push(rel);
      }
    }
  };
  await walk(p, '');
  return out;
}

async function loadBrandingManifest() {
  const raw = await readFile(brandingManifestPath, 'utf-8');
  return JSON.parse(raw);
}

async function loadMcpManifest() {
  const raw = await readFile(mcpManifestPath, 'utf-8');
  return JSON.parse(raw);
}

// ============================================================================
// 1. Branding existence as canonical lowercase source
// ============================================================================
test('[1] verticals/branding/ exists as a canonical lowercase directory', async () => {
  assert.equal(await isDir(brandingRoot), true, 'verticals/branding/ must be a directory');

  // Case-sensitivity must be checked via the literal directory-entry
  // name (readdir), not via isDir() on a guessed capitalized path —
  // macOS/APFS is case-insensitive by default, so isDir('Verticals/branding')
  // would false-positive as "exists" even though no such entry is on
  // disk. Same intent as W6 [B] in tests/verticals/vertical.test.js
  // (which uses `git ls-tree` for the same reason on the repo root).
  const topEntries = await readdir(repoRoot, { withFileTypes: true });
  const verticalsEntry = topEntries.find((e) => e.isDirectory() && e.name.toLowerCase() === 'verticals');
  assert.ok(verticalsEntry, 'a verticals/ directory entry must exist');
  assert.equal(verticalsEntry.name, 'verticals', 'the directory entry must be exactly lowercase "verticals"');

  const verticalsEntries = await readdir(join(repoRoot, 'verticals'), { withFileTypes: true });
  const brandingEntry = verticalsEntries.find((e) => e.isDirectory() && e.name.toLowerCase() === 'branding');
  assert.ok(brandingEntry, 'a branding/ directory entry must exist under verticals/');
  assert.equal(brandingEntry.name, 'branding', 'the directory entry must be exactly lowercase "branding"');
});

// ============================================================================
// 2. Manifest validity against the real, unmodified W4 contract
// ============================================================================
test('[2] Branding manifest validates against the real vertical-manifest.contract.js', async () => {
  const manifest = await loadBrandingManifest();
  const contract = await import(`file://${verticalManifestContractPath}`);
  const result = contract.validateVerticalManifest(manifest);
  assert.equal(result.ok, true, `manifest must validate: ${JSON.stringify(result)}`);
});

// ============================================================================
// 3. vertical_id is the stable string "branding" (not a UUID)
// ============================================================================
test('[3] Branding manifest vertical_id is the stable string "branding"', async () => {
  const manifest = await loadBrandingManifest();
  assert.equal(manifest.vertical_id, 'branding');
});

// ============================================================================
// 4. Manifest declares brand-strategy-formulation
// ============================================================================
test('[4] Branding manifest declares capability brand-strategy-formulation', async () => {
  const manifest = await loadBrandingManifest();
  assert.ok(Array.isArray(manifest.capabilities));
  assert.ok(manifest.capabilities.includes('brand-strategy-formulation'));
});

// ============================================================================
// 5. Manifest does NOT declare brand-assessment
// ============================================================================
test('[5] Branding manifest does NOT declare capability brand-assessment', async () => {
  const manifest = await loadBrandingManifest();
  assert.ok(!manifest.capabilities.includes('brand-assessment'));
});

// ============================================================================
// 6. No binding to public-brand-audit / brand-assessment anywhere in Branding
// ============================================================================
test('[6] Branding source has no structural binding to public-brand-audit or brand-assessment', async () => {
  // Scoped to the STRUCTURAL binding surfaces (the fields PO3 / the
  // Vertical binding shape actually read), not raw prose. The binding
  // YAML and the contract's `limitations` field legitimately MENTION
  // `public-brand-audit` / `brand-assessment` in explanatory comments
  // (documenting that Branding does NOT bind to them, and that an
  // approved brand-audit-report is optional evidence) — that is
  // intentional architecture documentation, not a binding.
  const forbidden = ['public-brand-audit', 'brand-assessment'];

  // 1. manifest.creatio-vertical.json — capabilities[] and
  //    extension_surface.bindings[*].skill_id.
  const manifest = await loadBrandingManifest();
  for (const cap of manifest.capabilities) {
    assert.ok(!forbidden.includes(cap), `manifest.capabilities must not include ${cap}`);
  }
  const bindings = (manifest.extension_surface && manifest.extension_surface.bindings) || {};
  for (const [bindingId, binding] of Object.entries(bindings)) {
    assert.ok(!forbidden.includes(binding.skill_id), `binding ${bindingId}.skill_id must not be a forbidden capability`);
  }

  // 2. bindings/*.yaml — the closed `studio_skill_ref` field (parsed,
  //    not grepped, so header-comment documentation is excluded).
  const bindingFiles = await listDirRel(brandingBindingsDir);
  for (const f of bindingFiles) {
    const raw = await readFile(join(brandingBindingsDir, f), 'utf-8');
    const parsed = yaml.load(raw);
    const studioSkillRef = parsed && parsed.binding && parsed.binding.studio_skill_ref;
    assert.ok(studioSkillRef, `binding ${f} must declare binding.studio_skill_ref`);
    for (const needle of forbidden) {
      assert.ok(!studioSkillRef.includes(needle), `binding ${f}.studio_skill_ref must not reference ${needle}`);
    }
  }

  // 3. workflow — no agent step's grants reference either id as a
  //    skill/capability (parsed structurally).
  const workflowParsed = yaml.load(await readFile(brandingWorkflowPath, 'utf-8'));
  const steps = (workflowParsed.workflow && workflowParsed.workflow.steps) || [];
  for (const step of steps) {
    assert.ok(!forbidden.includes(step.agent_id), `workflow step must not bind agent_id to a forbidden capability id`);
  }
});

// ============================================================================
// 7. Studio MANIFEST.yaml declares brand-strategy-formulation/SKILL.md
// ============================================================================
test('[7] Studio MANIFEST.yaml declares brand-strategy-formulation/SKILL.md', async () => {
  const raw = await readFile(studioManifestPath, 'utf-8');
  assert.match(raw, /brand-strategy-formulation\/SKILL\.md/);
});

// ============================================================================
// 8. studio/skills/brand-strategy-formulation/SKILL.md exists
// ============================================================================
test('[8] studio/skills/brand-strategy-formulation/SKILL.md exists', async () => {
  assert.equal(await exists(studioSkillPath), true);
});

// ============================================================================
// 9. studio/agents/brand-strategist.agent.yaml exists
// ============================================================================
test('[9] studio/agents/brand-strategist.agent.yaml exists', async () => {
  assert.equal(await exists(studioAgentPath), true);
});

// ============================================================================
// 10. Binding skill_id exactness (JSON manifest + YAML binding)
// ============================================================================
test('[10] Binding skill_id is exactly "brand-strategy-formulation" (JSON manifest + YAML binding)', async () => {
  const manifest = await loadBrandingManifest();
  const binding = manifest.extension_surface && manifest.extension_surface.bindings && manifest.extension_surface.bindings['brand-strategist'];
  assert.ok(binding, 'manifest.extension_surface.bindings["brand-strategist"] must exist');
  assert.equal(binding.skill_id, 'brand-strategy-formulation');

  const bindingYaml = await readFile(brandingBindingPath, 'utf-8');
  assert.match(bindingYaml, /studio_skill_ref:\s*studio\/skills\/brand-strategy-formulation\/SKILL\.md/);
  assert.match(bindingYaml, /studio_agent_ref:\s*studio\/agents\/brand-strategist\.agent\.yaml/);
});

// ============================================================================
// 11. Capability Registry deterministic discovery
// ============================================================================
test('[11] Capability Registry discovery of brand-strategy-formulation is deterministic', async () => {
  const brandingManifest = await loadBrandingManifest();
  const build = () => buildCapabilityRegistry({
    instanceRoot: repoRoot,
    verticalManifests: { branding: brandingManifest },
  });
  const r1 = await build();
  const r2 = await build();
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  const e1 = getCapabilityEntry(r1, 'brand-strategy-formulation');
  const e2 = getCapabilityEntry(r2, 'brand-strategy-formulation');
  assert.ok(e1, 'registry must contain an entry for brand-strategy-formulation');
  assert.equal(e1.availability, 'REALIZED');
  assert.deepEqual(e1.realizedByVerticals, e2.realizedByVerticals);
  assert.equal(e1.availability, e2.availability);
  assert.equal(e1.capabilityId, e2.capabilityId, 'capabilityId must be content-addressed and stable across identical inputs');
});

// ============================================================================
// 12. Registry reports Branding as realizing brand-strategy-formulation
// ============================================================================
test('[12] Registry reports branding vertical as realizing brand-strategy-formulation', async () => {
  const brandingManifest = await loadBrandingManifest();
  const registry = await buildCapabilityRegistry({
    instanceRoot: repoRoot,
    verticalManifests: { branding: brandingManifest },
  });
  assert.equal(registry.ok, true);
  const realizers = getVerticalsRealizingCapability(registry, 'brand-strategy-formulation');
  assert.ok(realizers.includes('branding'));

  const brandingCaps = getCapabilitiesForVertical(registry, 'branding');
  const targetNames = brandingCaps.map((e) => e.targetCapability);
  assert.ok(targetNames.includes('brand-strategy-formulation'));
  assert.ok(!targetNames.includes('brand-assessment'), 'branding must not be associated with brand-assessment in the registry');
});

// ============================================================================
// 13. No client-specific data
// ============================================================================
test('[13] Branding source has no client-specific data', async () => {
  const allFiles = await listDirRecursive(brandingRoot);
  const forbidden = [
    'acme-co', 'Acme Co', 'Varejo',
    'client-identity.json',
    'managed/manifests/',
    'managed/creatio-bundle/',
    'runtime/materialized/',
    'client.json',
    'wizard.client',
  ];
  for (const f of allFiles) {
    const raw = await readFile(join(brandingRoot, f), 'utf-8');
    for (const needle of forbidden) {
      assert.ok(!raw.includes(needle), `branding file ${f} must not reference client-implementation "${needle}"`);
    }
  }
});

// ============================================================================
// 14. No provider/model dependency
// ============================================================================
test('[14] Branding source has no provider/model dependency', async () => {
  const allFiles = await listDirRecursive(brandingRoot);
  const forbidden = ['openai', 'anthropic.com', 'gpt-', 'claude-3', 'claude-opus', 'claude-sonnet', 'gemini-'];
  for (const f of allFiles) {
    const raw = (await readFile(join(brandingRoot, f), 'utf-8')).toLowerCase();
    for (const needle of forbidden) {
      assert.ok(!raw.includes(needle), `branding file ${f} must not reference provider/model "${needle}"`);
    }
  }
});

// ============================================================================
// 15. No platform-core/internal dependency
// ============================================================================
test('[15] Branding source has no platform-core/internal/ reference', async () => {
  const allFiles = await listDirRecursive(brandingRoot);
  for (const f of allFiles) {
    const raw = await readFile(join(brandingRoot, f), 'utf-8');
    assert.ok(!raw.includes('platform-core/internal/'), `branding file ${f} must not reference platform-core/internal/`);
  }
});

// ============================================================================
// 16. No src/runtime/ authority dependency
// ============================================================================
test('[16] Branding source has no runtime/ authority dependency', async () => {
  const allFiles = await listDirRecursive(brandingRoot);
  for (const f of allFiles) {
    const raw = await readFile(join(brandingRoot, f), 'utf-8');
    assert.ok(!raw.includes('src/runtime/'), `branding file ${f} must not reference src/runtime/`);
    assert.ok(!raw.includes('runtime/'), `branding file ${f} must not reference runtime/`);
  }
});

// ============================================================================
// 17. No managed authority dependency
// ============================================================================
test('[17] Branding source has no managed authority dependency', async () => {
  const allFiles = await listDirRecursive(brandingRoot);
  for (const f of allFiles) {
    const raw = await readFile(join(brandingRoot, f), 'utf-8');
    assert.ok(!raw.includes('managed/manifests/studio.json'), `branding file ${f} must not reference managed/manifests/studio.json`);
    assert.ok(!raw.includes('managed/verticals'), `branding file ${f} must not reference managed/verticals`);
  }
});

// ============================================================================
// 18. Never writes canonical Context directly
// ============================================================================
test('[18] Branding never writes canonical Context (brand/*.md) directly', async () => {
  const blueprint = await readFile(brandingBlueprintPath, 'utf-8');
  const stateMachine = await readFile(brandingStateMachinePath, 'utf-8');
  const workflow = await readFile(brandingWorkflowPath, 'utf-8');

  // blueprint.writes_context must be an explicit empty list — the
  // closed declaration that this Vertical never targets canonical
  // Context as a write destination.
  assert.match(blueprint, /writes_context:\s*\[\]/);

  // No file may declare brand/*.md as a WRITE target. Read references
  // to brand/*.md (as input evidence) are allowed and expected — only
  // a write grant/target against a canonical Context path is forbidden.
  for (const [label, raw] of [['blueprint', blueprint], ['workflow', workflow]]) {
    assert.doesNotMatch(
      raw,
      /write[^\n]*brand\/(context|audience|positioning|messaging|voice)\.md/i,
      `${label} must not declare a write target under canonical Context (brand/*.md)`
    );
  }

  // Structural guard: state machine + workflow explicitly declare they
  // never write to brand/, strategy/, design-system/ (YAML line-folding
  // may insert whitespace/newlines between tokens, hence \s+).
  const neverWritesCanonicalContext = /NUNCA\s+escreve\s+em\s+brand\/,\s*strategy\/\s+ou\s+design-system\//;
  assert.match(stateMachine, neverWritesCanonicalContext);
  assert.match(workflow, neverWritesCanonicalContext);
});

// ============================================================================
// 19. tests/fixtures/verticals/synthetic-brand-audit fixture unchanged
// ============================================================================
test('[19] synthetic-brand-audit fixture is unchanged by CREATIO-VERTICAL-01A', async () => {
  const raw = await readFile(syntheticFixtureManifestPath, 'utf-8');
  const manifest = JSON.parse(raw);
  assert.deepEqual(manifest, {
    vertical_id: 'synthetic-brand-audit',
    vertical_version: '0.0.0-fixture',
    schema_version: 1,
    schema_refs: ['platform-core/public/contracts/vertical-manifest.contract.js'],
    capabilities: ['synth.brand.audit.read', 'synth.brand.audit.score'],
    content_types: [],
    agents: ['synth.brand-audit-analyzer'],
    adapters: [],
    compatibility: ['core:>=0.1.0', 'studio:synth-compat>=0.0.0'],
    extension_surface: {
      audit_target: 'synth.target',
      notes: 'Test fixture only. Not a real Creatio OS vertical. Lives under tests/fixtures/ and never participates in any product install path.',
    },
  });
});

// ============================================================================
// 20. monthly-content-planning unchanged
// ============================================================================
test('[20] monthly-content-planning manifest capabilities/agents are unchanged by Branding work', async () => {
  const manifest = await loadMcpManifest();
  assert.deepEqual(manifest.capabilities, [
    'content-strategy-formulation',
    'creative-direction',
    'multichannel-adaptation',
    'quality-review',
    'recurring-planning',
  ]);
  assert.deepEqual(manifest.agents, [
    'content-strategist',
    'creative-director',
    'multichannel-producer',
    'quality-reviewer',
  ]);
  assert.ok(!manifest.capabilities.includes('brand-strategy-formulation'));
  assert.ok(!(manifest.agents || []).includes('brand-strategist'));
});

// ============================================================================
// 21. brand-assessment DIRECT_CAPABILITIES semantics unchanged
// ============================================================================
test('[21] brand-assessment remains DIRECT_CAPABILITIES-eligible and unbound to any Vertical', async () => {
  // brand-assessment SKILL.md must still exist and Branding must not
  // have absorbed it.
  assert.equal(await exists(brandAssessmentSkillPath), true);

  const brandingManifest = await loadBrandingManifest();
  const mcpManifest = await loadMcpManifest();
  const registry = await buildCapabilityRegistry({
    instanceRoot: repoRoot,
    verticalManifests: {
      branding: brandingManifest,
      'monthly-content-planning': mcpManifest,
    },
  });
  assert.equal(registry.ok, true);

  const entry = getCapabilityEntry(registry, 'brand-assessment');
  assert.ok(entry, 'registry must still discover brand-assessment via studio/skills/');
  assert.equal(entry.declaredByStudio, true);
  assert.deepEqual(entry.declaredByVerticals, [], 'brand-assessment must not be declared by any Vertical');
  assert.deepEqual(entry.realizedByVerticals, [], 'brand-assessment must not be realized (bound) by any Vertical');
  assert.notEqual(entry.availability, 'UNAVAILABLE');

  // A DIRECT_CAPABILITIES binding to brand-assessment must remain a
  // structurally valid, mode-correct operation (the same shape it had
  // before Branding existed) — no Vertical is created or implied.
  const binding = createOperationalBinding({
    workId: 'work::test::brand-assessment-direct',
    mode: 'DIRECT_CAPABILITIES',
    capabilityIds: ['brand-assessment'],
    registry,
    options: { strict: false },
  });
  assert.equal(binding.ok, true);
  assert.equal(binding.mode, 'DIRECT_CAPABILITIES');
  assert.deepEqual(binding.capabilityIds, ['brand-assessment']);
  assert.equal(binding.verticalId, null);
});
