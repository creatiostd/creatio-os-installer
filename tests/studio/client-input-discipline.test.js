// client-input-discipline — Stone-vs-Opinion intake + Two-Views contract test.
// Spec: docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md §8
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const METHOD_PATH = 'studio/methods/client-input-discipline.md';
const TEMPLATE_PATH = 'studio/templates/client-input-register.template.md';
const BRAND_SKILL_PATH = 'studio/skills/brand-strategy-formulation/SKILL.md';
const CONTENT_SKILL_PATH = 'studio/skills/content-strategy-formulation/SKILL.md';
const BRAND_METHOD_PATH = 'studio/methods/strategic-brand-development.md';
const CONTRACT_PATH = 'verticals/branding/contracts/brand-strategy-proposal.contract.md';
const ISSUE = 'stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)';
const BANNED = ['adapters/', 'clients/', '/.claude/', 'write_location', 'output_artifact', 'contract_ref', 'state_machine_ref'];

async function exists(rel) {
  try {
    await access(join(repoRoot, rel));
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

test('[1] Method frontmatter', async () => {
  const fm = frontmatter(await readText(METHOD_PATH));
  assert.equal(fm.id, 'client-input-discipline');
  assert.equal(fm.version, '0.1.0-experimental');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['brand-strategy-formulation', 'content-strategy-formulation']);
  assert.deepEqual(fm.applies_to_agents, ['brand-strategist', 'content-strategist']);
});

test('[2] Method defines the three classes and their destinations', async () => {
  const text = await readText(METHOD_PATH);
  assert.match(text, /^\| `stone` \|.*\| \*\*Evidência\*\*/m, 'stone row → Evidência');
  assert.match(text, /^\| `opinion` \|.*\| Nunca é evidência; vira \*\*Suposição\*\* ou \*\*pergunta de pesquisa\*\*/m, 'opinion row');
  assert.match(text, /^\| `diretriz` \|.*\| \*\*Restrição obrigatória\*\*/m, 'diretriz row');
});

test('[3] Method classification rules', async () => {
  const text = await readText(METHOD_PATH);
  assert.match(text, /Uma afirmação sobre o mundo sem fonte checável é `opinion` por padrão/);
  assert.match(text, /nunca é promovida a `stone` sem fonte/);
  assert.match(text, /Uma `stone` com fonte inacessível ou desatualizada é rebaixada a `opinion`/);
  assert.match(text, /Uma frase que mistura fato e crença é dividida em itens separados/);
  assert.match(text, /O operador pode corrigir qualquer classificação no checkpoint/);
});

test('[4] Method Two-Views: v1 always, v2 and matrix only with validation', async () => {
  const text = await readText(METHOD_PATH);
  assert.match(text, /A \*\*v1\*\* sempre existe/);
  assert.match(text, /A \*\*v2\*\* e a matriz só existem quando há validação com o cliente/);
  assert.ok(text.includes('`validacao_cliente: nao-realizada`'), 'no-validation declaration missing');
});

test('[5] Method lists what it never does', async () => {
  const text = await readText(METHOD_PATH);
  for (const phrase of [
    'Nunca registra uma decisão humana',
    'Nunca descarta uma opinion em silêncio',
    'Nunca verifica na web a fonte de uma stone',
    'Nunca questiona uma diretriz',
  ]) {
    assert.ok(text.includes(phrase), `missing never-does: ${phrase}`);
  }
});

test('[6] Template frontmatter and draft state', async () => {
  const text = await readText(TEMPLATE_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'client-input-register');
  assert.equal(fm.version, '0.1.0-experimental');
  assert.ok(text.includes('state: draft'));
  assert.ok(!text.includes('state: approved'), 'template must never ship state: approved');
  assert.ok(text.includes('approved_by: null'));
  assert.ok(text.includes('approved_at: null'));
  assert.ok(text.includes('source: "studio:skills/'));
  assert.ok(text.includes('validacao_cliente: pendente'));
});

test('[7] Template has three sections and every field', async () => {
  const text = await readText(TEMPLATE_PATH);
  assert.match(text, /^## 1\. Inputs classificados$/m);
  assert.match(text, /^## 2\. Perguntas de pesquisa$/m);
  assert.match(text, /^## 3\. Matriz Two-Views$/m);
  for (const field of [
    'id', 'afirmacao', 'classe', 'fonte', 'destino', 'motivo_rebaixamento', 'corrigido_por',
    'secao', 'v1', 'v2', 'inputs_origem', 'acao_sugerida', 'justificativa',
    'decisao_humana', 'decidido_por', 'decidido_em',
  ]) {
    assert.ok(text.includes('`' + field + '`'), `missing field ${field}`);
  }
});

test('[8] Template lists every suggested action', async () => {
  const text = await readText(TEMPLATE_PATH);
  for (const action of ['manter-v1', 'adotar-v2', 'pesquisar', 'refazer-secao']) {
    assert.ok(text.includes('`' + action + '`'), `missing action ${action}`);
  }
});

test('[9] Template states matrix rules 1–4', async () => {
  const text = await readText(TEMPLATE_PATH);
  assert.match(text, /causada \*\*somente por opinions\*\* nunca é sugerida como `adotar-v2`/);
  assert.match(text, /registrada como \*\*Suposição aceita\*\*, nunca como evidência/);
  assert.match(text, /causada por uma \*\*stone nova\*\* ou por uma \*\*diretriz\*\* pode ser sugerida como `adotar-v2`/);
  assert.match(text, /nenhuma proposta é promovida a `approved`/);
  assert.match(text, /a matriz nunca é omitida depois que a v2 existe/);
});

test('[10] New Studio files carry no banned tokens', async () => {
  for (const rel of [METHOD_PATH, TEMPLATE_PATH]) {
    const text = await readText(rel);
    for (const token of BANNED) {
      assert.ok(!text.includes(token), `${rel} contains banned token ${token}`);
    }
  }
});

test('[14] MANIFEST registers the Method and the template', async () => {
  const text = await readText('studio/MANIFEST.yaml');
  assert.match(text, /^ {8}- client-input-discipline\.md$/m);
  assert.match(text, /^ {8}- client-input-register\.template\.md$/m);
  assert.ok(await exists(METHOD_PATH));
  assert.ok(await exists(TEMPLATE_PATH));
});

test('[11] brand-strategy-formulation 0.3.0 adopts the client input discipline', async () => {
  const text = await readText(BRAND_SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.3.0-experimental');
  assert.equal(fm.changelog[0].version, '0.3.0-experimental');
  assert.equal(fm.changelog[0].issue, ISSUE);
  assert.ok(!text.includes('evidência de origem `WORK`/`CALLER`'), 'client inputs must no longer be evidence by origin');
  assert.ok(text.includes('studio/methods/client-input-discipline.md'), 'must reference the Method');
  assert.match(text, /^0\. \*\*Classificar os inputs do cliente\.\*\*/m, 'step 0 missing');
  assert.ok(text.includes('stone do registro (`in-NN`)'), 'step 3 must cite register stones');
  assert.match(text, /com `state: draft` e `view: v1`/, 'step 10 must write view: v1');
  assert.match(text, /^11\. \*\*Modo validação\*\*/m, 'validation mode step missing');
  assert.ok(text.includes('`view: v2`'), 'validation mode must write view: v2');
  assert.ok(text.includes('`validacao_cliente: nao-realizada`'), 'no-validation declaration missing');
});

test('[13] strategic-brand-development 0.2.0: evidence is a register stone', async () => {
  const text = await readText(BRAND_METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.2.0-experimental');
  assert.equal(fm.changelog[0].version, '0.2.0-experimental');
  assert.equal(fm.changelog[0].issue, ISSUE);
  assert.ok(!text.includes('explicit operator/Work input'), 'old evidence wording must be gone');
  assert.match(text, /^\| \*\*Evidence \/ Observation\*\* \|.*a `stone` from the `client-input-register`/m);
  assert.match(text, /A client `diretriz` is a binding constraint, not evidence; a client `opinion` is never evidence\./);
  assert.ok(text.includes('`client-input-discipline.md`'), '§6 must point at the Method');
});

test('[12] content-strategy-formulation 0.4.0 classifies the period briefing', async () => {
  const text = await readText(CONTENT_SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.4.0-experimental');
  assert.equal(fm.changelog[0].version, '0.4.0-experimental');
  assert.equal(fm.changelog[0].issue, ISSUE);
  assert.ok(text.includes('studio/methods/client-input-discipline.md'), 'must reference the Method');
  assert.match(text, /Somente uma `stone` do registro pode ser citada como evidência, no formato `in-NN`/);
  assert.match(text, /uma `opinion` nunca é evidência de tema/);
  assert.match(text, /com `state: draft` e `view: v1`/, 'step 6 must write view: v1');
  assert.match(text, /^7\. \*\*Modo validação\*\*/m, 'validation mode step missing');
  assert.ok(text.includes('`view: v2`'));
  assert.ok(text.includes('`validacao_cliente: nao-realizada`'));
  assert.match(text, /^view: v1 {2,}# v1 \| v2/m, 'themes.md frontmatter must carry view');
});

test('[15] final-review wording', async () => {
  const contractText = await readText(CONTRACT_PATH);
  assert.ok(!contractText.includes('input explícito de Work'), 'contract must no longer contain the old Work-input phrase');
  assert.ok(!contractText.includes('explicit Work input'), 'contract must no longer contain the old Work-input phrase');
  assert.ok(contractText.includes('stone do client-input-register (in-NN)'), 'contract must cite the register stone');

  const methodText = await readText(METHOD_PATH);
  assert.ok(methodText.includes('a v1 nunca é sobrescrita'), 'Method must state v1 is never overwritten');
  assert.ok(!methodText.includes('antes de considerar qualquer opinion'), 'Method must no longer contain the old opinion phrase');

  const brandSkillText = await readText(BRAND_SKILL_PATH);
  assert.ok(brandSkillText.includes('a v1 nunca é sobrescrita'), 'brand Skill must state v1 is never overwritten');
  assert.ok(!brandSkillText.includes('antes de considerar qualquer opinion'), 'brand Skill must no longer contain the old opinion phrase');
  assert.ok(!brandSkillText.includes('explicit Work input'), 'brand SKILL.md must no longer contain explicit Work input');
  assert.ok(!brandSkillText.includes('input explícito do'), 'brand SKILL.md must no longer contain input explícito do');

  const contentSkillText = await readText(CONTENT_SKILL_PATH);
  assert.ok(contentSkillText.includes('a v1 nunca é sobrescrita'), 'content Skill must state v1 is never overwritten');
  assert.ok(contentSkillText.includes('validacao_cliente: pendente'), 'content SKILL.md must contain validacao_cliente: pendente');
});
