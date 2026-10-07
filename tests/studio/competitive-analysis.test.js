// competitive-analysis capabilities — Studio artifacts contract test.
// Spec: docs/superpowers/specs/2026-09-23-competitive-brief-design.md §8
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
const METHOD_PATH = 'studio/methods/competitive-evidence-discipline.md';
const CORPUS_TEMPLATE_PATH = 'studio/templates/competitive-corpus.template.md';
const BRIEF_TEMPLATE_PATH = 'studio/templates/competitive-brief.template.md';
const CAPTURE_SKILL_PATH = 'studio/skills/competitive-source-capture/SKILL.md';
const ANALYSIS_SKILL_PATH = 'studio/skills/competitive-analysis/SKILL.md';
const AGENT_PATH = 'studio/agents/competitive-researcher.agent.yaml';
const QA_PATH = 'studio/qa/competitive-brief-qa-criteria.md';
const LEVELS = ['OBSERVED', 'SUGGESTS', 'INDICATES', 'CANNOT_BE_DETERMINED_FROM_CORPUS'];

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

test('[1] method competitive-evidence-discipline declares origins, levels and the INDICATES ceiling', async () => {
  const text = await readText(METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'competitive-evidence-discipline');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['competitive-source-capture', 'competitive-brief']);
  assert.deepEqual(fm.applies_to_agents, ['competitive-researcher']);
  for (const origin of ['public', 'client-supplied']) {
    assert.match(text, new RegExp('^\\|\\s*`' + origin + '`\\s*\\|', 'm'), `origin row "${origin}" missing`);
  }
  for (const level of LEVELS) {
    assert.match(text, new RegExp('^\\|\\s*`' + level + '`\\s*\\|', 'm'), `level row "${level}" missing`);
  }
  assert.match(text, /`client-supplied`[^\n]*nunca[^\n]*acima de `INDICATES`/, 'ceiling rule missing');
  for (const field of ['source_id', 'competitor', 'url', 'captured_at', 'origin', 'access_note', 'captured_by', 'excerpt']) {
    assert.match(text, new RegExp(`^\\s*-?\\s*${field}:`, 'm'), `corpus field "${field}" missing`);
  }
});

const CORPUS_SECTIONS = [
  'Escopo e concorrentes',
  'Fontes',
  'Fontes não capturadas',
  'Concorrentes sugeridos, não incluídos',
];

const BRIEF_SECTIONS = [
  'Resumo executivo',
  'Escopo, concorrentes e corpus',
  'Perfil por concorrente',
  'Posicionamento comparado',
  'Lacunas de conteúdo',
  'Tensões',
  'Incertezas',
  'Próximas perguntas',
];

test('[2] competitive templates ship as draft with their sections in order', async () => {
  const corpus = await readText(CORPUS_TEMPLATE_PATH);
  const brief = await readText(BRIEF_TEMPLATE_PATH);
  for (const [name, text] of [['corpus', corpus], ['brief', brief]]) {
    assert.doesNotMatch(text, /state:\s*approved/, `${name} template must not ship pre-approved`);
    assert.match(text, /^\s*state:\s*draft\b/m, `${name} template must declare state: draft`);
  }

  const cfm = frontmatter(corpus);
  assert.equal(cfm.artifact_family, 'evidence-corpus');
  assert.equal(cfm.deliverable_type, 'competitive-corpus');
  assert.equal(cfm.output_skill, 'competitive-source-capture');

  const bfm = frontmatter(brief);
  assert.equal(bfm.artifact_family, 'deliverable');
  assert.equal(bfm.deliverable_type, 'competitive-brief');
  assert.equal(bfm.output_skill, 'competitive-brief');
  assert.match(brief, /^\s*corpus_ref:/m, 'brief must declare corpus_ref');

  for (const [text, sections] of [[corpus, CORPUS_SECTIONS], [brief, BRIEF_SECTIONS]]) {
    let last = -1;
    sections.forEach((heading, i) => {
      const idx = text.indexOf(`## ${i + 1}. ${heading}`);
      assert.ok(idx > last, `section "${i + 1}. ${heading}" missing or out of order`);
      last = idx;
    });
  }
});

