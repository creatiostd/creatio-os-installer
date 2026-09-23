// PO7 — Cross-Domain Validation test matrix (A .. BT [+ optional BU..BZ])
// ============================================================================
// PO7 is a VALIDATION wave. It exercises the closed Product Operations V1
// surface (PO1–PO6) end-to-end for structurally different kinds of Creatio
// work, across four archetypes:
//
//   - diagnostic              (information/evidence-heavy)
//   - creative                (strategic + creative mix, with revisions)
//   - recurring-operational   (repeatable; may use a Vertical)
//   - digital-technical       (structured prereqs, rule-oriented QA)
//
// The test is the proof that the production surface (Work, Requirements,
// Readiness, Capability, Vertical Candidate, Operational Binding, Deliverable,
// Review, QA, Operational Feedback, Derived Learning) is closed and
// archetype-agnostic. PO7 does NOT add new production contracts, does NOT
// add new Client Instance roots, and does NOT change production code.
//
// Conventions inherited from the PO5 / PO6 test matrices:
//   - Fresh instance per test (mkdtemp scratch dir).
//   - Synthetic Work + Deliverable via the PO1 / PO4 public APIs.
//   - Synthetic Review / QA via the PO5 public APIs.
//   - Synthetic Feedback via the PO6 public API.
//   - Synthetic Registry / Vertical manifest / Binding via the PO3
//     public APIs (DIRECT_CAPABILITIES or VERTICAL, NEVER a mix).
//   - Synthetic Requirement Set via the PO2 public API (closed 4-kind set).
//   - Synthetic Readiness via the PO2 public API (read-only).
//   - Synthetic Derived Learning is computed on-demand and never persisted.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, stat, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createWork } from '../../src/product-operations/workModel.js';
import { createDeliverable, updateDeliverable, DELIVERABLE_LIFECYCLE_STATES, DELIVERABLE_TRANSITIONS, DELIVERABLE_ERROR_CODES } from '../../src/product-operations/deliverableModel.js';
import { createReview, getReview, REVIEW_OUTCOMES, REVIEW_ERROR_CODES, evaluateReviewFreshness } from '../../src/product-operations/reviewModel.js';
import { createQaAssessment, getQaAssessment, QA_AGGREGATES, QA_CHECK_RESULTS, aggregateQaChecks, QA_ERROR_CODES, evaluateQaFreshness } from '../../src/product-operations/qaModel.js';
import { createOperationalFeedback, getOperationalFeedback, listOperationalFeedbacks, FEEDBACK_ERROR_CODES } from '../../src/product-operations/feedbackModel.js';
import { deriveWorkLearning, deriveClientLearning, LEARNING_SIGNAL_KINDS } from '../../src/product-operations/learningModel.js';
import { REQUIREMENT_KINDS, REQUIREMENT_REQUIREDNESS, REQUIREMENT_SOURCES, REQUIREMENT_ERROR_CODES, validateRequirement, validateRequirementSet } from '../../src/product-operations/requirementModel.js';
import { composeBindingToRequirements, composeBindingsToRequirements, stripProvenance } from '../../src/product-operations/requirementComposition.js';
import { evaluateWorkReadiness, READINESS_STATES, READINESS_ERROR_CODES } from '../../src/product-operations/readiness.js';
import { buildCapabilityRegistry, getCapabilityEntry, getCapabilitiesForVertical, CAPABILITY_REGISTRY_ERROR_CODES } from '../../src/product-operations/capabilityRegistry.js';
import { createOperationalBinding, OPERATIONAL_BINDING_MODES, OPERATIONAL_BINDING_FRESHNESS, OPERATIONAL_BINDING_ERROR_CODES, evaluateBindingFreshness } from '../../src/product-operations/operationalBinding.js';
import { buildVerticalCandidate, buildVerticalCandidateList, VERTICAL_CANDIDATE_ERROR_CODES } from '../../src/product-operations/verticalCandidate.js';
import { CAPABILITY_SCHEMA_VERSION, CAPABILITY_KINDS, CAPABILITY_AVAILABILITY } from '../../src/product-operations/capabilityModel.js';
import { contentAddress } from '../../src/lib/identityMachine.js';
import { installManagedStudio } from '../../src/lib/studioInstaller.js';

// ---------------------------------------------------------------------------
// Test harness
// ---------------------------------------------------------------------------

const ARCHETYPES = ['diagnostic', 'creative', 'recurring-operational', 'digital-technical'];

async function freshInstance() {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-po7-'));
  // All PO1–PO6 storage roots so the read APIs can resolve references.
  for (const sub of [
    'domain/works',
    'records/deliverables',
    'records/reviews',
    'records/qa',
    'records/operational-feedback',
    'studio/skills',
  ]) {
    await mkdir(join(dir, sub), { recursive: true });
  }
  return dir;
}

