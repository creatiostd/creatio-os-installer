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

const REPORT_SECTIONS = [
  'Resumo executivo',
  'Escopo e janela',
  'Cobertura',
  'Resultados por canal',
  'Resultados por pilar/tema',
  'Posts não atribuídos',
  'Comparação com período anterior e com objetivos',
  'Observações e hipóteses',
  'Limitações',
];

test('[5] performance templates ship as draft; insights declare derivation and coverage', async () => {
  const report = await readText(REPORT_TEMPLATE_PATH);
  const insights = await readText(INSIGHTS_TEMPLATE_PATH);
  for (const [name, text] of [['report', report], ['insights', insights]]) {
    assert.doesNotMatch(text, /state:\s*approved/, `${name} template must not ship pre-approved`);
    assert.match(text, /^\s*state:\s*draft\b/m, `${name} template must declare state: draft`);
  }

  const rfm = frontmatter(report);
  assert.equal(rfm.artifact_family, 'deliverable');
  assert.equal(rfm.deliverable_type, 'performance-report');
  assert.equal(rfm.output_skill, 'platform-performance-report');
  REPORT_SECTIONS.forEach((heading, i) => {
    assert.ok(report.includes(`## ${i + 1}. ${heading}`), `report section "${i + 1}. ${heading}" missing`);
  });

  const ifm = frontmatter(insights);
  assert.equal(ifm.artifact_family, 'analytics-insight');
  assert.match(insights, /^\s*derived_from_report:/m, 'insights must declare derived_from_report');
  assert.match(insights, /^\s*coverage:/m, 'insights must declare coverage');
});