test('[3] skill competitive-source-capture declares research-only tools and its blocking codes', async () => {
  const text = await readText(CAPTURE_SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'competitive-source-capture');
  assert.equal(fm.realizes_capability, basename(dirname(CAPTURE_SKILL_PATH)));
  assert.equal(fm.source, 'studio:skills/competitive-source-capture');
  assert.equal(fm.applies_to_method, 'competitive-evidence-discipline');
  assert.deepEqual(fm.applies_to_agents, ['competitive-researcher']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  assert.equal(fm.deliverable_template, CORPUS_TEMPLATE_PATH);
  assert.ok(await exists(join(repoRoot, fm.deliverable_template)), 'deliverable_template must resolve');
  const classes = fm.tool_capabilities.map((t) => t.class);
  assert.ok(classes.length > 0, 'at least one tool');
  assert.ok(classes.every((c) => c === 'research'), 'capture declares only class: research tools');
  for (const code of ['COMPETITOR_SET_MISSING', 'RESEARCH_CAPABILITY_UNAVAILABLE', 'SOURCE_CAPTURE_FAILED']) {
    assert.ok(text.includes(code), `blocking code ${code} missing`);
  }
});

test('[4] skill competitive-brief realizes competitive-analysis with no tools and gates on the approved corpus', async () => {
  const text = await readText(ANALYSIS_SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'competitive-brief');
  assert.equal(fm.realizes_capability, basename(dirname(ANALYSIS_SKILL_PATH)));
  assert.equal(fm.source, 'studio:skills/competitive-analysis');
  assert.equal(fm.applies_to_method, 'competitive-evidence-discipline');
  assert.deepEqual(fm.applies_to_agents, ['competitive-researcher']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  assert.equal(fm.input_kind, 'competitive-corpus');
  assert.equal(fm.deliverable_template, BRIEF_TEMPLATE_PATH);
  assert.equal(fm.tool_capabilities, undefined, 'analysis never declares tools');
  assert.ok(text.includes('CORPUS_NOT_APPROVED'), 'blocking code CORPUS_NOT_APPROVED missing');
  assert.match(text, /nunca navega, nunca descobre concorrentes, nunca recomenda/, 'must forbid competitor discovery and recommendations');
});

test('[5] agent competitive-researcher invokes both capabilities under the universal standards', async () => {
  const { agent } = yaml.load(await readText(AGENT_PATH));
  assert.equal(agent.id, 'competitive-researcher');
  assert.deepEqual(agent.invokes_skills, ['competitive-source-capture', 'competitive-analysis']);
  for (const standard of UNIVERSAL_STANDARDS) {
    assert.ok(agent.satisfies_standards.includes(standard), `agent must satisfy ${standard}`);
  }
  assert.deepEqual(agent.context_capabilities.can_read, ['brand', 'strategy', 'project-period']);
  assert.deepEqual(agent.context_capabilities.can_write, ['project-period']);
});

const QA_CHECK_IDS = [
  'required-sections-present',
  'frontmatter-valid',
  'corpus-ref-approved',
  'source-ids-resolve',
  'uncertainty-tag-present',
  'client-supplied-ceiling',
  'tensions-declared',
  'uncaptured-sources-declared',
  'no-recommendations',
];

test('[6] QA criteria declare the closed check surface for competitive-brief', async () => {
  const text = await readText(QA_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.scope, 'qa');
  assert.equal(fm.applies_to_deliverable_type, 'competitive-brief');
  assert.equal(fm.applies_to_skill, 'competitive-brief');
  for (const id of QA_CHECK_IDS) {
    assert.match(text, new RegExp('^\\|\\s*`' + id + '`', 'm'), `QA check "${id}" missing from the summary table`);
  }
});

test('[7] universal standards enforce competitive-researcher; evidence standard gates competitor claims', async () => {
  const expectedVersions = {
    'evidence-before-assertion': '0.4.0-experimental',
    'context-grounded': '0.3.0-experimental',
    'human-checkpoint-always': '0.3.0-experimental',
  };
  for (const [id, version] of Object.entries(expectedVersions)) {
    const fm = frontmatter(await readText(`studio/standards/${id}.md`));
    assert.ok(fm.enforced_by.includes('competitive-researcher'), `${id} enforced_by must list competitive-researcher`);
    assert.ok(
      Array.isArray(fm.changelog) && fm.changelog.some((entry) => entry.version === version),
      `${id} changelog must record ${version}`,
    );
  }
  const evidence = await readText('studio/standards/evidence-before-assertion.md');
  assert.match(
    evidence,
    /^\|[^\n]*concorrente[^\n]*competitive-corpus[^\n]*INDICATES[^\n]*\|$/m,
    'semantic table must gate competitor claims on an approved competitive-corpus',
  );
});

const EXPECTED_MANIFEST_ENTRIES = {
  agents: ['competitive-researcher.agent.yaml'],
  skills: ['competitive-source-capture/SKILL.md', 'competitive-analysis/SKILL.md'],
  methods: ['competitive-evidence-discipline.md'],
  templates: ['competitive-corpus.template.md', 'competitive-brief.template.md'],
  qa: ['competitive-brief-qa-criteria.md'],
};

test('[8] studio MANIFEST registers the competitive files, and they exist', async () => {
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

test('[9] PO3 capability registry exposes both competitive capabilities as Studio capabilities', async () => {
  const registry = await buildCapabilityRegistry({ instanceRoot: repoRoot });
  assert.equal(registry.ok, true, 'capability registry must build');
  for (const id of ['competitive-source-capture', 'competitive-analysis']) {
    const entry = getCapabilityEntry(registry, id);
    assert.ok(entry, `${id} must be a registered capability`);
    assert.equal(entry.declaredByStudio, true);
  }
});

test('[10a] brand-strategy-formulation optionally consumes only an approved competitive-brief', async () => {
  const text = await readText('studio/skills/brand-strategy-formulation/SKILL.md');
  const fm = frontmatter(text);
  assert.ok(fm.changelog.some((entry) => entry.version === '0.2.0-experimental'), 'changelog must record 0.2.0-experimental');
  assert.match(text, /competitive-brief[^\n]*`state: approved`/, 'must require an approved brief');
  assert.ok(text.includes('brief:{reference_date}#{section}'), 'brief citation format missing');
  assert.match(text, /apenas por item `INDICATES`/, 'INDICATES-only differentiation guard missing');
  assert.match(text, /nem sobe o nível de um item do brief/, 'must never raise a brief item level');
});

test('[10b] content-strategy-formulation reads approved brief gaps; content-strategist reads project-period', async () => {
  const text = await readText('studio/skills/content-strategy-formulation/SKILL.md');
  const fm = frontmatter(text);
  assert.ok(fm.changelog.some((entry) => entry.version === '0.3.0-experimental'), 'changelog must record 0.3.0-experimental');
  assert.match(text, /competitive-brief[^\n]*`state: approved`/, 'step 2 must require an approved brief');
  assert.ok(text.includes('brief:{reference_date}#gap-{n}'), 'gap citation format missing');
  assert.ok(text.includes('Lacunas competitivas nunca criam nem removem pilares'), 'gap pillar guard missing');
  assert.match(text, /preservando o nível de incerteza atribuído no brief/, 'gap citation must preserve the brief level');
  assert.match(text, /a ausência ou a defasagem \(data de referência do brief anterior ao período\)/, 'brief staleness declaration missing');
  const { agent } = yaml.load(await readText('studio/agents/content-strategist.agent.yaml'));
  assert.ok(agent.context_capabilities.can_read.includes('project-period'), 'content-strategist must read project-period');
});

test('[11] live capture binds tavily under the Method §5.1 discipline', async () => {
  const skill = await readText(CAPTURE_SKILL_PATH);
  const sfm = frontmatter(skill);
  assert.deepEqual(sfm.tool_capabilities.map((t) => [t.tool_id, t.class]), [['tavily', 'research']]);
  assert.equal(sfm.changelog[0].version, sfm.version, 'capture skill newest changelog entry must match version');
  assert.match(skill, /plugin `tavily` habilitado/, 'tool availability precondition missing');
  assert.match(skill, /A chave nunca fica no repositório e o agente nunca a pede/, 'key handling rule missing');
  assert.match(skill, /Não usa relatório autônomo de pesquisa \(`research`\) nem trata snippet ou resposta de busca como evidência/, 'research/snippet exclusion missing');
  assert.match(skill, /`max_sources_per_competitor` fontes por concorrente \(padrão 10\)/, 'volume cap missing in skill');

  const method = await readText(METHOD_PATH);
  const mfm = frontmatter(method);
  assert.equal(mfm.changelog[0].version, mfm.version, 'method newest changelog entry must match version');
  assert.ok(method.includes('### 5.1 Captura com ferramenta ao vivo'), 'Method §5.1 heading missing');
  for (const op of ['`search`', '`extract`', '`map` / `crawl`', '`research`']) {
    assert.ok(method.includes(`| ${op} |`), `operation row ${op} missing`);
  }
  assert.match(method, /Snippets e respostas geradas pela busca nunca são evidência/, 'snippet rule missing');
  assert.match(method, /`extract` é a única operação que gera item do corpus/, 'extract-only rule missing');
  assert.match(method, /Proibido: sintetiza e interpreta/, 'research prohibition missing');
  assert.match(method, /nunca tentar de novo por cache, arquivo da web, espelho ou proxy/, 'no-bypass rule missing');
  assert.match(method, /nunca seguir links para fora desse domínio/, 'off-domain crawl rule missing');
  assert.match(method, /cada URL candidata só vira item via `extract`/, 'crawl content must not be evidence');
  assert.match(method, /Concorrentes que aparecem nos resultados sem estar na lista do operador vão para "Concorrentes sugeridos, não incluídos"/, 'unlisted competitor routing missing');
  assert.match(method, /uma única linha por concorrente, com a contagem e as superfícies afetadas/, 'volume overflow aggregation missing');

  const corpus = await readText(CORPUS_TEMPLATE_PATH);
  const cfm = frontmatter(corpus);
  assert.equal(cfm.changelog[0].version, cfm.version, 'corpus template newest changelog entry must match version');
  assert.match(corpus, /^\s*max_sources_per_competitor: 10$/m, 'template scope must carry the default cap');
  assert.match(corpus, /`limite de volume`/, 'template must list the volume-cap reason');
  assert.doesNotMatch(corpus, /state:\s*approved/, 'template must not ship pre-approved');
});