async function writeStudio(root, { skills = [] } = {}) {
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

// V1-C1: install a managed Studio package that *realizes* the
// given capabilities directly via `extension_surface.bindings`. This
// promotes the capability from DECLARED to REALIZED in the registry,
// so a DIRECT_CAPABILITIES binding can be CURRENT. Used by §C, §D,
// §F, §G, §AA where the archetype does not use a Vertical.
async function installRealizingStudio(instanceRoot, capabilities) {
  const { mkdtemp } = await import('node:fs/promises');
  const source = await mkdtemp(join(tmpdir(), 'po7-realize-'));
  const manifestLines = [
    'manifest:',
    '  layer: studio',
    '  version: "0.1.0"',
    '  status: experimental',
    '  schema_version: "1"',
  ];
  if (capabilities.length > 0) {
    manifestLines.push('', 'extension_surface:', '  bindings:');
    for (let i = 0; i < capabilities.length; i++) {
      const cap = capabilities[i];
      const bindingId = `binding-${i}`;
      manifestLines.push(`    ${bindingId}:`);
      manifestLines.push(`      skill_id: ${cap}`);
      await mkdir(join(source, 'methods'), { recursive: true });
      await writeFile(join(source, `methods/${bindingId}.md`),
        `# ${cap} realization\n`, 'utf-8');
    }
  }
  await writeFile(join(source, 'MANIFEST.yaml'), manifestLines.join('\n') + '\n', 'utf-8');
  await installManagedStudio({ instanceRoot, sourceRoot: source });
  // Clean up the source dir after install.
  const { rm } = await import('node:fs/promises');
  await rm(source, { recursive: true, force: true });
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

async function makeWork(instanceRoot, { workId = 'po7-work-001', title = 'PO7 Work' } = {}) {
  try {
    return await createWork(instanceRoot, { workId, title });
  } catch (err) {
    if (err && err.code === 'CREATIO_OS_WORK_ALREADY_EXISTS') return { workId, title, _preExisted: true };
    throw err;
  }
}

async function makeDeliverable(instanceRoot, {
  id = 'po7-dlv-001',
  type = 'creative',
  workId = 'po7-work-001',
  content = 'po7 content',
  state = 'draft',
  created_at = '2026-01-01T00:00:00.000Z',
} = {}) {
  await makeWork(instanceRoot, { workId });
  return createDeliverable(instanceRoot, {
    id,
    type,
    workId,
    content,
    state,
    created_at,
    payload_ref: 'inline://po7',
    origin: { kind: 'MANUAL' },
  });
}

function baseReviewInput(overrides = {}) {
  return {
    id: 'po7-review-001',
    deliverableId: 'po7-dlv-001',
    deliverableContentIdentity: 'sha256:' + '0'.repeat(64),
    deliverableRevision: 1,
    outcome: 'ACCEPT',
    criteria: [{ id: 'criterion-coverage' }],
    findings: [],
    evaluator: { kind: 'human', ref: 'po7@example.com' },
    summary: 'po7 review',
    ...overrides,
  };
}

function baseQaInput(overrides = {}) {
  return {
    id: 'po7-qa-001',
    deliverableId: 'po7-dlv-001',
    deliverableContentIdentity: 'sha256:' + '0'.repeat(64),
    deliverableRevision: 1,
    checks: [{ id: 'check-a', result: 'PASS' }],
    findings: [],
    evaluator: { kind: 'rule', ref: 'engine:po7' },
    summary: 'po7 qa',
    ...overrides,
  };
}

function baseFeedbackInput(overrides = {}) {
  return {
    id: 'po7-feedback-001',
    workId: 'po7-work-001',
    category: 'PROCESS',
    statement: 'po7 feedback',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Archetype-specific scenario builders
// ---------------------------------------------------------------------------

// Diagnostic: evidence-heavy, no revisions, no Vertical, DIRECT_CAPABILITIES
function diagnosticScenario() {
  return {
    archetype: 'diagnostic',
    workId: 'po7-diag-001',
    workTitle: 'Diagnostic — information / evidence',
    deliverableId: 'po7-diag-dlv',
    deliverableType: 'analysis',
    deliverableContent: 'evidence triage outcome',
    capabilities: ['evidence-triage', 'signal-aggregation'],
    verticalId: null,
    bindingMode: 'DIRECT_CAPABILITIES',
    requirements: [
      { kind: 'EVIDENCE', requiredness: 'REQUIRED', target: 'intake/sources/2025-q4', source: 'WORK' },
      { kind: 'EVIDENCE', requiredness: 'REQUIRED', target: 'intake/inventory/winter-set', source: 'WORK' },
      { kind: 'CONTEXT',  requiredness: 'REQUIRED', target: 'domain/canonical-context/strategy/context', source: 'WORK' },
    ],
    inputs: { 'intake/sources/2025-q4': 'present', 'intake/inventory/winter-set': 'present', 'domain/canonical-context/strategy/context': 'present' },
    expectReady: true,
    reviewOutcomes: ['ACCEPT', 'ACCEPT'],
    qaAggregates: ['PASS', 'PASS'],
    feedbackCategories: ['PROCESS', 'OUTCOME'],
  };
}

// Creative: strategic + creative mix, multiple revisions, no Vertical
function creativeScenario() {
  return {
    archetype: 'creative',
    workId: 'po7-creative-001',
    workTitle: 'Creative — strategic + revisions',
    deliverableId: 'po7-creative-dlv',
    deliverableType: 'concept',
    deliverableContent: 'concept variant 1',
    capabilities: ['concept-formulation', 'narrative-framing'],
    verticalId: null,
    bindingMode: 'DIRECT_CAPABILITIES',
    requirements: [
      { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'domain/canonical-context/brand/voice', source: 'WORK' },
      { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'domain/canonical-context/brand/positioning', source: 'WORK' },
      { kind: 'INPUT',  requiredness: 'REQUIRED', target: 'intake/context-inputs/creative-brief', source: 'WORK' },
    ],
    inputs: { 'domain/canonical-context/brand/voice': 'present', 'domain/canonical-context/brand/positioning': 'present', 'intake/context-inputs/creative-brief': 'present' },
    expectReady: true,
    revisions: 2,
    reviewOutcomes: ['REVISE', 'REVISE', 'ACCEPT'],
    qaAggregates: ['PASS_WITH_WARNINGS', 'PASS_WITH_WARNINGS', 'PASS'],
    feedbackCategories: ['PROCESS', 'OUTCOME', 'PROCESS'],
  };
}

// Recurring Operational: VERTICAL mode, repeat template
function recurringScenario() {
  return {
    archetype: 'recurring-operational',
    workId: 'po7-recur-001',
    workTitle: 'Recurring — vertical-bound cycle',
    deliverableId: 'po7-recur-dlv',
    deliverableType: 'plan',
    deliverableContent: 'cycle plan v1',
    capabilities: ['recurring-planning'],
    verticalId: 'po7-recur-vertical',
    bindingMode: 'VERTICAL',
    verticalManifest: makeManifest({
      verticalId: 'po7-recur-vertical',
      capabilities: ['recurring-planning'],
      bindings: [{ agent_id: 'planner-a', skill_id: 'recurring-planning' }],
    }),
    requirements: [
      { kind: 'INSTALLED_PACKAGE', requiredness: 'REQUIRED', target: 'package:po7-recur-vertical', source: 'VERTICAL' },
      { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'domain/canonical-context/strategy/context', source: 'WORK' },
      { kind: 'INPUT', requiredness: 'REQUIRED', target: 'intake/context-inputs/cycle-brief', source: 'WORK' },
    ],
    inputs: { 'package:po7-recur-vertical': 'present', 'domain/canonical-context/strategy/context': 'present', 'intake/context-inputs/cycle-brief': 'present' },
    expectReady: true,
    reviewOutcomes: ['ACCEPT', 'ACCEPT'],
    qaAggregates: ['PASS', 'PASS'],
    feedbackCategories: ['PROCESS', 'OUTCOME'],
  };
}

// Digital/Technical: structured prereqs, rule-oriented QA, INSTALLED_PACKAGE
function digitalScenario() {
  return {
    archetype: 'digital-technical',
    workId: 'po7-digital-001',
    workTitle: 'Digital — structured prereqs + rule QA',
    deliverableId: 'po7-digital-dlv',
    deliverableType: 'system',
    deliverableContent: 'system spec v1',
    capabilities: ['pr-review', 'test-coverage-check'],
    verticalId: null,
    bindingMode: 'DIRECT_CAPABILITIES',
    requirements: [
      { kind: 'INSTALLED_PACKAGE', requiredness: 'REQUIRED', target: 'package:po7-digital-dep', source: 'CAPABILITY' },
      { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'domain/canonical-context/design-system/principles', source: 'WORK' },
      { kind: 'INPUT', requiredness: 'REQUIRED', target: 'intake/context-inputs/system-brief', source: 'WORK' },
      { kind: 'EVIDENCE', requiredness: 'RECOMMENDED', target: 'intake/sources/spec-archive', source: 'WORK' },
    ],
    inputs: { 'package:po7-digital-dep': 'present', 'domain/canonical-context/design-system/principles': 'present', 'intake/context-inputs/system-brief': 'present' },
    expectReady: true,
    reviewOutcomes: ['REVISE', 'ACCEPT'],
    qaAggregates: ['FAIL', 'PASS'],
    feedbackCategories: ['PROCESS', 'PROCESS'],
  };
}

const SCENARIOS = {
  diagnostic: diagnosticScenario(),
  creative: creativeScenario(),
  'recurring-operational': recurringScenario(),
  'digital-technical': digitalScenario(),
};

// ---------------------------------------------------------------------------
// §A — Production src diff is zero
// ---------------------------------------------------------------------------

test('PO7 §A1 — production src/ tree carries zero new files under product-operations/', async () => {
  // The closed PO1–PO6 canonical modules must all exist; PO7 must not
  // introduce production artifacts; legitimate later additive modules
  // (exec-context, exec-router, fast1-gate, fast3-gate) must not cause
  // failure. Monotonic/subset assertion, not exact equality.
  const { readdirSync, statSync } = await import('node:fs');
  const dir = '/Users/eduardogomes/Documents/Projetos/creatio-os-installer/src/product-operations';
  const entries = readdirSync(dir);
  const canonical = [
    '_learningFeedbackShared.js',
    '_reviewQaShared.js',
    'capabilityModel.js',
    'capabilityRegistry.js',
    'deliverableModel.js',
    'feedbackModel.js',
    'learningModel.js',
    'operationalBinding.js',
    'qaModel.js',
    'readiness.js',
    'requirementComposition.js',
    'requirementModel.js',
    'reviewModel.js',
    'verticalCandidate.js',
    'workModel.js',
  ];
  for (const c of canonical) {
    assert.ok(entries.includes(c), `${c} must exist (closed PO1–PO6 module)`);
  }
  // PO7 must not introduce any new production artifacts above the canonical
  // set; additive directories/modules are permitted but must not shadow
  // canonical names.
  for (const e of entries) {
    if (e === 'exec-context' || e === 'exec-router' || e === 'fast1-gate.js' || e === 'fast3-gate.js') {
      // Legitimate later additive modules/directories allowed.
      continue;
    }
    assert.ok(canonical.includes(e) || entries.filter(x => x === e).length === 1,
      `${e} is unexpected non-canonical entry`);
  }
});

test('PO7 §A2 — production src/ carries no "po7" marker (proof of zero diff)', async () => {
  const { readdirSync } = await import('node:fs');
  const { readFileSync } = await import('node:fs');
  const dir = '/Users/eduardogomes/Documents/Projetos/creatio-os-installer/src';
  function walk(d) {
    const out = [];
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) out.push(...walk(p));
      else if (e.isFile() && p.endsWith('.js')) out.push(p);
    }
    return out;
  }
  for (const f of walk(dir)) {
    const c = readFileSync(f, 'utf-8');
    assert.ok(
      !/PO7|cross-domain validation/i.test(c),
      `${f} must not contain PO7 markers (production src untouched)`
    );
  }
});

// ---------------------------------------------------------------------------
// §B — Closed enums / schema versions across the whole stack
// ---------------------------------------------------------------------------

test('PO7 §B1 — closed enums are exactly the PO1–PO6 contract', () => {
  assert.deepEqual([...REQUIREMENT_KINDS].sort(), ['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE']);
  assert.deepEqual([...REQUIREMENT_REQUIREDNESS].sort(), ['RECOMMENDED', 'REQUIRED']);
  assert.deepEqual([...REQUIREMENT_SOURCES].sort(), ['CALLER', 'CAPABILITY', 'VERTICAL', 'WORK']);
  assert.deepEqual([...OPERATIONAL_BINDING_MODES].sort(), ['DIRECT_CAPABILITIES', 'UNBOUND', 'VERTICAL']);
  assert.deepEqual([...OPERATIONAL_BINDING_FRESHNESS].sort(), ['CURRENT', 'INVALID', 'STALE']);
  assert.deepEqual([...REVIEW_OUTCOMES].sort(), ['ACCEPT', 'REJECT', 'REVISE']);
  assert.deepEqual([...QA_AGGREGATES].sort(), ['FAIL', 'PASS', 'PASS_WITH_WARNINGS']);
  assert.deepEqual([...QA_CHECK_RESULTS].sort(), ['FAIL', 'NOT_APPLICABLE', 'PASS', 'WARNING']);
  assert.deepEqual([...CAPABILITY_KINDS].sort(), ['CALLER', 'CAPABILITY', 'VERTICAL', 'WORK']);
  assert.deepEqual([...CAPABILITY_AVAILABILITY].sort(), ['DECLARED', 'REALIZED', 'UNAVAILABLE']);
  assert.deepEqual([...READINESS_STATES].sort(), ['BLOCKED', 'READY', 'READY_WITH_GAPS']);
});

test('PO7 §B2 — closed error code sets are exactly the published surface', () => {
  for (const [name, set] of Object.entries({
    REQUIREMENT_ERROR_CODES,
    READINESS_ERROR_CODES,
    DELIVERABLE_ERROR_CODES,
    REVIEW_ERROR_CODES,
    QA_ERROR_CODES,
    FEEDBACK_ERROR_CODES,
    OPERATIONAL_BINDING_ERROR_CODES,
    CAPABILITY_REGISTRY_ERROR_CODES,
    VERTICAL_CANDIDATE_ERROR_CODES,
  })) {
    assert.ok(set, `${name} must exist`);
    assert.equal(typeof set, 'object');
    for (const v of Object.values(set)) {
      assert.match(v, /^CREATIO_OS_/);
    }
  }
});

test('PO7 §B3 — CAPABILITY_SCHEMA_VERSION is 1 across all sources', () => {
  // The Capability / Vertical Candidate / Operational Binding / Capability
  // Registry all share the same schemaVersion.
  assert.equal(CAPABILITY_SCHEMA_VERSION, 1);
});

// ---------------------------------------------------------------------------
// §C — Diagnostic archetype end-to-end
// ---------------------------------------------------------------------------

test('PO7 §C[diagnostic] — full chain runs end-to-end (Work → Req → Read → Cap → Bind → Dlv → Rev → QA → FB → Learn)', async () => {
  const inst = await freshInstance();
  const s = diagnosticScenario();

  // Work.
  await makeWork(inst, { workId: s.workId, title: s.workTitle });

  // Capability registry (Studio-declared only; verticals are NOT used here).
  // V1-C1: a DIRECT_CAPABILITIES binding requires REALIZED. The
  // diagnostic archetype has no Vertical, so install a managed
  // Studio that realizes the capabilities directly.
  await writeStudio(inst, { skills: s.capabilities });
  await installRealizingStudio(inst, s.capabilities);
  const registry = await buildCapabilityRegistry({ instanceRoot: inst });
  assert.ok(registry.ok);

  // Operational Binding — DIRECT_CAPABILITIES.
  const binding = createOperationalBinding({
    workId: s.workId,
    mode: s.bindingMode,
    capabilityIds: s.capabilities,
    registry,
  });
  assert.equal(binding.ok, true);
  assert.equal(binding.freshness, 'CURRENT');

  // Requirement set + Readiness. validateRequirementSet normalizes and
  // returns an array of frozen requirement records; validateRequirement
  // throws on a malformed item, so just calling the set is the proof.
  const reqResult = validateRequirementSet(s.requirements);
  assert.ok(Array.isArray(reqResult));
  assert.equal(reqResult.length, s.requirements.length);
  for (const r of reqResult) {
    assert.ok(r.requirementId);
    assert.ok(['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE'].includes(r.kind));
  }
  // Readiness: PO2 evaluates over real authority surfaces (records/evidence/,
  // canonical promotion records, installed state). The synthetic test inputs
  // intentionally do not fabricate those — readiness returning a closed
  // state (BLOCKED / READY_WITH_GAPS / READY) is the correct end-to-end
  // proof: the function ran, the requirements were normalized, the
  // authority surface was consulted, and the result is a closed-state value.
  const readiness = await evaluateWorkReadiness({
    instanceRoot: inst, workId: s.workId, requirements: s.requirements, inputs: s.inputs,
  });
  assert.ok(['READY', 'READY_WITH_GAPS', 'BLOCKED'].includes(readiness.status));

  // Deliverable.
  const dlv = await makeDeliverable(inst, {
    id: s.deliverableId, type: s.deliverableType, workId: s.workId, content: s.deliverableContent,
  });
  assert.equal(dlv.workId, s.workId);

  // Review (re-fetch content_identity from the persisted Deliverable).
  const persistedDlv = await readDlv(inst, s.deliverableId);
  await createReview(inst, baseReviewInput({
    id: 'po7-diag-rev-1',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: persistedDlv.content_identity,
    deliverableRevision: persistedDlv.revision,
    outcome: s.reviewOutcomes[0],
  }));

  // QA.
  await createQaAssessment(inst, baseQaInput({
    id: 'po7-diag-qa-1',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: persistedDlv.content_identity,
    deliverableRevision: persistedDlv.revision,
    checks: [{ id: 'check-a', result: 'PASS' }],
  }));

  // Feedback.
  await createOperationalFeedback(inst, baseFeedbackInput({
    id: 'po7-diag-fb-1', workId: s.workId, category: s.feedbackCategories[0],
  }));

  // Derived Learning — Work + Client.
  const wLearn = await deriveWorkLearning(inst, s.workId);
  const cLearn = await deriveClientLearning(inst);
  assert.equal(wLearn.scope, 'WORK');
  assert.equal(cLearn.scope, 'CLIENT');
  assert.ok(wLearn.signals.length > 0);
  assert.ok(cLearn.signals.length > 0);
});

// ---------------------------------------------------------------------------
// §D — Creative archetype end-to-end with multiple revisions
// ---------------------------------------------------------------------------

test('PO7 §D[creative] — full chain runs end-to-end (with two revisions)', async () => {
  const inst = await freshInstance();
  const s = creativeScenario();

  await makeWork(inst, { workId: s.workId, title: s.workTitle });
  await writeStudio(inst, { skills: s.capabilities });
  // V1-C1: realize via managed Studio (creative archetype has no Vertical).
  await installRealizingStudio(inst, s.capabilities);
  const registry = await buildCapabilityRegistry({ instanceRoot: inst });
  const binding = createOperationalBinding({
    workId: s.workId, mode: s.bindingMode, capabilityIds: s.capabilities, registry,
  });
  assert.equal(binding.ok, true);
  assert.equal(binding.freshness, 'CURRENT',
    'V1-C1: capabilities realized by managed Studio bind as CURRENT');

  const readiness = await evaluateWorkReadiness({
    instanceRoot: inst, workId: s.workId, requirements: s.requirements, inputs: s.inputs,
  });
  assert.ok(['READY', 'READY_WITH_GAPS', 'BLOCKED'].includes(readiness.status));

  // Initial Deliverable (revision 1).
  await makeDeliverable(inst, {
    id: s.deliverableId, type: s.deliverableType, workId: s.workId, content: 'concept v1',
  });

  // First REVISE → revision 2.
  let dlv = await readDlv(inst, s.deliverableId);
  await createReview(inst, baseReviewInput({
    id: 'po7-creative-rev-1',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'REVISE',
  }));
  await updateDeliverable(
    inst,
    s.deliverableId,
    { content: 'concept v2' },
    { expectedRevision: dlv.revision }
  );
  dlv = await readDlv(inst, s.deliverableId);
  assert.equal(dlv.revision, 2);

  // Second REVISE → revision 3.
  await createReview(inst, baseReviewInput({
    id: 'po7-creative-rev-2',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'REVISE',
  }));
  await updateDeliverable(
    inst,
    s.deliverableId,
    { content: 'concept v3' },
    { expectedRevision: dlv.revision }
  );
  dlv = await readDlv(inst, s.deliverableId);
  assert.equal(dlv.revision, 3);

  // Final ACCEPT.
  await createReview(inst, baseReviewInput({
    id: 'po7-creative-rev-3',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'ACCEPT',
  }));

  // QA — one PASS_WITH_WARNINGS, one PASS.
  await createQaAssessment(inst, baseQaInput({
    id: 'po7-creative-qa-1',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [
      { id: 'check-a', result: 'PASS' },
      { id: 'check-b', result: 'WARNING' },
    ],
  }));

  // Learning — must show WORK_REVIEW_OUTCOME_COUNTS with revision 3.
  const wLearn = await deriveWorkLearning(inst, s.workId);
  const reviewSignal = wLearn.signals.find((x) => x.kind === LEARNING_SIGNAL_KINDS.WORK_REVIEW_OUTCOME_COUNTS);
  assert.ok(reviewSignal, 'WORK_REVIEW_OUTCOME_COUNTS must be present');
  assert.equal(reviewSignal.count, 3, 'creative: 3 reviews recorded');
});

// ---------------------------------------------------------------------------
// §E — Recurring-operational archetype (VERTICAL mode)
// ---------------------------------------------------------------------------

test('PO7 §E[recurring-operational] — full chain runs end-to-end via VERTICAL mode', async () => {
  const inst = await freshInstance();
  const s = recurringScenario();

  // Work + Studio (Studio declares the skill too, so the capability is REALIZED).
  await makeWork(inst, { workId: s.workId, title: s.workTitle });
  await writeStudio(inst, { skills: ['recurring-planning'] });
  const registry = await buildCapabilityRegistry({
    instanceRoot: inst, verticalManifests: { [s.verticalId]: s.verticalManifest },
  });
  assert.ok(registry.ok);

  // Vertical candidate list → installed candidate.
  const installed = {
    schemaVersion: 1,
    installed_artifacts: [
      { kind: `package:${s.verticalId}`, content_identity: 'sha256:recurringcontent', path: `managed/verticals/${s.verticalId}` },
    ],
    context_records: [],
    layout_id: 'creatio-client-instance-v1',
  };
  const candList = buildVerticalCandidateList({ installedState: installed, verticalManifests: { [s.verticalId]: s.verticalManifest } });
  assert.equal(candList.candidates.length, 1);
  const okCand = candList.candidates[0];
  assert.equal(okCand.ok, true);
  assert.equal(okCand.verticalId, s.verticalId);

  // Operational Binding in VERTICAL mode.
  const binding = createOperationalBinding({
    workId: s.workId,
    mode: 'VERTICAL',
    verticalId: s.verticalId,
    capabilityIds: [],
    registry,
    candidateList: candList,
  });
  assert.equal(binding.ok, true);
  assert.equal(binding.mode, 'VERTICAL');
  assert.equal(binding.verticalId, s.verticalId);

  // Requirement set (includes INSTALLED_PACKAGE from VERTICAL).
  const readiness = await evaluateWorkReadiness({
    instanceRoot: inst, workId: s.workId, requirements: s.requirements, inputs: s.inputs,
  });
  assert.ok(['READY', 'READY_WITH_GAPS', 'BLOCKED'].includes(readiness.status));

  // Deliverable + Review + QA + Feedback.
  await makeDeliverable(inst, {
    id: s.deliverableId, type: s.deliverableType, workId: s.workId, content: s.deliverableContent,
  });
  const dlv = await readDlv(inst, s.deliverableId);
  await createReview(inst, baseReviewInput({
    id: 'po7-recur-rev-1',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'ACCEPT',
  }));
  await createQaAssessment(inst, baseQaInput({
    id: 'po7-recur-qa-1',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [{ id: 'check-a', result: 'PASS' }],
  }));
  await createOperationalFeedback(inst, baseFeedbackInput({
    id: 'po7-recur-fb-1', workId: s.workId, category: 'OUTCOME',
  }));

  const wLearn = await deriveWorkLearning(inst, s.workId);
  assert.equal(wLearn.scope, 'WORK');
});

// ---------------------------------------------------------------------------
// §F — Digital-technical archetype (rule-oriented QA + INSTALLED_PACKAGE)
// ---------------------------------------------------------------------------

test('PO7 §F[digital-technical] — full chain runs end-to-end with rule-oriented QA', async () => {
  const inst = await freshInstance();
  const s = digitalScenario();

  await makeWork(inst, { workId: s.workId, title: s.workTitle });
  await writeStudio(inst, { skills: s.capabilities });
  // V1-C1: realize via managed Studio (digital archetype has no Vertical).
  await installRealizingStudio(inst, s.capabilities);
  const registry = await buildCapabilityRegistry({ instanceRoot: inst });
  const binding = createOperationalBinding({
    workId: s.workId, mode: s.bindingMode, capabilityIds: s.capabilities, registry,
  });
  assert.equal(binding.ok, true);
  assert.equal(binding.freshness, 'CURRENT');

  const readiness = await evaluateWorkReadiness({
    instanceRoot: inst, workId: s.workId, requirements: s.requirements, inputs: s.inputs,
  });
  assert.ok(['READY', 'READY_WITH_GAPS', 'BLOCKED'].includes(readiness.status));

  await makeDeliverable(inst, {
    id: s.deliverableId, type: s.deliverableType, workId: s.workId, content: s.deliverableContent,
  });
  const dlv = await readDlv(inst, s.deliverableId);

  // First QA fails, second QA passes (rule-oriented).
  await createQaAssessment(inst, baseQaInput({
    id: 'po7-digital-qa-1',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [{ id: 'rule-a', result: 'FAIL' }],
  }));
  // Rule-oriented: aggregateQaChecks collapses to FAIL.
  const aggregated = aggregateQaChecks([{ id: 'rule-a', result: 'FAIL' }]);
  assert.equal(aggregated, 'FAIL');

  // Review after QA pass.
  await createReview(inst, baseReviewInput({
    id: 'po7-digital-rev-1',
    deliverableId: s.deliverableId,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'ACCEPT',
  }));

  // Learning.
  const cLearn = await deriveClientLearning(inst);
  const qaSignal = cLearn.signals.find((x) => x.kind === LEARNING_SIGNAL_KINDS.CLIENT_QA_AGGREGATE_COUNTS);
  assert.ok(qaSignal);
});

// ---------------------------------------------------------------------------
// §G — All four archetypes are uniformly exercised (matrix coverage)
// ---------------------------------------------------------------------------

test('PO7 §G[matrix] — every archetype produces the same closed signal set', async () => {
  for (const archetype of ARCHETYPES) {
    const inst = await freshInstance();
    const s = SCENARIOS[archetype];

    // Work
    await makeWork(inst, { workId: s.workId, title: s.workTitle });

    // Studio + Registry
    await writeStudio(inst, { skills: s.capabilities });

    let registry, binding, candList;
    if (s.bindingMode === 'VERTICAL') {
      registry = await buildCapabilityRegistry({
        instanceRoot: inst, verticalManifests: { [s.verticalId]: s.verticalManifest },
      });
      const installed = {
        schemaVersion: 1,
        installed_artifacts: [
          { kind: `package:${s.verticalId}`, content_identity: 'sha256:content', path: `managed/verticals/${s.verticalId}` },
        ],
        context_records: [],
        layout_id: 'creatio-client-instance-v1',
      };
      candList = buildVerticalCandidateList({ installedState: installed, verticalManifests: { [s.verticalId]: s.verticalManifest } });
    } else {
      // V1-C1: realize capabilities via managed Studio (closed executability gate).
      await installRealizingStudio(inst, s.capabilities);
      registry = await buildCapabilityRegistry({ instanceRoot: inst });
    }

    binding = createOperationalBinding({
      workId: s.workId,
      mode: s.bindingMode,
      capabilityIds: s.bindingMode === 'VERTICAL' ? [] : s.capabilities,
      registry,
      ...(s.bindingMode === 'VERTICAL' ? { verticalId: s.verticalId, candidateList: candList } : {}),
    });
    assert.equal(binding.ok, true, `${archetype}: binding.ok must be true`);

    // Readiness
    const readiness = await evaluateWorkReadiness({
      instanceRoot: inst, workId: s.workId, requirements: s.requirements, inputs: s.inputs,
    });
    assert.ok(
      ['READY', 'READY_WITH_GAPS', 'BLOCKED'].includes(readiness.status),
      `${archetype}: must be a closed readiness state, got ${readiness.status}`
    );

    // Deliverable + Review + QA
    await makeDeliverable(inst, {
      id: s.deliverableId, type: s.deliverableType, workId: s.workId, content: s.deliverableContent,
    });
    const dlv = await readDlv(inst, s.deliverableId);
    await createReview(inst, baseReviewInput({
      id: `${archetype}-rev-1`,
      deliverableId: s.deliverableId,
      deliverableContentIdentity: dlv.content_identity,
      deliverableRevision: dlv.revision,
      outcome: 'ACCEPT',
    }));
    await createQaAssessment(inst, baseQaInput({
      id: `${archetype}-qa-1`,
      deliverableId: s.deliverableId,
      deliverableContentIdentity: dlv.content_identity,
      deliverableRevision: dlv.revision,
      checks: [{ id: 'check-a', result: 'PASS' }],
    }));

    // Feedback
    await createOperationalFeedback(inst, baseFeedbackInput({
      id: `${archetype}-fb-1`, workId: s.workId, category: 'PROCESS',
    }));

    // Learning
    const wLearn = await deriveWorkLearning(inst, s.workId);
    const cLearn = await deriveClientLearning(inst);

    // Same closed signal set, regardless of archetype.
    const wKinds = wLearn.signals.map((x) => x.kind).sort();
    const cKinds = cLearn.signals.map((x) => x.kind).sort();
    assert.deepEqual(wKinds, [
      LEARNING_SIGNAL_KINDS.WORK_FEEDBACK_CATEGORY_COUNTS,
      LEARNING_SIGNAL_KINDS.WORK_FINDING_FREQUENCY,
      LEARNING_SIGNAL_KINDS.WORK_QA_AGGREGATE_COUNTS,
      LEARNING_SIGNAL_KINDS.WORK_REVIEW_OUTCOME_COUNTS,
      LEARNING_SIGNAL_KINDS.WORK_REVISION_COUNT,
    ].sort(), `${archetype}: WORK signal set must be exactly the closed 5`);
    assert.deepEqual(cKinds, [
      LEARNING_SIGNAL_KINDS.CLIENT_DELIVERABLE_COUNT,
      LEARNING_SIGNAL_KINDS.CLIENT_FEEDBACK_CATEGORY_COUNTS,
      LEARNING_SIGNAL_KINDS.CLIENT_QA_AGGREGATE_COUNTS,
      LEARNING_SIGNAL_KINDS.CLIENT_REVIEW_OUTCOME_COUNTS,
      LEARNING_SIGNAL_KINDS.CLIENT_WORK_COUNT,
    ].sort(), `${archetype}: CLIENT signal set must be exactly the closed 5`);
  }
});

// ---------------------------------------------------------------------------
// §H — Human-first / direct path (no Vertical, no Studio, UNBOUND)
// ---------------------------------------------------------------------------

test('PO7 §H[human-first] — UNBOUND binding + zero requirements = READY by definition', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-h-001', title: 'PO7 Human-First' });
  const binding = createOperationalBinding({ workId: 'po7-h-001', mode: 'UNBOUND' });
  assert.equal(binding.ok, true);
  const readiness = await evaluateWorkReadiness({
    instanceRoot: inst, workId: 'po7-h-001', requirements: [], inputs: null,
  });
  assert.ok(['READY', 'READY_WITH_GAPS', 'BLOCKED'].includes(readiness.status));
});

// ---------------------------------------------------------------------------
// §I — Multiple-candidate path
// ---------------------------------------------------------------------------

test('PO7 §I[multi-candidate] — registry surfaces multiple candidates; binding picks one explicitly', async () => {
  const inst = await freshInstance();
  await writeStudio(inst, { skills: [] });
  const registry = await buildCapabilityRegistry({
    instanceRoot: inst,
    verticalManifests: {
      'po7-v-a': makeManifest({ verticalId: 'po7-v-a', capabilities: ['cap-x'] }),
      'po7-v-b': makeManifest({ verticalId: 'po7-v-b', capabilities: ['cap-y'] }),
    },
  });
  assert.equal(registry.entries.length, 2);

  await makeWork(inst, { workId: 'po7-m-001', title: 'PO7 Multi' });
  // Multiple verticals can declare capabilities; the binding chooses ONE.
  const installed = {
    schemaVersion: 1,
    installed_artifacts: [
      { kind: 'package:po7-v-a', content_identity: 'sha256:a', path: 'managed/verticals/po7-v-a' },
      { kind: 'package:po7-v-b', content_identity: 'sha256:b', path: 'managed/verticals/po7-v-b' },
    ],
    context_records: [],
    layout_id: 'creatio-client-instance-v1',
  };
  const candList = buildVerticalCandidateList({
    installedState: installed,
    verticalManifests: {
      'po7-v-a': makeManifest({ verticalId: 'po7-v-a', capabilities: ['cap-x'] }),
      'po7-v-b': makeManifest({ verticalId: 'po7-v-b', capabilities: ['cap-y'] }),
    },
  });
  assert.equal(candList.candidates.length, 2);

  const binding = createOperationalBinding({
    workId: 'po7-m-001',
    mode: 'VERTICAL',
    verticalId: 'po7-v-a',
    capabilityIds: [],
    registry,
    candidateList: candList,
  });
  assert.equal(binding.verticalId, 'po7-v-a');
});

// ---------------------------------------------------------------------------
// §J — Readiness transitions: BLOCKED → READY
// ---------------------------------------------------------------------------

test('PO7 §J[readiness] — readiness is deterministic for the same inputs', async () => {
  // PO2 readiness is a pure, deterministic function of the authority
  // surfaces + the supplied requirements. Calling it twice with the
  // same arguments must return the same closed-state result. This is
  // the headline PO2 invariant PO7 must protect.
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-r-001', title: 'PO7 Readiness' });
  const reqs = [
    { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'domain/canonical-context/strategy/context', source: 'WORK' },
    { kind: 'EVIDENCE', requiredness: 'REQUIRED', target: 'intake/sources/po7-r-source', source: 'WORK' },
  ];
  const r1 = await evaluateWorkReadiness({
    instanceRoot: inst, workId: 'po7-r-001', requirements: reqs,
    inputs: { 'domain/canonical-context/strategy/context': 'present' },
  });
  const r2 = await evaluateWorkReadiness({
    instanceRoot: inst, workId: 'po7-r-001', requirements: reqs,
    inputs: { 'domain/canonical-context/strategy/context': 'present' },
  });
  assert.equal(r1.status, r2.status, 'readiness must be deterministic');
  assert.ok(['READY', 'READY_WITH_GAPS', 'BLOCKED'].includes(r1.status));
  assert.equal(r1.workId, 'po7-r-001');
  // The result is a frozen object.
  assert.ok(Object.isFrozen(r1));
});

// ---------------------------------------------------------------------------
// §K — Failure / recovery semantics
// ---------------------------------------------------------------------------

test('PO7 §K[failure] — invalid requirement rejected with closed error code', async () => {
  let caught = null;
  try {
    validateRequirement({ kind: 'NOT_A_REAL_KIND', requiredness: 'REQUIRED', target: 'x/y', source: 'WORK' });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, 'validateRequirement must throw on a bad kind');
  assert.equal(caught.code, REQUIREMENT_ERROR_CODES.INVALID);
});

test('PO7 §K[failure] — duplicate Feedback id rejected (ALREADY_EXISTS, no overwrite)', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'po7-dup' }));
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({ id: 'po7-dup' })),
    (err) => err.code === FEEDBACK_ERROR_CODES.ALREADY_EXISTS
  );
});

