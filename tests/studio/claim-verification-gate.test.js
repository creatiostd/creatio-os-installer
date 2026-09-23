import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAIM_VERDICTS as V,
  CLAIM_BLOCKING_CODES,
  COMPARISON_TERMS,
  GENERALIZATION_TERMS,
  BENCHMARK_AGE_DAYS,
  extractClaims,
  verifyClaims,
  mergeJudgments,
  summarize,
  renderLedger,
  parseLedger,
  sha256,
  claimKey,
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

test('[12] benchmark age boundaries 59/60/119/120', () => {
  const cases = [['2026-07-26', V.BENCHMARK_FRESH], ['2026-07-25', V.BENCHMARK_AGING], ['2026-05-27', V.BENCHMARK_AGING], ['2026-05-26', V.BENCHMARK_STALE]];
  for (const [asOf, verdict] of cases) {
    const [c] = verifyClaims(benchClaim(), { register: register(asOf), asOf: '2026-09-23' });
    assert.equal(c.verdict, verdict, asOf);
  }
});

test('[13] a YAML Date as_of is accepted', () => {
  const [c] = verifyClaims(benchClaim(), { register: register(new Date('2026-09-01T00:00:00Z')), asOf: '2026-09-23' });
  assert.equal(c.verdict, V.BENCHMARK_FRESH);
  assert.match(c.note, /age=22d/);
});

test('[14] unknown src and bench ids, and missing as_of, give SOURCE_UNKNOWN', () => {
  const claims = extractClaims('40% vêm de src-009.\n\nO CTR é 2% (bench:nao-existe).');
  const out = verifyClaims(claims, { corpusIds: new Set(['src-001']), register: register('2026-09-01'), asOf: '2026-09-23' });
  assert.deepEqual(out.map((c) => c.verdict), [V.SOURCE_UNKNOWN, V.SOURCE_UNKNOWN]);
  const [noDate] = verifyClaims(benchClaim(), { register: { state: 'approved', benchmarks: [{ benchmark_id: 'ctr-meta-br' }] }, asOf: '2026-09-23' });
  assert.equal(noDate.verdict, V.SOURCE_UNKNOWN);
});

test('[15] unapproved register blocks, and precedence lists the others in the note', () => {
  const [c] = verifyClaims(benchClaim(), { register: register('2026-01-01', 'draft'), asOf: '2026-09-23' });
  assert.equal(c.verdict, V.BENCHMARK_UNAPPROVED);
  assert.deepEqual(c.others, [V.BENCHMARK_STALE, V.CITED]);
});

test('[16] UNSUPPORTED without citation; unresolved notes without corpus/register', () => {
  const out = verifyClaims(extractClaims('Vendemos 30% mais.\n\n40% vêm de src-001.\n\nCTR 2% (bench:x).'), { asOf: '2026-09-23' });
  assert.deepEqual(out.map((c) => c.verdict), [V.UNSUPPORTED, V.CITED, V.CITED]);
  assert.equal(out[1].note, 'unresolved: no corpus');
  assert.equal(out[2].note, 'unresolved: no register');
  assert.throws(() => verifyClaims([], { asOf: '2026-02-30' }), /invalid asOf/);
});

test('[17] sha256 and claimKey are stable; claimKey normalizes whitespace and case', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(claimKey('Vendemos  30%\nmais.'), claimKey('vendemos 30% MAIS.'));
});

test('[18] judgments carry over by normalized text; invalid ones are dropped', () => {
  const claims = verifyClaims(extractClaims('Temos 3 pilares.\n\nVendemos 30% mais.'), { asOf: '2026-09-23' });
  const prev = [
    { key: claimKey('temos   3 PILARES.'), judgment: 'not_a_claim', reason: 'contagem interna' },
    { key: claimKey('Vendemos 30% mais.'), judgment: 'not_a_claim', reason: '' },
  ];
  const merged = mergeJudgments(claims, prev);
  assert.deepEqual(merged.map((c) => c.judgment), ['not_a_claim', null]);
  assert.deepEqual(summarize(merged), { claims: 2, blocking: 1, warnings: 0, not_a_claim: 1 });
});

test('[19] insufficient blocks even a cited claim; AGING warns', () => {
  const [c] = verifyClaims(extractClaims('40% vêm de src-001.'), { asOf: '2026-09-23' });
  assert.equal(summarize([{ ...c, judgment: 'insufficient', reason: 'um trecho só' }]).blocking, 1);
  const [aging] = verifyClaims(benchClaim(), { register: register('2026-07-01'), asOf: '2026-09-23' });
  assert.deepEqual(summarize([aging]), { claims: 1, blocking: 0, warnings: 1, not_a_claim: 0 });
});

test('[20] renderLedger → parseLedger round trip', () => {
  const long = `Vendemos 30% mais | com pipe ${'x'.repeat(250)}.`;
  const claims = mergeJudgments(
    verifyClaims(extractClaims(`Temos 3 pilares.\n\n${long}`), { asOf: '2026-09-23' }),
    [{ key: claimKey('Temos 3 pilares.'), judgment: 'not_a_claim', reason: 'contagem interna' }],
  );
  const md = renderLedger(claims, { deliverable_ref: 'plan.md', deliverable_sha256: 'abc', as_of: '2026-09-23' });
  assert.match(md, /^state: draft$/m);
  assert.match(md, /^summary: \{ claims: 2, blocking: 1, warnings: 0, not_a_claim: 1 \}$/m);
  assert.match(md, /^- `clm-002` CLAIM_UNSUPPORTED — /m);
  assert.match(md, /^- `clm-001` — contagem interna$/m);
  const parsed = parseLedger(md);
  assert.equal(parsed.meta.as_of, '2026-09-23');
  assert.equal(parsed.meta.benchmarks_ref, null);
  assert.deepEqual(parsed.claims.map((c) => [c.id, c.verdict, c.judgment, c.reason]), [
    ['clm-001', V.UNSUPPORTED, 'not_a_claim', 'contagem interna'],
    ['clm-002', V.UNSUPPORTED, null, ''],
  ]);
  assert.ok(parsed.claims[1].excerpt.length <= 200 && parsed.claims[1].excerpt.endsWith('…'));
  assert.ok(parsed.claims[1].excerpt.includes('| com pipe'));
  assert.equal(mergeJudgments(claims, parsed.claims)[0].judgment, 'not_a_claim');
});

test('[21] parseLedger rejects text that is not a ledger', () => {
  assert.throws(() => parseLedger('# nada'), (err) => err.code === 'CLAIM_LEDGER_UNPARSABLE');
  assert.throws(() => parseLedger('---\nstate: draft\n---\n# x\n'), (err) => err.code === 'CLAIM_LEDGER_UNPARSABLE');
});
