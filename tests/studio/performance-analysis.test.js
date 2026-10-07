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

test('[3] skill platform-performance-report realizes performance-analysis with measure-only tools', async () => {
  const fm = frontmatter(await readText(SKILL_PATH));
  assert.equal(fm.id, 'platform-performance-report');
  assert.equal(fm.realizes_capability, basename(dirname(SKILL_PATH)), 'realizes_capability must equal the directory name');
  assert.equal(fm.source, 'studio:skills/performance-analysis');
  assert.deepEqual(fm.applies_to_agents, ['performance-analyst']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  assert.ok(
    await exists(join(repoRoot, 'studio', 'methods', `${fm.applies_to_method}.md`)),
    `applies_to_method "${fm.applies_to_method}" must resolve to a Studio method`,
  );
  assert.ok(await exists(join(repoRoot, fm.deliverable_template)), 'deliverable_template must resolve');
  const classes = fm.tool_capabilities.map((t) => t.class);
  assert.ok(classes.includes('measure'), 'at least one class: measure tool');
  assert.ok(!classes.includes('publish'), 'the performance analyst never publishes');
});

test('[4a] skill declares the three METRICS_* blocking codes', async () => {
  const text = await readText(SKILL_PATH);
  for (const code of ['METRICS_CAPABILITY_UNAVAILABLE', 'METRICS_FETCH_FAILED', 'METRICS_FETCH_NOT_ATTEMPTED']) {
    assert.ok(text.includes(code), `blocking code ${code} missing`);
  }
});

test('[2] agent performance-analyst invokes performance-analysis under the universal standards', async () => {
  const { agent } = yaml.load(await readText(AGENT_PATH));
  assert.equal(agent.id, 'performance-analyst');
  assert.deepEqual(agent.invokes_skills, [
    'performance-analysis', 'evaluation-design', 'operational-efficiency-analysis',
    'experiment-design', 'learning-synthesis', 'commercial-learning',
  ]);
  for (const standard of UNIVERSAL_STANDARDS) {
    assert.ok(agent.satisfies_standards.includes(standard), `agent must satisfy ${standard}`);
  }
  assert.ok(agent.context_capabilities.can_read.includes('analytics'), 'agent must read analytics');
  assert.ok(agent.context_capabilities.can_write.includes('analytics'), 'agent must write analytics');
});

const QA_CHECK_IDS = [
  'required-sections-present',
  'frontmatter-valid',
  'metric-provenance-present',
  'window-integrity',
  'no-imputed-values',
  'blocked-channels-declared',
  'attribution-via-ledger',
  'insight-confidence-matches-rule',
  'insights-derivation-resolves',
];

test('[5b] QA criteria declare the closed check surface for performance-report', async () => {
  const text = await readText(QA_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.scope, 'qa');
  assert.equal(fm.applies_to_deliverable_type, 'performance-report');
  assert.equal(fm.applies_to_skill, 'platform-performance-report');
  for (const id of QA_CHECK_IDS) {
    assert.match(text, new RegExp('^\\|\\s*`' + id + '`', 'm'), `QA check "${id}" missing from the summary table`);
  }
});

test('[8] universal standards enforce performance-analyst; evidence standard requires metric provenance', async () => {
  const performanceVersions = {
    'evidence-before-assertion': '0.3.0-experimental',
    'context-grounded': '0.2.0-experimental',
    'human-checkpoint-always': '0.2.0-experimental',
  };
  for (const [id, version] of Object.entries(performanceVersions)) {
    const fm = frontmatter(await readText(`studio/standards/${id}.md`));
    assert.ok(fm.enforced_by.includes('performance-analyst'), `${id} enforced_by must list performance-analyst`);
    assert.ok(
      Array.isArray(fm.changelog) && fm.changelog.some((entry) => entry.version === version),
      `${id} changelog must record ${version}`,
    );
  }
  const evidence = await readText('studio/standards/evidence-before-assertion.md');
  assert.match(
    evidence,
    /^\|[^\n]*performance de plataforma[^\n]*pulled_at[^\n]*\|$/m,
    'semantic table must require tool_id + pulled_at + window for platform metrics',
  );
});

const EXPECTED_MANIFEST_ENTRIES = {
  agents: ['performance-analyst.agent.yaml'],
  skills: ['performance-analysis/SKILL.md'],
  methods: ['platform-metrics-analysis.md'],
  templates: ['performance-report.template.md', 'performance-insights.template.md'],
  qa: ['performance-report-qa-criteria.md'],
};

test('[1] studio MANIFEST registers the performance-analysis files, and they exist', async () => {
  const { manifest } = yaml.load(await readText('studio/MANIFEST.yaml'));
  for (const [family, files] of Object.entries(EXPECTED_MANIFEST_ENTRIES)) {
    const entry = manifest.capability_families[family];
    assert.ok(entry, `capability family "${family}" missing`);
    for (const file of files) {
      assert.ok(entry.files.includes(file), `${family}.files must list ${file}`);
      assert.ok(await exists(join(repoRoot, entry.source, file)), `${entry.source}${file} must exist`);
    }
  }
});

test('[7] PO3 capability registry exposes performance-analysis as a Studio capability', async () => {
  const registry = await buildCapabilityRegistry({ instanceRoot: repoRoot });
  assert.equal(registry.ok, true, 'capability registry must build');
  const entry = getCapabilityEntry(registry, 'performance-analysis');
  assert.ok(entry, 'performance-analysis must be a registered capability');
  assert.equal(entry.declaredByStudio, true);
});

test('[6] content-strategy-formulation consumes only approved performance-insights', async () => {
  const text = await readText('studio/skills/content-strategy-formulation/SKILL.md');
  const fm = frontmatter(text);
  assert.ok(
    Array.isArray(fm.changelog) && fm.changelog.some((entry) => entry.version === '0.2.0-experimental'),
    'changelog must record 0.2.0-experimental',
  );
  assert.match(text, /performance-insights[^\n]*state: approved/, 'step 2 must require approved insights');
  assert.ok(text.includes('insight:{period}#{pillar_id}'), 'step 4 must define the insight citation format');
  assert.match(text, /confiança `baixa` nunca é a única/, 'baixa insight is never sole evidence');
  assert.ok(text.includes('sinal `revisar`'), 'pillar guard for revisar signals');
});