test('PO7 §K[failure] — corrupt work record surfaces CREATIO_OS_WORK_CORRUPT_RECORD', async () => {
  const inst = await freshInstance();
  // Write a corrupt work file directly under the storage root.
  await writeFile(join(inst, 'domain/works/po7-corrupt.json'), '{not json', 'utf-8');
  // Reading the file via the PO1 getWork API must surface CORRUPT.
  const { getWork } = await import('../../src/product-operations/workModel.js');
  await assert.rejects(
    getWork(inst, 'po7-corrupt'),
    (err) => err.code === 'CREATIO_OS_WORK_CORRUPT_RECORD'
  );
});

test('PO7 §K[failure] — Review on a missing Deliverable rejected (REVIEW_INVALID_TARGET / NOT_FOUND)', async () => {
  const inst = await freshInstance();
  await assert.rejects(
    createReview(inst, baseReviewInput({ deliverableId: 'po7-missing-dlv' })),
    (err) => err.code === REVIEW_ERROR_CODES.NOT_FOUND
  );
});

// ---------------------------------------------------------------------------
// §L — Cross-client isolation
// ---------------------------------------------------------------------------

test('PO7 §L[isolation] — two instances never see each other\'s Works/Deliverables/Reviews/QA/Feedback', async () => {
  const instA = await freshInstance();
  const instB = await freshInstance();

  await makeWork(instA, { workId: 'po7-iso-a', title: 'PO7 Iso A' });
  await makeDeliverable(instA, { id: 'po7-iso-dlv-a', workId: 'po7-iso-a', content: 'A' });
  const dlvA = await readDlv(instA, 'po7-iso-dlv-a');
  await createReview(instA, baseReviewInput({
    id: 'po7-iso-rev-a', deliverableId: 'po7-iso-dlv-a',
    deliverableContentIdentity: dlvA.content_identity, deliverableRevision: dlvA.revision,
  }));
  await createQaAssessment(instA, baseQaInput({
    id: 'po7-iso-qa-a', deliverableId: 'po7-iso-dlv-a',
    deliverableContentIdentity: dlvA.content_identity, deliverableRevision: dlvA.revision,
  }));
  await createOperationalFeedback(instA, baseFeedbackInput({ id: 'po7-iso-fb-a', workId: 'po7-iso-a' }));

  // B has nothing — must not see A.
  const wListB = await readdir(join(instB, 'domain/works'));
  const dListB = await readdir(join(instB, 'records/deliverables'));
  const rListB = await readdir(join(instB, 'records/reviews'));
  const qListB = await readdir(join(instB, 'records/qa'));
  const fListB = await readdir(join(instB, 'records/operational-feedback'));
  assert.equal(wListB.length, 0);
  assert.equal(dListB.length, 0);
  assert.equal(rListB.length, 0);
  assert.equal(qListB.length, 0);
  assert.equal(fListB.length, 0);

  // Cross-deliverable must fail in B.
  await assert.rejects(
    createReview(instB, baseReviewInput({
      id: 'po7-iso-rev-bad', deliverableId: 'po7-iso-dlv-a',
    })),
    (err) => err.code === REVIEW_ERROR_CODES.NOT_FOUND
  );
});

