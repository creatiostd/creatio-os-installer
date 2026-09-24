import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');

async function loadRegistry(name) {
  return yaml.load(await readFile(join(intelligenceRoot, 'registry', name), 'utf8'));
}

test('every Golden Task has exactly one governed human-review package', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  const adaptiveGolden = await loadRegistry('agency-adaptive-golden-task-registry.yaml');
  const reviews = await loadRegistry('agency-golden-task-review-registry.yaml');
  const allTasks = [...golden.tasks, ...adaptiveGolden.tasks];
  assert.deepEqual(reviews.packages.map(({ task_id }) => task_id).sort(), allTasks.map(({ task_id }) => task_id).sort());
  assert.equal(new Set(reviews.packages.map(({ task_id }) => task_id)).size, reviews.packages.length);
  for (const entry of reviews.packages) {
    assert.ok(reviews.package_statuses.includes(entry.status));
    assert.equal((await stat(join(intelligenceRoot, entry.package_ref))).isFile(), true);
    if (entry.preflight_ref) assert.equal((await stat(join(intelligenceRoot, entry.preflight_ref))).isFile(), true);
    if (['approved', 'promoted'].includes(entry.status)) assert.equal((await stat(join(intelligenceRoot, entry.review_record_ref))).isFile(), true);
    if (entry.status === 'promoted') assert.equal((await stat(join(intelligenceRoot, entry.promotion_record_ref))).isFile(), true);
    if (entry.review_request_ref) assert.equal((await stat(join(intelligenceRoot, entry.review_request_ref))).isFile(), true);
  }
});

test('review authority defines the closed eight-criterion human gate', async () => {
  const reviews = await loadRegistry('agency-golden-task-review-registry.yaml');
  assert.equal(reviews.criteria.length, 8);
  assert.equal(new Set(reviews.criteria).size, 8);
  assert.deepEqual(reviews.criterion_verdicts, ['PASS', 'REVISE', 'BLOCK']);
  assert.deepEqual(reviews.review_verdicts, ['APPROVE', 'REVISE', 'BLOCK']);
});

test('package presentation reflects review state without claiming calibration', async () => {
  const reviews = await loadRegistry('agency-golden-task-review-registry.yaml');
  for (const entry of reviews.packages) {
    const source = await readFile(join(intelligenceRoot, entry.package_ref), 'utf8');
    if (entry.status === 'pending') assert.ok(source.includes('PENDING HUMAN REVIEW'));
    if (entry.status === 'approved') assert.ok(source.includes('APPROVED — PROMOTION CANDIDATE'));
    if (entry.status === 'promoted') assert.ok(source.includes('PROMOTED — HUMAN-REVIEWED'));
    assert.ok(source.includes('não calibra'));
  }
});

test('every promoted package preserves its fingerprint-bound decision and separate promotion record', async () => {
  const reviews = await loadRegistry('agency-golden-task-review-registry.yaml');
  const promoted = reviews.packages.filter(({ status }) => status === 'promoted');
  assert.deepEqual(promoted.map(({ task_id }) => task_id), [
    'gt-brand-strategy-001',
    'gt-recurring-content-001',
    'gt-campaign-development-001',
    'gt-digital-experience-001',
    'gt-competitive-intelligence-001',
    'gt-performance-learning-001',
  ]);
  for (const approved of promoted) {
    const decision = yaml.load(await readFile(join(intelligenceRoot, approved.review_record_ref), 'utf8'));
    const promotion = yaml.load(await readFile(join(intelligenceRoot, approved.promotion_record_ref), 'utf8'));
    assert.equal(decision.task_fingerprint, promotion.pre_promotion_fingerprint);
    assert.equal(decision.verdict, 'APPROVE');
    assert.equal(decision.criteria.length, 8);
    assert.ok(decision.criteria.every(({ verdict }) => verdict === 'PASS'));
    assert.equal(decision.promotion_candidate, true);
    assert.equal(decision.automatic_promotion_performed, false);
  }
  const pending = reviews.packages.filter(({ status }) => status === 'pending');
  assert.deepEqual(pending, []);
});

test('Studio manifest exposes the Golden Task review authorities', async () => {
  const documents = [];
  yaml.loadAll(await readFile(join(intelligenceRoot, 'MANIFEST.yaml'), 'utf8'), (document) => {
    if (document) documents.push(document);
  });
  const [manifest] = documents;
  assert.ok(manifest.required_references.includes('contracts/agency-golden-task-review.contract.md'));
  assert.ok(manifest.required_references.includes('registry/agency-golden-task-review-registry.yaml'));
  assert.ok(manifest.required_references.includes('contracts/agency-golden-task-promotion.contract.md'));
});
