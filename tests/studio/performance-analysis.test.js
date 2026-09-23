// performance-analysis capability — Studio artifacts contract test.
// Spec: docs/superpowers/specs/2026-09-22-performance-report-design.md §8
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  buildCapabilityRegistry,
  getCapabilityEntry,
} from '../../src/product-operations/capabilityRegistry.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const UNIVERSAL_STANDARDS = ['evidence-before-assertion', 'context-grounded', 'human-checkpoint-always'];
const METHOD_PATH = 'studio/methods/platform-metrics-analysis.md';
const REPORT_TEMPLATE_PATH = 'studio/templates/performance-report.template.md';
const INSIGHTS_TEMPLATE_PATH = 'studio/templates/performance-insights.template.md';
const SKILL_PATH = 'studio/skills/performance-analysis/SKILL.md';
const AGENT_PATH = 'studio/agents/performance-analyst.agent.yaml';
const QA_PATH = 'studio/qa/performance-report-qa-criteria.md';

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function readText(rel) {
  return readFile(join(repoRoot, rel), 'utf-8');
}

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, 'file must open with a YAML frontmatter block');
  return yaml.load(m[1]);
}

test('[4b] method platform-metrics-analysis declares the confidence rule and the publication ledger', async () => {
  const text = await readText(METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'platform-metrics-analysis');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['platform-performance-report']);
  assert.deepEqual(fm.applies_to_agents, ['performance-analyst']);
  for (const level of ['alta', 'média', 'baixa']) {
    assert.match(text, new RegExp(`^\\|\\s*${level}\\s*\\|`, 'm'), `confidence row "${level}" missing`);
  }
  assert.ok(text.includes('publications.yaml'), 'ledger file name must be declared');
  for (const field of ['piece_ref', 'channel', 'platform_post_ref', 'published_at', 'recorded_by']) {
    assert.match(text, new RegExp(`^\\s*-?\\s*${field}:`, 'm'), `ledger field "${field}" missing`);
  }
});