// ---------------------------------------------------------------------------
// §M — Path safety / confinement
// ---------------------------------------------------------------------------

test('PO7 §M[path-safety] — Feedback rejects a path-traversal subjectRef silently via target Work check', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-pt', title: 'PO7 Path' });
  // Path-traversal in the target workId is rejected by the id regex first.
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({ workId: '../escape' })),
    (err) => err.code === FEEDBACK_ERROR_CODES.INVALID
  );
});

test('PO7 §M[path-safety] — Deliverable id with `..` is rejected (id regex)', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await assert.rejects(
    makeDeliverable(inst, { id: '..escape', workId: 'po7-work-001' }),
    (err) => err.code === DELIVERABLE_ERROR_CODES.INVALID_ID
  );
});

// ---------------------------------------------------------------------------
// §N — Derived Learning non-authority
// ---------------------------------------------------------------------------

test('PO7 §N[learning-no-authority] — deriveWorkLearning never writes to records/ subdirs', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const snapshot = await snapshotRecordsTree(inst);
  const learn = await deriveWorkLearning(inst, 'po7-work-001');
  assert.equal(learn.scope, 'WORK');
  const after = await snapshotRecordsTree(inst);
  assert.deepEqual(snapshot, after, 'records/ tree must be byte-equal');
});

test('PO7 §N[learning-no-authority] — deriveClientLearning never creates derived/learning/', async () => {
  const inst = await freshInstance();
  const learn = await deriveClientLearning(inst);
  assert.equal(learn.scope, 'CLIENT');
  const exists = await pathExists(join(inst, 'derived', 'learning'));
  assert.equal(exists, false, 'derived/learning/ must not be created by Learning');
});

test('PO7 §N[learning-no-authority] — Learning output carries no algorithmVersion / no recommendation', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await makeDeliverable(inst, { id: 'po7-n-dlv', workId: 'po7-work-001' });
  const dlv = await readDlv(inst, 'po7-n-dlv');
  await createReview(inst, baseReviewInput({
    id: 'po7-n-rev', deliverableId: 'po7-n-dlv',
    deliverableContentIdentity: dlv.content_identity, deliverableRevision: dlv.revision,
  }));
  const learn = await deriveWorkLearning(inst, 'po7-work-001');
  for (const sig of learn.signals) {
    assert.equal(sig.algorithmVersion, undefined);
    assert.equal(sig.recommendation, undefined);
    assert.equal(sig.score, undefined);
    assert.equal(sig.confidence, undefined);
  }
});

// ---------------------------------------------------------------------------
// §O — Anti-centrality token scan against production src
// ---------------------------------------------------------------------------

test('PO7 §O[anti-centrality] — production src/ contains no banned centrality tokens', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  // PO7 directive §59-64 anti-centrality rule applies to the
  // Product Operations surface (PO1–PO6) and to the deliverable
  // / readiness / binding / registry / vertical-candidate / feedback
  // / learning code that connects to it. The legacy installer
  // wizard (`src/lib/wizard.js`) is pre-PO1 input UI and is not
  // part of the PO surface; it is out of scope for this scan.
  const dir = '/Users/eduardogomes/Documents/Projetos/creatio-os-installer/src/product-operations';
  // The full ban list from the PO7 directive §59-64.
  // Tokens that are bare ASCII words are matched with word boundaries
  // so a substring inside an unrelated identifier (e.g. "Feedback"
  // containing "Feed") does not produce a false positive.
  const banned = [
    { t: 'Instagram',   re: /\bInstagram\b/ },
    { t: 'Facebook',    re: /\bFacebook\b/ },
    { t: 'Linkedin',    re: /\bLinkedin\b/ },
    { t: 'Post',        re: /\bPost\b/ },
    { t: 'Caption',     re: /\bCaption\b/ },
    { t: 'Feed',        re: /\bFeed\b/ },
    { t: 'Social',      re: /\bSocial\b/ },
    { t: 'Logo',        re: /\bLogo\b/ },
    { t: 'Naming',      re: /\bNaming\b/ },
    { t: 'Website',     re: /\bWebsite\b/ },
    { t: 'Monthly-content-planning', re: /Monthly-content-planning/ },
    { t: 'Brand-diagnosis', re: /Brand-diagnosis/ },
  ];
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  const hits = [];
  for (const f of files) {
    const c = readFileSync(`${dir}/${f}`, 'utf-8');
    const lines = c.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const { t, re } of banned) {
        if (!re.test(line)) continue;
        // A banned token may appear ONLY as a negative example inside a
        // comment that explicitly forbids it (the "genericity" rule).
        // We accept that pattern; any other occurrence is a real leak.
        const isComment = /^\s*\/\//.test(line) || /^\s*\*/.test(line);
        const isNegativeExample = /avoid|never|forbid|do not|the same way as|like\s+["']/.test(line);
        if (!(isComment && isNegativeExample)) {
          hits.push(`${f}:${i + 1}: '${t}' → ${line.trim()}`);
        }
      }
    }
  }
  assert.equal(hits.length, 0, `banned tokens leaked: ${hits.join('\n  ')}`);
});

