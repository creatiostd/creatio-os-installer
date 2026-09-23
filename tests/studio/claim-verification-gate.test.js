import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAIM_BLOCKING_CODES,
  COMPARISON_TERMS,
  GENERALIZATION_TERMS,
  BENCHMARK_AGE_DAYS,
  extractClaims,
} from '../../src/product-operations/claim-verification-gate.js';

const texts = (md) => extractClaims(md).map((c) => c.text);
const kindsOf = (sentence) => extractClaims(sentence)[0]?.kinds ?? [];

test('[1] constants are frozen and match the spec', () => {
  assert.ok(Object.isFrozen(COMPARISON_TERMS) && Object.isFrozen(GENERALIZATION_TERMS));
  assert.equal(COMPARISON_TERMS.length, 17);
  assert.equal(GENERALIZATION_TERMS.length, 19);
  assert.deepEqual({ ...BENCHMARK_AGE_DAYS }, { aging: 60, stale: 120 });
  assert.equal(CLAIM_BLOCKING_CODES.UNSUPPORTED, 'CLAIM_UNSUPPORTED');
});

test('[2] percent followed by a space fires (DMP v3.31.1 regression)', () => {
  assert.deepEqual(kindsOf('98% dos clientes renovam.'), ['number']);
  assert.deepEqual(kindsOf('Cresceu 12,5 % no trimestre.'), ['number']);
});

test('[3] currency, multiplier, magnitude and bare numerals fire as number', () => {
  for (const s of ['Custa R$ 40 por lead.', 'O ROI foi 3x maior.', 'Alcançamos 3 vezes mais.', 'São 12 mil seguidores.', 'Temos 3 pilares.']) {
    assert.ok(kindsOf(s).includes('number'), s);
  }
});

test('[4] dates, years, versions, list markers, code, quotes and ids do not fire', () => {
  const md = [
    'Publicado em 2026-09-23 e revisado em 23/09/2026.',
    'O plano vale para 2027.',
    'Usamos a versão v1.2 e o pacote 0.5.0 aqui.',
    '1. Primeiro passo sem afirmação.',
    'Rode `npm test 42` agora.',
    'Ele disse "vendemos 90% mais" na reunião.',
    'Ver src-001 e gap-2 e clm-003 e bench:ctr-meta.',
    'Veja https://example.com/relatorio-2025-50 para contexto.',
  ].join('\n\n');
  assert.deepEqual(texts(md), []);
});

test('[5] pt-BR thousands grouping is a number, not a version', () => {
  assert.deepEqual(kindsOf('Foram 1.500.000 impressões.'), ['number']);
});

test('[6] comparison and generalization terms match on word boundaries, accents included', () => {
  assert.deepEqual(kindsOf('Somos líder no segmento.'), ['comparison']);
  assert.deepEqual(kindsOf('O público sempre prefere vídeo.'), ['generalization']);
  assert.deepEqual(texts('Todavia, o texto segue.'), []);
  assert.deepEqual(texts('A liderança é um tema.'), []);
});

test('[7] frontmatter, fenced code, headings and examples are skipped', () => {
  const md = ['---', 'title: 90% de tudo', '---', '# Título com 3 números', '```', 'const a = 42;', '```',
    'Exemplo: 50% dos leads convertem.', 'Um caso (exemplo) com 30% de ganho.', 'Real: 20% de ganho.'].join('\n\n');
  assert.deepEqual(texts(md), ['Real: 20% de ganho.']);
});

test('[8] each citation form is recognized', () => {
  const md = [
    '40% dos posts vêm de src-001.',
    'O CTR médio é 1,2% (bench:ctr-meta-br).',
    'A marca cresceu 20% segundo brief:cb-2026-09.',
    'O ticket médio é R$ 300 (analytics/kpis.md).',
  ].join('\n\n');
  assert.deepEqual(extractClaims(md).map((c) => c.citations.map((x) => x.type)), [['src'], ['bench'], ['brief'], ['context']]);
});

test('[9] a table row is one unit and a Fonte column cites it', () => {
  const md = ['| canal | alcance | fonte |', '|---|---|---|', '| Instagram | 12 mil | src-004 |', '| TikTok | 8 mil | |'].join('\n');
  const claims = extractClaims(md);
  assert.equal(claims.length, 2);
  assert.equal(claims[0].text, 'Instagram | 12 mil | src-004');
  assert.ok(claims[0].citations.some((c) => c.type === 'column'));
  assert.deepEqual(claims[1].citations, []);
});

test('[10] a > Fonte line with tool_id and pulled_at covers number claims of its section only', () => {
  const md = ['## Métricas', '> Fonte: tool_id=ga4 pulled_at=2026-09-20', 'Sessões subiram 18%.', 'Somos o melhor canal.',
    '## Outra', 'Sessões caíram 5%.'].join('\n\n');
  const [a, b, c] = extractClaims(md);
  assert.equal(a.citations[0].type, 'section-fonte');
  assert.deepEqual(b.citations, []);
  assert.deepEqual(c.citations, []);
});

test('[11] assumption heading and label mark the claim', () => {
  const md = ['## Suposições', 'O CPC fica em R$ 2.', '## Plano', 'O CPC cai 10% (suposição).', 'O CPC cai 20%.'].join('\n\n');
  assert.deepEqual(extractClaims(md).map((c) => c.assumption), [true, true, false]);
});

const register = (asOf, state = 'approved') => ({ state, benchmarks: [{ benchmark_id: 'ctr-meta-br', as_of: asOf }] });
const benchClaim = () => extractClaims('O CTR médio é 1,2% (bench:ctr-meta-br).');
