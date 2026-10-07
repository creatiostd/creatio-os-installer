// claim-verification capability — Studio artifacts contract test.
// Spec: docs/superpowers/specs/2026-09-23-claim-verification-design.md §8
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  buildCapabilityRegistry,
  getCapabilityEntry,
} from '../../src/product-operations/capabilityRegistry.js';
import {
  CLAIM_BLOCKING_CODES,
  COMPARISON_TERMS,
  GENERALIZATION_TERMS,
} from '../../src/product-operations/claim-verification-gate.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const UNIVERSAL_STANDARDS = ['evidence-before-assertion', 'context-grounded', 'human-checkpoint-always'];
const METHOD_PATH = 'studio/methods/claim-verification-discipline.md';
const SKILL_PATH = 'studio/skills/claim-verification/SKILL.md';
const LEDGER_TEMPLATE_PATH = 'studio/templates/claim-ledger.template.md';
const REGISTER_TEMPLATE_PATH = 'studio/templates/benchmark-register.template.md';
const EVIDENCE_PATH = 'studio/standards/evidence-before-assertion.md';
const QUALITY_REVIEW_PATH = 'studio/skills/quality-review/SKILL.md';
const AGENT_PATH = 'studio/agents/quality-reviewer.agent.yaml';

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

function termLine(text, label) {
  const m = text.match(new RegExp('^\\*\\*' + label + ':\\*\\* (.+)$', 'm'));
  assert.ok(m, `Method must list "${label}" on one line`);
  return [...m[1].matchAll(/`([^`]+)`/g)].map((x) => x[1]);
}

test('[1] Method frontmatter and sections', async () => {
  const text = await readText(METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'claim-verification-discipline');
  assert.equal(fm.version, '0.1.0-experimental');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['claim-verification', 'quality-review']);
  assert.deepEqual(fm.applies_to_agents, ['quality-reviewer']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  for (const heading of [
    '## 1. Propósito',
    '## 2. O que é uma afirmação verificável',
    '## 3. Formas de citação reconhecidas',
    '## 4. Vereditos e precedência',
    '## 5. Registro de benchmarks e regra de idade',
    '## 6. Julgamento do agente',
    '## 7. O que a checagem nunca faz',
  ]) {
    assert.ok(text.includes(heading), `Method must contain "${heading}"`);
  }
});

test('[2] Method term lists equal the gate constants', async () => {
  const text = await readText(METHOD_PATH);
  assert.deepEqual(termLine(text, 'Termos de comparação'), [...COMPARISON_TERMS]);
  assert.deepEqual(termLine(text, 'Termos de generalização'), [...GENERALIZATION_TERMS]);
});

test('[3] Method states the verdict table, precedence and age rule', async () => {
  const text = await readText(METHOD_PATH);
  for (const verdict of [
    'CITED', 'ASSUMPTION_DECLARED', 'UNSUPPORTED', 'SOURCE_UNKNOWN',
    'BENCHMARK_UNAPPROVED', 'BENCHMARK_FRESH', 'BENCHMARK_AGING', 'BENCHMARK_STALE',
  ]) {
    assert.match(text, new RegExp('^\\|\\s*`' + verdict + '`', 'm'), `verdict row "${verdict}" missing`);
  }
  assert.match(
    text,
    /^\*\*Precedência:\*\* `SOURCE_UNKNOWN` > `BENCHMARK_UNAPPROVED` > `BENCHMARK_STALE` > `UNSUPPORTED` > `BENCHMARK_AGING` > `BENCHMARK_FRESH` > `ASSUMPTION_DECLARED` > `CITED`$/m,
  );
  assert.match(text, /Menos de 60 dias: vale\. De 60 a 119: vale, com aviso\. 120 ou mais:/);
  assert.match(text, /Estimativas de ferramentas de terceiros não entram no registro/);
});

test('[5] templates: fields and draft state', async () => {
  const ledger = await readText(LEDGER_TEMPLATE_PATH);
  const lfm = frontmatter(ledger);
  assert.equal(lfm.id, 'claim-ledger');
  assert.equal(lfm.output_skill, 'claim-verification');
  assert.match(ledger, /^\s*state:\s*draft\b/m);
  for (const field of ['deliverable_ref', 'deliverable_sha256', 'as_of', 'benchmarks_ref', 'corpus_ref', 'generated_by', 'summary']) {
    assert.match(ledger, new RegExp('^' + field + ':', 'm'), `ledger field "${field}" missing`);
  }
  for (const heading of ['## Bloqueios', '## Avisos', '## Afirmações', '## Descartadas como not_a_claim']) {
    assert.ok(ledger.includes(heading), `ledger section "${heading}" missing`);
  }
  assert.match(ledger, /^\| id \| trecho \| tipos \| citação \| veredito \| julgamento \| nota \|$/m);

  const register = await readText(REGISTER_TEMPLATE_PATH);
  const rfm = frontmatter(register);
  assert.equal(rfm.id, 'benchmark-register');
  assert.equal(rfm.output_skill, 'claim-verification');
  assert.match(register, /^\s*state:\s*draft\b/m);
  for (const field of ['benchmark_id', 'metric', 'value', 'unit', 'scope', 'source_name', 'source_url', 'origin', 'as_of', 'recorded_at', 'recorded_by']) {
    assert.match(register, new RegExp('^\\s+(- )?' + field + ':', 'm'), `register field "${field}" missing`);
  }
  assert.match(register, /Mudar só\s+a data é proibido/);
});

test('[4] Skill frontmatter, command and blocking codes', async () => {
  const text = await readText(SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'claim-verification');
  assert.equal(fm.realizes_capability, 'claim-verification');
  assert.equal(fm.applies_to_method, 'claim-verification-discipline');
  assert.equal(fm.version, '0.1.0-experimental');
  assert.deepEqual(fm.applies_to_agents, ['quality-reviewer']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  assert.equal(fm.deliverable_kind, 'claim-ledger');
  assert.equal(fm.deliverable_template, LEDGER_TEMPLATE_PATH);
  assert.equal(fm.input_kind, 'studio-deliverable');
  assert.equal(fm.source, 'studio:skills/claim-verification');
  assert.equal(fm.tool_capabilities, undefined, 'the Skill binds no tool');
  assert.ok(await exists(join(repoRoot, fm.deliverable_template)));
  assert.match(text, /^\s*creatio-os claims check <deliverable\.md>/m);
  for (const code of Object.values(CLAIM_BLOCKING_CODES)) {
    assert.match(text, new RegExp('^\\|\\s*`' + code + '`', 'm'), `blocking code row "${code}" missing`);
  }
});

test('[6] evidence standard 0.5.0: benchmark row and claim-ledger rule', async () => {
  const text = await readText(EVIDENCE_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.5.0-experimental');
  assert.equal(fm.changelog[0].version, '0.5.0-experimental');
  assert.match(
    text,
    /^\|[^\n]*benchmark de mercado[^\n]*`bench:<benchmark_id>`[^\n]*120 dias[^\n]*claim-verification-discipline[^\n]*\|$/m,
  );
  assert.match(text, /registro de afirmações em `state: proposed` cujo `deliverable_sha256`/);
});

test('[7] quality-review 0.3.0 invokes claim-verification; the agent lists it', async () => {
  const text = await readText(QUALITY_REVIEW_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.3.0-experimental');
  assert.equal(fm.changelog[0].version, '0.3.0-experimental');
  assert.match(text, /invocar a Skill `claim-verification` por peça/);
  assert.ok(text.includes('## Cobertura semântica de generalizações'), 'semantic table stays as judgment reference');

  const { agent } = yaml.load(await readText(AGENT_PATH));
  assert.deepEqual(agent.invokes_skills, [
    'quality-review', 'evidence-verification', 'adversarial-review',
    'delivery-verification', 'claim-verification',
  ]);
});

const EXPECTED_MANIFEST_ENTRIES = {
  skills: ['claim-verification/SKILL.md'],
  methods: ['claim-verification-discipline.md'],
  templates: ['claim-ledger.template.md', 'benchmark-register.template.md'],
};

test('[8] studio MANIFEST registers the claim-verification files, and they exist', async () => {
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

test('[9] PO3 capability registry exposes claim-verification as a Studio capability', async () => {
  const registry = await buildCapabilityRegistry({ instanceRoot: repoRoot });
  assert.equal(registry.ok, true, 'capability registry must build');
  const entry = getCapabilityEntry(registry, 'claim-verification');
  assert.ok(entry, 'claim-verification must be a registered capability');
  assert.equal(entry.declaredByStudio, true);
});

test('[10] new Studio files carry no banned tokens', async () => {
  for (const rel of [METHOD_PATH, SKILL_PATH, LEDGER_TEMPLATE_PATH, REGISTER_TEMPLATE_PATH]) {
    const text = await readText(rel);
    for (const token of ['adapters/', 'clients/', '/.claude/', 'write_location', 'output_artifact', 'contract_ref', 'state_machine_ref']) {
      assert.ok(!text.includes(token), `${rel} must not contain "${token}"`);
    }
    assert.doesNotMatch(text, /state:\s*approved/, `${rel} must not contain an approved state literal`);
  }
});