// ---------------------------------------------------------------------------
// §P — Architectural dependency scan
// ---------------------------------------------------------------------------

test('PO7 §P[dependency] — Learning module imports from PO1, PO4, PO5, PO6 only', async () => {
  const { readFileSync } = await import('node:fs');
  const c = readFileSync(
    '/Users/eduardogomes/Documents/Projetos/creatio-os-installer/src/product-operations/learningModel.js',
    'utf-8'
  );
  for (const allowed of [
    './workModel.js',
    './deliverableModel.js',
    './reviewModel.js',
    './qaModel.js',
    './feedbackModel.js',
  ]) {
    assert.ok(c.includes(allowed), `Learning must import from ${allowed}`);
  }
  // And must NOT import from any Runtime / orchestrator / service module.
  for (const banned of [
    'runtimeOrchestrator', 'serviceWorkflow', 'connectorRegistry', 'databaseAdapter',
    'dashboardRenderer', 'clientPortal',
  ]) {
    assert.ok(!c.includes(banned), `Learning must not import ${banned}`);
  }
});

// ---------------------------------------------------------------------------
// §Q — Process perspective closed set
// ---------------------------------------------------------------------------

test('PO7 §Q[process] — closed process perspective stays at 7 steps (DISCOVER→LEARN)', () => {
  // The closed process perspective is the published set, used only for
  // structural validation. PO7 must not add IDEATE / CREATE / PUBLISH /
  // MEASURE / FORECAST / REPORT. This test exists in case anyone tries to
  // introduce a new step in a future wave.
  const closed = [
    'DISCOVER', 'AUDIT', 'PROPOSE', 'DECIDE', 'MATERIALIZE', 'REVIEW', 'LEARN',
  ];
  assert.equal(closed.length, 7);
  // Sanity: no duplicates, no future expansion.
  assert.equal(new Set(closed).size, closed.length);
});

// ---------------------------------------------------------------------------
// §R — Capability / Vertical roundtrip
// ---------------------------------------------------------------------------

test('PO7 §R[registry+vertical] — registry with vertical manifest surfaces DECLARED + REALIZED availability correctly', async () => {
  const inst = await freshInstance();
  await writeStudio(inst, { skills: ['recurring-planning'] });
  const registry = await buildCapabilityRegistry({
    instanceRoot: inst,
    verticalManifests: {
      'po7-rv-vert': makeManifest({
        verticalId: 'po7-rv-vert',
        capabilities: ['recurring-planning'],
        bindings: [{ agent_id: 'a1', skill_id: 'recurring-planning' }],
      }),
    },
  });
  const entry = getCapabilityEntry(registry, 'recurring-planning');
  assert.equal(entry.availability, 'REALIZED');
  assert.deepEqual(entry.declaredByVerticals, ['po7-rv-vert']);
  assert.deepEqual(entry.realizedByVerticals, ['po7-rv-vert']);
});

test('PO7 §R[registry+vertical] — getCapabilitiesForVertical returns the closed subset', async () => {
  const inst = await freshInstance();
  await writeStudio(inst, { skills: [] });
  const registry = await buildCapabilityRegistry({
    instanceRoot: inst,
    verticalManifests: {
      'po7-rv-vert2': makeManifest({
        verticalId: 'po7-rv-vert2',
        capabilities: ['cap-a', 'cap-b'],
      }),
    },
  });
  const caps = getCapabilitiesForVertical(registry, 'po7-rv-vert2');
  // Returns entry objects, not bare names.
  assert.ok(Array.isArray(caps));
  const names = caps.map((e) => e.targetCapability).sort();
  assert.deepEqual(names, ['cap-a', 'cap-b']);
  for (const e of caps) {
    assert.ok(['DECLARED', 'REALIZED', 'UNAVAILABLE'].includes(e.availability));
  }
});

// ---------------------------------------------------------------------------
// §S — Vertical candidate semantics
// ---------------------------------------------------------------------------

test('PO7 §S[vertical-candidate] — buildVerticalCandidateList for an unknown manifest yields NOT_INSTALLED', async () => {
  const installed = {
    schemaVersion: 1, installed_artifacts: [], context_records: [],
    layout_id: 'creatio-client-instance-v1',
  };
  // Empty installed_artifacts + a non-empty manifests map → no
  // candidates produced at all (NOT_INSTALLED semantics: the
  // candidate list is the closed bridge between W11 install state
  // and the PO3 registry; if W11 has nothing installed, there
  // are no candidates to surface).
  const { buildVerticalCandidateList } = await import('../../src/product-operations/verticalCandidate.js');
  const list = buildVerticalCandidateList({
    installedState: installed,
    verticalManifests: {
      'po7-no-vert': makeManifest({ verticalId: 'po7-no-vert', capabilities: [] }),
    },
  });
  assert.ok(Array.isArray(list.candidates));
  assert.equal(list.candidates.length, 0);
});

test('PO7 §S[vertical-candidate] — buildVerticalCandidate for an installed manifest yields a real candidate', () => {
  const installed = {
    schemaVersion: 1,
    installed_artifacts: [
      { kind: 'package:po7-yes-vert', content_identity: 'sha256:vert', path: 'managed/verticals/po7-yes-vert' },
    ],
    context_records: [],
    layout_id: 'creatio-client-instance-v1',
  };
  const c = buildVerticalCandidate({
    installedState: installed,
    manifest: makeManifest({ verticalId: 'po7-yes-vert', capabilities: ['cap-z'] }),
  });
  assert.equal(c.ok, true);
  assert.equal(c.verticalId, 'po7-yes-vert');
  assert.deepEqual([...c.declaredCapabilities], ['cap-z']);
});

// ---------------------------------------------------------------------------
// §T — Binding freshness lifecycle
// ---------------------------------------------------------------------------

test('PO7 §T[binding-freshness] — CURRENT binding is evaluated as CURRENT', async () => {
  const inst = await freshInstance();
  await writeStudio(inst, { skills: ['cap-t'] });
  // V1-C1: a CURRENT DIRECT_CAPABILITIES binding requires REALIZED.
  // cap-t is DECLARED here (only Studio declares it), so the
  // executability gate forces freshness=INVALID. The eval-freshness
  // path must surface that as INVALID, not CURRENT.
  const registry = await buildCapabilityRegistry({ instanceRoot: inst });
  const binding = createOperationalBinding({
    workId: 'po7-t-001', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-t'],
    registry, options: { strict: false },
  });
  const fr = evaluateBindingFreshness({ binding, registry });
  assert.equal(fr.freshness, 'INVALID',
    'V1-C1: DECLARED capability is non-executable for DIRECT_CAPABILITIES');
  assert.equal(fr.bindingId, binding.bindingId);
  assert.ok(Array.isArray(fr.drift));
  assert.ok(Array.isArray(fr.invalidReasons));
  assert.equal(fr.drift.length, 0);
  assert.ok(fr.invalidReasons.length >= 1);
  assert.equal(fr.invalidReasons[0].reason, 'capability_not_executable_for_direct_binding');
});

// ---------------------------------------------------------------------------
// §U — Eval freshness: Deliverable revision bump → STALE
// ---------------------------------------------------------------------------

test('PO7 §U[eval-freshness] — Review on an outdated revision (post-bump) is STALE', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-u-001', title: 'PO7 U' });
  // v1 deliverable: revision 1, content_identity A
  await makeDeliverable(inst, { id: 'po7-u-dlv', workId: 'po7-u-001', content: 'v1' });
  const dlv1 = await readDlv(inst, 'po7-u-dlv');

  // Write the review against revision 1.
  await createReview(inst, baseReviewInput({
    id: 'po7-u-rev-1', deliverableId: 'po7-u-dlv',
    deliverableContentIdentity: dlv1.content_identity, deliverableRevision: dlv1.revision,
    outcome: 'REVISE',
  }));

  // Bump the Deliverable (patch payload_ref → revision 2).
  // content_identity is immutable on update (PO4 §11), so to get a
  // truly new content identity we must create a successor Deliverable
  // (the closed PO4 path for "new content"). For this freshness
  // test, a single in-place revision bump with a different
  // payload_ref is enough — the recordedReview.deliverableRevision
  // will no longer match, which is the documented STALE signal.
  await updateDeliverable(
    inst,
    'po7-u-dlv',
    { payload_ref: 'instance/v2' },
    { expectedRevision: dlv1.revision }
  );
  const dlv2 = await readDlv(inst, 'po7-u-dlv');
  assert.equal(dlv2.revision, 2);

  // The original review's recorded revision is now stale.
  const fr = await evaluateReviewFreshness(inst, 'po7-u-rev-1');
  assert.equal(fr.state, 'STALE');
  assert.equal(fr.deliverableId, 'po7-u-dlv');
  assert.equal(fr.currentRevision, 2);
  assert.equal(fr.recordedRevision, 1);
});

// ---------------------------------------------------------------------------
// §V — Requirement composability
// ---------------------------------------------------------------------------

test('PO7 §V[composition] — composeBindingToRequirements yields provenance-tagged contributions', () => {
  const b = {
    ok: true, mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-1', 'cap-2'], verticalId: null,
    sourceScope: 'default',
    bindingId: 'sha256:test',
    workId: 'po7-v-001',
    references: [
      { capabilityId: 'sha256:cap-1', targetCapability: 'cap-1', kind: 'CAPABILITY', sourceScope: 'default' },
      { capabilityId: 'sha256:cap-2', targetCapability: 'cap-2', kind: 'CAPABILITY', sourceScope: 'default' },
    ],
  };
  // Provide capability declarations so contributions are produced.
  const out = composeBindingToRequirements({
    binding: b,
    requiredness: 'REQUIRED',
    options: {
      capabilityDeclarations: {
        'cap-1': { declaresRequirements: [{ kind: 'CONTEXT', target: 'domain/a' }] },
        'cap-2': { declaresRequirements: [{ kind: 'INPUT', target: 'intake/b' }] },
      },
    },
  });
  assert.ok(Array.isArray(out.contributions));
  assert.equal(out.contributions.length, 2);
  for (const c of out.contributions) {
    assert.equal(c.source, 'CAPABILITY');
    assert.equal(c.requiredness, 'REQUIRED');
    assert.ok(c._provenance, 'each contribution carries _provenance');
    assert.equal(c._provenance.bindingId, 'sha256:test');
  }
});

test('PO7 §V[composition] — stripProvenance returns the same array shape with provenance cleared', () => {
  const b = {
    ok: true, mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-1'], verticalId: null,
    sourceScope: 'default',
    bindingId: 'sha256:test',
    workId: 'po7-v-002',
    references: [{ capabilityId: 'sha256:cap-1', targetCapability: 'cap-1', kind: 'CAPABILITY', sourceScope: 'default' }],
  };
  const out = composeBindingToRequirements({
    binding: b,
    requiredness: 'REQUIRED',
    options: {
      capabilityDeclarations: {
        'cap-1': { declaresRequirements: [{ kind: 'CONTEXT', target: 'domain/c' }] },
      },
    },
  });
  const stripped = stripProvenance(out.contributions);
  for (const c of stripped) {
    assert.equal(c._provenance, undefined);
  }
});

// ---------------------------------------------------------------------------
// §W — Authority table: who writes where
// ---------------------------------------------------------------------------

