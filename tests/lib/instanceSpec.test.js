import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, stat, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  CREATIO_INSTANCE_SPEC,
  CANONICAL_CONTEXT_GROUPS,
  scaffoldInstance,
} from '../../src/lib/instanceSpec.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// W5: canonical context templates are now authoritative under
// studio/context-templates/. The renderer in src/lib/instanceSpec.js
// reads from the Studio source — no duplicate editable copy under
// src/templates/.
const templatesDir = join(__dirname, '..', '..', 'studio', 'context-templates');

test('W3 spec includes the canonical roots plus governance and Agency Evaluation runtime roots', () => {
  const dirs = CREATIO_INSTANCE_SPEC.filter((e) => !e.files).map((e) => e.dir);
  assert.deepEqual(
    dirs.sort(),
    [
      'derived', 'domain', 'domain/assets', 'domain/campaigns',
      'domain/channels', 'domain/canonical-context', 'domain/memory',
      'domain/projects', 'domain/references', 'domain/source-material',
      'intake', 'managed', 'records', 'runtime',
      // W9 — INTAKE + EVIDENCE substructure.
      'derived/evidence-index',
      'intake/context-inputs',
      'intake/history',
      'intake/inventory',
      'intake/sources',
      'records/annotations',
      'records/evidence/interpretations',
      'records/evidence/observations',
      'records/evidence/source',
      // W10 — GOVERNANCE substructure. Promotion is the ONLY
      // operation that writes to domain/canonical-context/. These
      // four roots are the durable home of candidate/decision/
      // approval/promotion records.
      'records/approvals',
      'records/context/candidates',
      'records/context/history',
      'records/decisions',
      // PO4 — DELIVERABLE storage. PO4 owns this directory; no
      // other Wave writes to it. The row is mkdir-only on fresh
      // init; the PO4 module lazy-creates on first
      // createDeliverable.
      'records/deliverables',
      // PO5 — REVIEW / QA storage. PO5 owns these two records
      // roots: reviews/ holds immutable Review history; qa/ holds
      // immutable QA Assessment history. Both target the exact
      // (deliverableId, content_identity, revision) triple.
      'records/qa',
      'records/reviews',
      // PO6 — OPERATIONAL FEEDBACK storage. PO6 owns this single
      // root: operational-feedback/ holds immutable, append-only
      // source-of-truth records (per-Feedback schemaVersion=1).
      // Derived Learning is on-demand and is NOT persisted anywhere.
      'records/operational-feedback',
      // Agency evaluation runtime records.
      'records/evaluations/benchmarks',
      'records/evaluations/calibrations',
      'records/evaluations/golden-task-reviews',
      'records/evaluations/profile-promotions',
      'records/evaluations/runs',
      'records/agency/adaptive-bindings',
    ].sort()
  );
});

test('W3 spec includes 15 canonical templates across 3 groups', () => {
  const totalFiles = CANONICAL_CONTEXT_GROUPS.reduce(
    (n, g) => n + g.files.length, 0
  );
  assert.equal(totalFiles, 15, 'expected 15 canonical files');
  assert.equal(CANONICAL_CONTEXT_GROUPS.length, 3);
  const groups = CANONICAL_CONTEXT_GROUPS.map((g) => g.group);
  assert.deepEqual(groups.sort(), ['brand', 'design-system', 'strategy']);
});

test('scaffoldInstance creates the 6 generic structural roots', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });

  const roots = ['managed', 'domain', 'records', 'intake', 'derived', 'runtime'];
  for (const root of roots) {
    const s = await stat(join(target, root));
    assert.ok(s.isDirectory(), `${root}/ must exist`);
  }
});

test('scaffoldInstance creates runtime/materialized/ subdir', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });
  const s = await stat(join(target, 'runtime', 'materialized'));
  assert.ok(s.isDirectory());
});

test('scaffoldInstance creates the 8 domain subroots', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });
  const subroots = [
    'domain/canonical-context',
    'domain/source-material',
    'domain/projects',
    'domain/campaigns',
    'domain/assets',
    'domain/references',
    'domain/channels',
    'domain/memory',
  ];
  for (const sub of subroots) {
    const s = await stat(join(target, sub));
    assert.ok(s.isDirectory(), `${sub}/ must exist`);
  }
});

test('scaffoldInstance renders all 15 canonical-context files', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test', brand: 'Test Brand' } },
  });

  for (const { group, files } of CANONICAL_CONTEXT_GROUPS) {
    for (const file of files) {
      const path = join(target, 'domain', 'canonical-context', group, file);
      const content = await readFile(path, 'utf-8');
      assert.ok(content.length > 0, `${path} must be non-empty`);
    }
  }
});

test('W9: scaffoldInstance materializes records/evidence/, records/annotations/, intake/, derived/evidence-index/', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });
  const w9 = [
    'records/evidence/source',
    'records/evidence/observations',
    'records/evidence/interpretations',
    'records/annotations',
    'intake/sources',
    'intake/inventory',
    'intake/history',
    'intake/context-inputs',
    'derived/evidence-index',
  ];
  for (const sub of w9) {
    const s = await stat(join(target, sub));
    assert.ok(s.isDirectory(), `${sub}/ must exist`);
  }
});

test('W10: scaffoldInstance materializes the 4 governance roots (candidates/history/decisions/approvals)', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });
  const w10 = [
    'records/context/candidates',
    'records/context/history',
    'records/decisions',
    'records/approvals',
  ];
  for (const sub of w10) {
    const s = await stat(join(target, sub));
    assert.ok(s.isDirectory(), `${sub}/ must exist`);
  }
});

test('PO4: scaffoldInstance materializes records/deliverables/ (Deliverable storage root)', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });
  const s = await stat(join(target, 'records', 'deliverables'));
  assert.ok(s.isDirectory(), 'records/deliverables/ must exist after fresh init');
});

test('PO5: scaffoldInstance materializes records/reviews/ and records/qa/ (Review/QA storage roots)', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });
  for (const sub of ['records/reviews', 'records/qa']) {
    const s = await stat(join(target, ...sub.split('/')));
    assert.ok(s.isDirectory(), `${sub}/ must exist after fresh init`);
  }
});

test('PO6: scaffoldInstance materializes records/operational-feedback/ (Operational Feedback storage root)', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });
  const s = await stat(join(target, 'records', 'operational-feedback'));
  assert.ok(
    s.isDirectory(),
    'records/operational-feedback/ must exist after fresh init'
  );
});

test('Agency Evaluation: scaffoldInstance materializes all runtime record roots', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });
  for (const sub of [
    'records/evaluations/runs',
    'records/evaluations/benchmarks',
    'records/evaluations/golden-task-reviews',
    'records/evaluations/calibrations',
    'records/evaluations/profile-promotions',
    'records/agency/adaptive-bindings',
  ]) {
    const s = await stat(join(target, ...sub.split('/')));
    assert.ok(s.isDirectory(), `${sub}/ must exist after fresh init`);
  }
});

test('PO6: spec does NOT create a derived/learning/ root (Learning is on-demand in V1)', () => {
  const dirs = CREATIO_INSTANCE_SPEC.filter((e) => !e.files).map((e) => e.dir);
  assert.ok(
    !dirs.includes('derived/learning'),
    'derived/learning/ must not be in the fresh-install spec (PO6 V1 does not persist Derived Learning)'
  );
});