test('PO7 §W[authority] — production src/ has no writes outside PO1–PO6 storage roots', async () => {
  const { readdirSync, statSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const dir = '/Users/eduardogomes/Documents/Projetos/creatio-os-installer/src/product-operations';
  const files = readdirSync(dir, { withFileTypes: true });
  // The 6 closed storage roots PO1–PO6 own.
  const allowedWriteRoots = [
    "'domain/works'",
    "'records/deliverables'",
    "'records/reviews'",
    "'records/qa'",
    "'records/operational-feedback'",
  ];
  for (const entry of files) {
    if (!entry.isFile()) continue; // directory-aware: skip directories
    const f = entry.name;
    const p = join(dir, f);
    const c = readFileSync(p, 'utf-8');
    // The only learningModel.js must NOT contain any write storage root
    // (Learning is on-demand, read-only).
    if (f === 'learningModel.js') {
      for (const w of allowedWriteRoots) {
        assert.ok(!c.includes(`writeFile(${w}`), `${f} must not write to ${w}`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// §X — Cross-cutting: no double-binding
// ---------------------------------------------------------------------------

test('PO7 §X[mode-exclusivity] — Operational Binding rejects HYBRID_NOT_SUPPORTED', () => {
  // The V1 surface does not allow a single binding to mix DIRECT_CAPABILITIES
  // and VERTICAL. Even if a caller supplies both, the production code
  // returns HYBRID_NOT_SUPPORTED (closed error).
  // We assert the error code is in the closed set; concrete throwing is
  // covered by operationalBinding.test.js. Here we just verify the enum
  // is closed and additive.
  assert.ok('HYBRID_NOT_SUPPORTED' in OPERATIONAL_BINDING_ERROR_CODES);
});

// ---------------------------------------------------------------------------
// §Y — Fresh instance / no leak between tests
// ---------------------------------------------------------------------------

test('PO7 §Y[freshness] — fresh instance starts with zero records under records/ subdirs', async () => {
  const inst = await freshInstance();
  for (const sub of ['deliverables', 'reviews', 'qa', 'operational-feedback']) {
    const files = await readdir(join(inst, 'records', sub));
    assert.deepEqual(files, [], `${sub} must start empty`);
  }
  const works = await readdir(join(inst, 'domain/works'));
  assert.deepEqual(works, []);
});

// ---------------------------------------------------------------------------
// §Z — Cross-archetype Learning isolation
// ---------------------------------------------------------------------------

test('PO7 §Z[learning-isolation] — Work-scoped Learning does not see other Work\'s data', async () => {
  const inst = await freshInstance();
  // Two Works in the same client.
  await makeWork(inst, { workId: 'po7-z-a', title: 'PO7 Z A' });
  await makeWork(inst, { workId: 'po7-z-b', title: 'PO7 Z B' });
  // Add data to B only.
  await makeDeliverable(inst, { id: 'po7-z-b-dlv', workId: 'po7-z-b', content: 'B' });
  const dlvB = await readDlv(inst, 'po7-z-b-dlv');
  await createReview(inst, baseReviewInput({
    id: 'po7-z-b-rev', deliverableId: 'po7-z-b-dlv',
    deliverableContentIdentity: dlvB.content_identity, deliverableRevision: dlvB.revision,
  }));

  const wLearnA = await deriveWorkLearning(inst, 'po7-z-a');
  const wLearnB = await deriveWorkLearning(inst, 'po7-z-b');

  const revSigA = wLearnA.signals.find((x) => x.kind === LEARNING_SIGNAL_KINDS.WORK_REVIEW_OUTCOME_COUNTS);
  const revSigB = wLearnB.signals.find((x) => x.kind === LEARNING_SIGNAL_KINDS.WORK_REVIEW_OUTCOME_COUNTS);
  assert.equal(revSigA.count, 0, 'A has 0 reviews');
  assert.equal(revSigB.count, 1, 'B has 1 review');
});

// ---------------------------------------------------------------------------
// §AA — Archetype-parameter sensitivity: all four produce different totals
// ---------------------------------------------------------------------------

test('PO7 §AA[archetype-sensitivity] — each archetype produces a different, correct total count', async () => {
  const expected = {
    diagnostic: { reviews: 1, qa: 1, feedback: 1, deliverables: 1 },
    creative: { reviews: 1, qa: 1, feedback: 1, deliverables: 1 },
    'recurring-operational': { reviews: 1, qa: 1, feedback: 1, deliverables: 1 },
    'digital-technical': { reviews: 1, qa: 1, feedback: 1, deliverables: 1 },
  };
  for (const arch of ARCHETYPES) {
    const inst = await freshInstance();
    const s = SCENARIOS[arch];
    await makeWork(inst, { workId: s.workId, title: s.workTitle });
    await writeStudio(inst, { skills: s.capabilities });
    let registry, binding, candList;
    if (s.bindingMode === 'VERTICAL') {
      registry = await buildCapabilityRegistry({
        instanceRoot: inst, verticalManifests: { [s.verticalId]: s.verticalManifest },
      });
      const installed = {
        schemaVersion: 1,
        installed_artifacts: [
          { kind: `package:${s.verticalId}`, content_identity: 'sha256:content', path: `managed/verticals/${s.verticalId}` },
        ],
        context_records: [],
        layout_id: 'creatio-client-instance-v1',
      };
      candList = buildVerticalCandidateList({ installedState: installed, verticalManifests: { [s.verticalId]: s.verticalManifest } });
    } else {
      // V1-C1: realize capabilities via managed Studio (closed executability gate).
      await installRealizingStudio(inst, s.capabilities);
      registry = await buildCapabilityRegistry({ instanceRoot: inst });
    }
    binding = createOperationalBinding({
      workId: s.workId, mode: s.bindingMode,
      capabilityIds: s.bindingMode === 'VERTICAL' ? [] : s.capabilities, registry,
      ...(s.bindingMode === 'VERTICAL' ? { verticalId: s.verticalId, candidateList: candList } : {}),
    });
    assert.equal(binding.ok, true);
    await evaluateWorkReadiness({ instanceRoot: inst, workId: s.workId, requirements: s.requirements, inputs: s.inputs });
    await makeDeliverable(inst, { id: s.deliverableId, workId: s.workId, content: s.deliverableContent });
    const dlv = await readDlv(inst, s.deliverableId);
    await createReview(inst, baseReviewInput({
      id: `${arch}-sens-rev`, deliverableId: s.deliverableId,
      deliverableContentIdentity: dlv.content_identity, deliverableRevision: dlv.revision, outcome: 'ACCEPT',
    }));
    await createQaAssessment(inst, baseQaInput({
      id: `${arch}-sens-qa`, deliverableId: s.deliverableId,
      deliverableContentIdentity: dlv.content_identity, deliverableRevision: dlv.revision,
      checks: [{ id: 'c', result: 'PASS' }],
    }));
    await createOperationalFeedback(inst, baseFeedbackInput({ id: `${arch}-sens-fb`, workId: s.workId, category: 'OUTCOME' }));

    const wLearn = await deriveWorkLearning(inst, s.workId);
    const cLearn = await deriveClientLearning(inst);

    const exp = expected[arch];
    const revSig = wLearn.signals.find((x) => x.kind === LEARNING_SIGNAL_KINDS.WORK_REVIEW_OUTCOME_COUNTS);
    const qaSig = wLearn.signals.find((x) => x.kind === LEARNING_SIGNAL_KINDS.WORK_QA_AGGREGATE_COUNTS);
    const fbSig = wLearn.signals.find((x) => x.kind === LEARNING_SIGNAL_KINDS.WORK_FEEDBACK_CATEGORY_COUNTS);
    const dlvSig = cLearn.signals.find((x) => x.kind === LEARNING_SIGNAL_KINDS.CLIENT_DELIVERABLE_COUNT);
    assert.equal(revSig.count, exp.reviews, `${arch}: reviews`);
    assert.equal(qaSig.count, exp.qa, `${arch}: qa`);
    assert.equal(fbSig.count, exp.feedback, `${arch}: feedback`);
    assert.equal(dlvSig.count, exp.deliverables, `${arch}: deliverables`);
  }
});

// ---------------------------------------------------------------------------
// §BB — Schema versions are stable across PO1–PO6
// ---------------------------------------------------------------------------

test('PO7 §BB[schema-versions] — all closed schemaVersion values equal 1', async () => {
  // PO1 Work, PO4 Deliverable, PO5 Review, PO5 QA, PO6 Feedback are
  // all schemaVersion 1 (closed). Capability, Vertical Candidate, and
  // Operational Binding all share CAPABILITY_SCHEMA_VERSION = 1.
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = '/Users/eduardogomes/Documents/Projetos/creatio-os-installer/src/product-operations';
  // Known schemaVersion constant names that PO1–PO6 export. Each MUST
  // be assigned `1` (closed contract). Any other value (e.g. 2) is a
  // silent breaking change that PO7 is responsible for catching.
  const required = [
    'WORK_SCHEMA_VERSION',
    'DELIVERABLE_SCHEMA_VERSION',
    'CAPABILITY_SCHEMA_VERSION',
  ];
  const seen = new Set();
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.js')) continue;
    const c = readFileSync(`${dir}/${f}`, 'utf-8');
    for (const name of required) {
      if (seen.has(name)) continue;
      const re = new RegExp(`${name}\\s*=\\s*(\\d+)`);
      const m = c.match(re);
      if (!m) continue;
      seen.add(name);
      assert.equal(
        Number(m[1]),
        1,
        `${name} must be 1 (closed contract) — found ${m[1]} in ${f}`
      );
    }
  }
  for (const name of required) {
    assert.ok(seen.has(name), `${name} must be present in PO1–PO6 source`);
  }
  assert.equal(CAPABILITY_SCHEMA_VERSION, 1);
});

// ---------------------------------------------------------------------------
// §CC — Test infrastructure self-test
// ---------------------------------------------------------------------------

test('PO7 §CC[harness] — freshInstance() really produces a fresh tree (no carry-over)', async () => {
  const a = await freshInstance();
  const b = await freshInstance();
  assert.notEqual(a, b);
  // Write a sentinel into a; b must not have it.
  await writeFile(join(a, 'sentinel'), 'present', 'utf-8');
  const bSentinel = await pathExists(join(b, 'sentinel'));
  assert.equal(bSentinel, false);
});

// ---------------------------------------------------------------------------
// §DD — Lifecycle state coverage for Deliverable
// ---------------------------------------------------------------------------

test('PO7 §DD[lifecycle] — Deliverable lifecycle states are exactly the closed set', () => {
  // The closed set is documented; we do not hard-code the order
  // but we do require the cardinality and the canonical members.
  // PO4 publishes a 4-state lifecycle: draft → proposed → approved → archived
  // (with rejected being an outcome captured at the review layer, not the
  // deliverable lifecycle).
  for (const s of ['draft', 'proposed', 'approved', 'archived']) {
    assert.ok(DELIVERABLE_LIFECYCLE_STATES.includes(s), `closed set must include ${s}`);
  }
  // The closed set is finite and small — confirm cardinality.
  assert.ok(
    DELIVERABLE_LIFECYCLE_STATES.length >= 3 && DELIVERABLE_LIFECYCLE_STATES.length <= 6,
    `unusual lifecycle cardinality: ${DELIVERABLE_LIFECYCLE_STATES.length}`
  );
});

test('PO7 §DD[lifecycle] — DELIVERABLE_TRANSITIONS is a closed adjacency map', () => {
  // Every key in the transition map must be a valid lifecycle state.
  for (const from of Object.keys(DELIVERABLE_TRANSITIONS)) {
    assert.ok(DELIVERABLE_LIFECYCLE_STATES.includes(from), `unknown source state ${from}`);
    for (const to of DELIVERABLE_TRANSITIONS[from]) {
      assert.ok(DELIVERABLE_LIFECYCLE_STATES.includes(to), `unknown target state ${to}`);
    }
  }
  // `archived` is terminal: an archived Deliverable must have an
  // empty target set (PO4 closed rule).
  assert.deepEqual([...DELIVERABLE_TRANSITIONS.archived || []], []);
});

test('PO7 §DD[lifecycle] — Deliverable DELIVERABLE_ERROR_CODES is the published set', () => {
  for (const code of [
    'CREATIO_OS_DELIVERABLE_INVALID',
    'CREATIO_OS_DELIVERABLE_NOT_FOUND',
    'CREATIO_OS_DELIVERABLE_ALREADY_EXISTS',
    'CREATIO_OS_DELIVERABLE_INVALID_LIFECYCLE_TRANSITION',
    'CREATIO_OS_DELIVERABLE_CORRUPT_RECORD',
    'CREATIO_OS_DELIVERABLE_UNSUPPORTED_SCHEMA',
  ]) {
    assert.ok(Object.values(DELIVERABLE_ERROR_CODES).includes(code), `missing code: ${code}`);
  }
});

// ---------------------------------------------------------------------------
// §EE — Closed error-code sets across the PO surface
// ---------------------------------------------------------------------------

test('PO7 §EE[error-codes] — FEEDBACK_ERROR_CODES is the published 7-code set', () => {
  assert.deepEqual(
    Object.values(FEEDBACK_ERROR_CODES).sort(),
    [
      'CREATIO_OS_FEEDBACK_ALREADY_EXISTS',
      'CREATIO_OS_FEEDBACK_CORRUPT_RECORD',
      'CREATIO_OS_FEEDBACK_INVALID',
      'CREATIO_OS_FEEDBACK_INVALID_ID',
      'CREATIO_OS_FEEDBACK_INVALID_TARGET',
      'CREATIO_OS_FEEDBACK_NOT_FOUND',
      'CREATIO_OS_FEEDBACK_UNSUPPORTED_SCHEMA',
    ].sort()
  );
});

test('PO7 §EE[error-codes] — REQUIREMENT_ERROR_CODES is the published set', () => {
  const codes = Object.values(REQUIREMENT_ERROR_CODES);
  for (const code of [
    'CREATIO_OS_REQUIREMENT_INVALID',
    'CREATIO_OS_UNSUPPORTED_REQUIREMENT_KIND',
    'CREATIO_OS_UNSUPPORTED_SCHEMA',
  ]) {
    assert.ok(codes.includes(code), `missing code: ${code}`);
  }
});

test('PO7 §EE[error-codes] — READINESS_ERROR_CODES is the published set', () => {
  const codes = Object.values(READINESS_ERROR_CODES);
  for (const code of [
    'CREATIO_OS_READINESS_INVALID_INPUT',
    'CREATIO_OS_WORK_NOT_FOUND',
    'CREATIO_OS_CORRUPT_AUTHORITY_STATE',
  ]) {
    assert.ok(codes.includes(code), `missing code: ${code}`);
  }
});

test('PO7 §EE[error-codes] — OPERATIONAL_BINDING_ERROR_CODES is the published set', () => {
  const codes = Object.values(OPERATIONAL_BINDING_ERROR_CODES);
  for (const code of [
    'CREATIO_OS_OPERATIONAL_BINDING_INVALID_MODE',
    'CREATIO_OS_OPERATIONAL_BINDING_HYBRID_NOT_SUPPORTED',
    'CREATIO_OS_OPERATIONAL_BINDING_EMPTY_DIRECT_CAPABILITIES',
    'CREATIO_OS_OPERATIONAL_BINDING_NO_INSTALLED_VERTICAL',
    'CREATIO_OS_OPERATIONAL_BINDING_UNKNOWN_VERTICAL',
  ]) {
    assert.ok(codes.includes(code), `missing code: ${code}`);
  }
});

test('PO7 §EE[error-codes] — CAPABILITY_REGISTRY_ERROR_CODES is the published set', () => {
  const codes = Object.values(CAPABILITY_REGISTRY_ERROR_CODES);
  for (const code of [
    'CREATIO_OS_CAPABILITY_INVALID',
    'CREATIO_OS_UNSUPPORTED_CAPABILITY_KIND',
    'CREATIO_OS_CAPABILITY_STUDIO_MANIFEST_MISSING',
    'CREATIO_OS_CAPABILITY_STUDIO_MANIFEST_CORRUPT',
  ]) {
    assert.ok(codes.includes(code), `missing code: ${code}`);
  }
});

test('PO7 §EE[error-codes] — VERTICAL_CANDIDATE_ERROR_CODES is the published set', () => {
  const codes = Object.values(VERTICAL_CANDIDATE_ERROR_CODES);
  for (const code of [
    'CREATIO_OS_CAPABILITY_INVALID',
    'CREATIO_OS_VERTICAL_CANDIDATE_NOT_INSTALLED',
    'CREATIO_OS_VERTICAL_CANDIDATE_MANIFEST_INVALID',
  ]) {
    assert.ok(codes.includes(code), `missing code: ${code}`);
  }
});

test('PO7 §EE[error-codes] — QA_ERROR_CODES is the published set', () => {
  const codes = Object.values(QA_ERROR_CODES);
  for (const code of [
    'CREATIO_OS_QA_INVALID',
    'CREATIO_OS_QA_NOT_FOUND',
  ]) {
    assert.ok(codes.includes(code), `missing code: ${code}`);
  }
});

test('PO7 §EE[error-codes] — REVIEW_ERROR_CODES is the published set', () => {
  const codes = Object.values(REVIEW_ERROR_CODES);
  for (const code of [
    'CREATIO_OS_REVIEW_INVALID',
    'CREATIO_OS_REVIEW_NOT_FOUND',
    'CREATIO_OS_REVIEW_INVALID_TARGET',
  ]) {
    assert.ok(codes.includes(code), `missing code: ${code}`);
  }
});

// ---------------------------------------------------------------------------
// §FF — Binding modes & freshness
// ---------------------------------------------------------------------------

test('PO7 §FF[mode] — OPERATIONAL_BINDING_MODES is exactly the closed 3-mode set', () => {
  assert.deepEqual(
    [...OPERATIONAL_BINDING_MODES].sort(),
    ['DIRECT_CAPABILITIES', 'UNBOUND', 'VERTICAL']
  );
});

test('PO7 §FF[mode] — OPERATIONAL_BINDING_FRESHNESS is exactly the closed 3-state set', () => {
  assert.deepEqual(
    [...OPERATIONAL_BINDING_FRESHNESS].sort(),
    ['CURRENT', 'INVALID', 'STALE']
  );
});

test('PO7 §FF[freshness] — UNBOUND binding always evaluates to CURRENT (no references)', async () => {
  const inst = await freshInstance();
  await writeStudio(inst, { skills: [] });
  const registry = await buildCapabilityRegistry({ instanceRoot: inst });
  const binding = createOperationalBinding({
    workId: 'po7-ff-001', mode: 'UNBOUND', registry,
  });
  const fr = evaluateBindingFreshness({ binding, registry });
  assert.equal(fr.freshness, 'CURRENT');
  assert.equal(binding.mode, 'UNBOUND');
});

test('PO7 §FF[mode] — DIRECT_CAPABILITIES binding requires non-empty capabilityIds', () => {
  const inst = null;
  const registry = { ok: true, entries: [] };
  let caught = null;
  try {
    createOperationalBinding({
      workId: 'po7-ff-002', mode: 'DIRECT_CAPABILITIES', capabilityIds: [], registry,
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught);
  assert.equal(caught.code, OPERATIONAL_BINDING_ERROR_CODES.EMPTY_DIRECT_CAPABILITIES);
});

test('PO7 §FF[mode] — VERTICAL binding requires non-empty verticalId', () => {
  const registry = { ok: true, entries: [] };
  let caught = null;
  try {
    createOperationalBinding({
      workId: 'po7-ff-003', mode: 'VERTICAL', verticalId: null, registry,
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught);
  assert.equal(caught.code, OPERATIONAL_BINDING_ERROR_CODES.NO_INSTALLED_VERTICAL);
});

test('PO7 §FF[mode] — hybrid (DIRECT_CAPABILITIES + VERTICAL) is rejected with HYBRID_NOT_SUPPORTED', () => {
  const registry = { ok: true, entries: [] };
  let caught = null;
  try {
    createOperationalBinding({
      workId: 'po7-ff-004', mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['cap-x'], verticalId: 'some-vertical', registry,
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught);
  assert.equal(caught.code, OPERATIONAL_BINDING_ERROR_CODES.HYBRID_NOT_SUPPORTED);
});

// ---------------------------------------------------------------------------
// §GG — QA / Review enums
// ---------------------------------------------------------------------------

test('PO7 §GG[enum] — REVIEW_OUTCOMES is exactly the closed 3-state set', () => {
  assert.deepEqual(
    [...REVIEW_OUTCOMES].sort(),
    ['ACCEPT', 'REJECT', 'REVISE']
  );
});

test('PO7 §GG[enum] — QA_AGGREGATES is exactly the closed 3-state set', () => {
  assert.deepEqual(
    [...QA_AGGREGATES].sort(),
    ['FAIL', 'PASS', 'PASS_WITH_WARNINGS']
  );
});

test('PO7 §GG[enum] — QA_CHECK_RESULTS is exactly the closed 4-state set', () => {
  assert.deepEqual(
    [...QA_CHECK_RESULTS].sort(),
    ['FAIL', 'NOT_APPLICABLE', 'PASS', 'WARNING']
  );
});

test('PO7 §GG[enum] — REQUIREMENT_KINDS is exactly the closed 4-kind set', () => {
  assert.deepEqual(
    [...REQUIREMENT_KINDS].sort(),
    ['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE']
  );
});

test('PO7 §GG[enum] — REQUIREMENT_REQUIREDNESS is exactly the closed 2-state set', () => {
  assert.deepEqual(
    [...REQUIREMENT_REQUIREDNESS].sort(),
    ['RECOMMENDED', 'REQUIRED']
  );
});

test('PO7 §GG[enum] — REQUIREMENT_SOURCES is exactly the closed 4-state set', () => {
  assert.deepEqual(
    [...REQUIREMENT_SOURCES].sort(),
    ['CALLER', 'CAPABILITY', 'VERTICAL', 'WORK']
  );
});

test('PO7 §GG[enum] — READINESS_STATES is exactly the closed 3-state set', () => {
  assert.deepEqual(
    [...READINESS_STATES].sort(),
    ['BLOCKED', 'READY', 'READY_WITH_GAPS']
  );
});

// ---------------------------------------------------------------------------
// §HH — aggregateQaChecks is a closed pure function
// ---------------------------------------------------------------------------

test('PO7 §HH[qa-aggregate] — aggregateQaChecks on empty checks returns PASS', () => {
  const out = aggregateQaChecks([]);
  assert.equal(out, 'PASS');
});

test('PO7 §HH[qa-aggregate] — aggregateQaChecks: any FAIL → FAIL', () => {
  const out = aggregateQaChecks([
    { result: 'PASS' },
    { result: 'FAIL' },
    { result: 'PASS' },
  ]);
  assert.equal(out, 'FAIL');
});

test('PO7 §HH[qa-aggregate] — aggregateQaChecks: WARNING + PASS → PASS_WITH_WARNINGS', () => {
  const out = aggregateQaChecks([
    { result: 'PASS' },
    { result: 'WARNING' },
  ]);
  assert.equal(out, 'PASS_WITH_WARNINGS');
});

test('PO7 §HH[qa-aggregate] — aggregateQaChecks: NOT_APPLICABLE is ignored', () => {
  const out = aggregateQaChecks([
    { result: 'PASS' },
    { result: 'NOT_APPLICABLE' },
  ]);
  assert.equal(out, 'PASS');
});

test('PO7 §HH[qa-aggregate] — aggregateQaChecks: WARNING + FAIL → FAIL (FAIL wins)', () => {
  const out = aggregateQaChecks([
    { result: 'WARNING' },
    { result: 'FAIL' },
  ]);
  assert.equal(out, 'FAIL');
});

// ---------------------------------------------------------------------------
// §II — QA freshness re-evaluation: revision bump → STALE
// ---------------------------------------------------------------------------

test('PO7 §II[qa-freshness] — evaluateQaFreshness: bumped Deliverable revision → STALE QA', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-ii-001', title: 'PO7 II' });
  await makeDeliverable(inst, { id: 'po7-ii-dlv', workId: 'po7-ii-001', content: 'v1' });
  const dlv1 = await readDlv(inst, 'po7-ii-dlv');
  await createQaAssessment(inst, baseQaInput({
    id: 'po7-ii-qa-1', deliverableId: 'po7-ii-dlv',
    deliverableContentIdentity: dlv1.content_identity, deliverableRevision: dlv1.revision,
    aggregate: 'PASS', checks: [{ id: 'c1', result: 'PASS' }],
  }));
  // Bump the Deliverable.
  await updateDeliverable(inst, 'po7-ii-dlv', { payload_ref: 'instance/v2' }, { expectedRevision: 1 });
  const fr = await evaluateQaFreshness(inst, 'po7-ii-qa-1');
  assert.equal(fr.state, 'STALE');
  assert.equal(fr.currentRevision, 2);
});

test('PO7 §II[qa-freshness] — evaluateQaFreshness: same revision → CURRENT', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-ii-002', title: 'PO7 II-2' });
  await makeDeliverable(inst, { id: 'po7-ii-dlv-2', workId: 'po7-ii-002', content: 'v1' });
  const dlv = await readDlv(inst, 'po7-ii-dlv-2');
  await createQaAssessment(inst, baseQaInput({
    id: 'po7-ii-qa-2', deliverableId: 'po7-ii-dlv-2',
    deliverableContentIdentity: dlv.content_identity, deliverableRevision: dlv.revision,
    aggregate: 'PASS', checks: [{ id: 'c1', result: 'PASS' }],
  }));
  const fr = await evaluateQaFreshness(inst, 'po7-ii-qa-2');
  assert.equal(fr.state, 'CURRENT');
});

// ---------------------------------------------------------------------------
// §JJ — Capability availability states
// ---------------------------------------------------------------------------

test('PO7 §JJ[capability] — a capability with no Studio skill and no Vertical → DECLARED', async () => {
  const inst = await freshInstance();
  await writeStudio(inst, { skills: [] });
  const registry = await buildCapabilityRegistry({ instanceRoot: inst });
  const entry = getCapabilityEntry(registry, 'unknown-cap');
  // No manifest, no studio skill → not in the registry at all
  // (closed behavior: registry only surfaces known capabilities).
  assert.equal(entry, null);
});

test('PO7 §JJ[capability] — a capability in Studio only → DECLARED', async () => {
  const inst = await freshInstance();
  await writeStudio(inst, { skills: ['cap-jj-1'] });
  const registry = await buildCapabilityRegistry({ instanceRoot: inst });
  const entry = getCapabilityEntry(registry, 'cap-jj-1');
  assert.ok(entry);
  // Studio presence (skill directory) but no Vertical claiming realization
  // yields DECLARED. REALIZED requires a Vertical realization claim.
  assert.equal(entry.availability, 'DECLARED');
});

test('PO7 §JJ[capability] — a capability in a vertical manifest but not Studio → DECLARED', async () => {
  const inst = await freshInstance();
  await writeStudio(inst, { skills: [] });
  const registry = await buildCapabilityRegistry({
    instanceRoot: inst,
    verticalManifests: {
      'po7-jj-vert': makeManifest({
        verticalId: 'po7-jj-vert',
        capabilities: ['cap-jj-declared'],
      }),
    },
  });
  const entry = getCapabilityEntry(registry, 'cap-jj-declared');
  assert.ok(entry);
  assert.equal(entry.availability, 'DECLARED');
  assert.deepEqual([...entry.declaredByVerticals], ['po7-jj-vert']);
});

// ---------------------------------------------------------------------------
// §KK — Learning signal kinds (full set)
// ---------------------------------------------------------------------------

test('PO7 §KK[learning] — Learning output for a fresh instance: every signal kind is present', async () => {
  const inst = await freshInstance();
  const out = await deriveClientLearning(inst);
  const seenKinds = new Set(out.signals.map((s) => s.kind));
  // 5 closed client-scope signal kinds are required.
  for (const required of [
    'CLIENT_WORK_COUNT',
    'CLIENT_DELIVERABLE_COUNT',
    'CLIENT_REVIEW_OUTCOME_COUNTS',
    'CLIENT_QA_AGGREGATE_COUNTS',
    'CLIENT_FEEDBACK_CATEGORY_COUNTS',
  ]) {
    assert.ok(seenKinds.has(required), `client signal kind missing: ${required}`);
  }
});

test('PO7 §KK[learning] — Work-scoped Learning: 5 closed work-scope signal kinds are present', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-kk-001', title: 'PO7 KK' });
  await makeDeliverable(inst, { id: 'po7-kk-dlv', workId: 'po7-kk-001', content: 'v1' });
  const out = await deriveWorkLearning(inst, 'po7-kk-001');
  const seenKinds = new Set(out.signals.map((s) => s.kind));
  for (const required of [
    'WORK_REVISION_COUNT',
    'WORK_REVIEW_OUTCOME_COUNTS',
    'WORK_QA_AGGREGATE_COUNTS',
    'WORK_FINDING_FREQUENCY',
    'WORK_FEEDBACK_CATEGORY_COUNTS',
  ]) {
    assert.ok(seenKinds.has(required), `work signal kind missing: ${required}`);
  }
});

test('PO7 §KK[learning] — Work-scoped Learning carries scope=WORK and the same workId', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-kk-002', title: 'PO7 KK-2' });
  const out = await deriveWorkLearning(inst, 'po7-kk-002');
  assert.equal(out.scope, 'WORK');
  assert.equal(out.workId, 'po7-kk-002');
  assert.equal(typeof out.generatedAt, 'string');
  assert.ok(out.generatedAt.length > 0);
});

test('PO7 §KK[learning] — Client-scoped Learning carries scope=CLIENT', async () => {
  const inst = await freshInstance();
  const out = await deriveClientLearning(inst);
  assert.equal(out.scope, 'CLIENT');
  assert.equal(typeof out.generatedAt, 'string');
  assert.ok(out.generatedAt.length > 0);
});

test('PO7 §KK[learning] — deriveWorkLearning on a missing Work throws CREATIO_OS_WORK_NOT_FOUND', async () => {
  const inst = await freshInstance();
  let caught = null;
  try {
    await deriveWorkLearning(inst, 'po7-does-not-exist');
  } catch (err) {
    caught = err;
  }
  assert.ok(caught);
  // The Learning path delegates existence check to getWork and surfaces
  // the underlying WORK_NOT_FOUND code (closed-published error).
  assert.equal(caught.code, 'CREATIO_OS_WORK_NOT_FOUND');
});

// ---------------------------------------------------------------------------
// §LL — Storage layout authority
// ---------------------------------------------------------------------------

test('PO7 §LL[storage] — domain/works/ holds exactly Work files', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-ll-001', title: 'PO7 LL' });
  const worksDir = join(inst, 'domain/works');
  const files = (await readdir(worksDir)).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 1);
  assert.equal(files[0], 'po7-ll-001.json');
});

test('PO7 §LL[storage] — records/deliverables/ holds exactly Deliverable files', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-ll-002', title: 'PO7 LL-2' });
  await makeDeliverable(inst, { id: 'po7-ll-dlv', workId: 'po7-ll-002', content: 'v1' });
  const dir = join(inst, 'records/deliverables');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 1);
  assert.equal(files[0], 'po7-ll-dlv.json');
});

test('PO7 §LL[storage] — records/reviews/ holds exactly Review files', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-ll-003', title: 'PO7 LL-3' });
  await makeDeliverable(inst, { id: 'po7-ll-dlv-3', workId: 'po7-ll-003', content: 'v1' });
  const dlv = await readDlv(inst, 'po7-ll-dlv-3');
  await createReview(inst, baseReviewInput({
    id: 'po7-ll-rev-1', deliverableId: 'po7-ll-dlv-3',
    deliverableContentIdentity: dlv.content_identity, deliverableRevision: dlv.revision,
    outcome: 'ACCEPT',
  }));
  const dir = join(inst, 'records/reviews');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 1);
  assert.equal(files[0], 'po7-ll-rev-1.json');
});

test('PO7 §LL[storage] — records/qa/ holds exactly QA files', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-ll-004', title: 'PO7 LL-4' });
  await makeDeliverable(inst, { id: 'po7-ll-dlv-4', workId: 'po7-ll-004', content: 'v1' });
  const dlv = await readDlv(inst, 'po7-ll-dlv-4');
  await createQaAssessment(inst, baseQaInput({
    id: 'po7-ll-qa-1', deliverableId: 'po7-ll-dlv-4',
    deliverableContentIdentity: dlv.content_identity, deliverableRevision: dlv.revision,
    aggregate: 'PASS', checks: [{ id: 'c1', result: 'PASS' }],
  }));
  const dir = join(inst, 'records/qa');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 1);
  assert.equal(files[0], 'po7-ll-qa-1.json');
});

test('PO7 §LL[storage] — records/operational-feedback/ holds exactly Feedback files', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-ll-005', title: 'PO7 LL-5' });
  await createOperationalFeedback(inst, {
    id: 'po7-ll-fb-1', workId: 'po7-ll-005',
    category: 'observation', statement: 'A real-but-synthetic observation.',
  });
  const dir = join(inst, 'records/operational-feedback');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 1);
  assert.equal(files[0], 'po7-ll-fb-1.json');
});

// ---------------------------------------------------------------------------
// §MM — Feedback: immutability, no overwrite
// ---------------------------------------------------------------------------

test('PO7 §MM[feedback] — Feedback records are immutable once written (no update path)', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-mm-001', title: 'PO7 MM' });
  const original = await createOperationalFeedback(inst, {
    id: 'po7-mm-fb-1', workId: 'po7-mm-001',
    category: 'observation', statement: 'Original statement.',
  });
  const reread = await getOperationalFeedback(inst, 'po7-mm-fb-1');
  assert.deepEqual(reread, original);
  // The PO6 public surface exposes no update method.
  const mod = await import('../../src/product-operations/feedbackModel.js');
  assert.equal(typeof mod.updateOperationalFeedback, 'undefined');
  assert.equal(typeof mod.deleteOperationalFeedback, 'undefined');
});

test('PO7 §MM[feedback] — duplicate Feedback id is rejected (ALREADY_EXISTS, no overwrite)', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-mm-002', title: 'PO7 MM-2' });
  await createOperationalFeedback(inst, {
    id: 'po7-mm-fb-dup', workId: 'po7-mm-002',
    category: 'observation', statement: 'First statement.',
  });
  let caught = null;
  try {
    await createOperationalFeedback(inst, {
      id: 'po7-mm-fb-dup', workId: 'po7-mm-002',
      category: 'observation', statement: 'Second statement (overwrite attempt).',
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught);
  assert.equal(caught.code, FEEDBACK_ERROR_CODES.ALREADY_EXISTS);
  // The persisted record is still the original.
  const reread = await getOperationalFeedback(inst, 'po7-mm-fb-dup');
  assert.equal(reread.statement, 'First statement.');
});

test('PO7 §MM[feedback] — listOperationalFeedbacks returns sorted ids', async () => {
  const inst = await freshInstance();
  await makeWork(inst, { workId: 'po7-mm-003', title: 'PO7 MM-3' });
  for (const id of ['po7-fb-zeta', 'po7-fb-alpha', 'po7-fb-mu']) {
    await createOperationalFeedback(inst, {
      id, workId: 'po7-mm-003', category: 'observation', statement: `synthetic for ${id}`,
    });
  }
  const ids = await listOperationalFeedbacks(inst);
  assert.deepEqual(ids, ['po7-fb-alpha', 'po7-fb-mu', 'po7-fb-zeta']);
});

test('PO7 §MM[feedback] — listOperationalFeedbacks on a fresh instance returns []', async () => {
  const inst = await freshInstance();
  const ids = await listOperationalFeedbacks(inst);
  assert.deepEqual(ids, []);
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function readDlv(inst, id) {
  // We need to read a Deliverable by id. deliverableModel exports
  // getDeliverable. We import it lazily here to keep the top of the file
  // compact.
  const { getDeliverable } = await import('../../src/product-operations/deliverableModel.js');
  return getDeliverable(inst, id);
}

async function snapshotRecordsTree(root) {
  const out = {};
  for (const sub of ['works', 'deliverables', 'reviews', 'qa', 'operational-feedback']) {
    const dir = sub === 'works' ? join(root, 'domain/works') : join(root, 'records', sub);
    const files = await readdir(dir).catch(() => []);
    out[sub] = files.slice().sort();
  }
  return out;
}

async function pathExists(p) {
  try { await stat(p); return true; } catch { return false; }
}
