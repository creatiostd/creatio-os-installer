import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIN = join(ROOT, 'bin', 'creatio-os.js');
const FIXTURES = join(ROOT, 'tests', 'fixtures', 'claims');

function workdir() {
  const dir = mkdtempSync(join(tmpdir(), 'claims-cli-'));
  cpSync(FIXTURES, dir, { recursive: true });
  return dir;
}

function run(cwd, ...args) {
  return spawnSync(process.execPath, [BIN, 'claims', 'check', ...args], { cwd, encoding: 'utf8' });
}

function ledgerMeta(path) {
  return yaml.load(readFileSync(path, 'utf8').match(/^---\n([\s\S]*?)\n---\n/)[1]);
}

const WITH_SOURCES = ['--benchmarks', 'benchmarks.yaml', '--corpus', 'corpus.md', '--as-of', '2026-09-23'];

test('[1] clean deliverable exits 0 and writes a draft ledger next to it', () => {
  const dir = workdir();
  const r = run(dir, 'clean.md', ...WITH_SOURCES);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^claims=3 blocking=0 warnings=0 not_a_claim=0$/m);
  const meta = ledgerMeta(join(dir, 'clean.claims.md'));
  assert.equal(meta.state, 'draft');
  assert.equal(meta.deliverable_ref, 'clean.md');
  assert.equal(meta.deliverable_sha256.length, 64);
  assert.equal(meta.benchmarks_ref, 'benchmarks.yaml');
  assert.equal(meta.corpus_ref, 'corpus.md');
  assert.equal(meta.generated_by, 'creatio-os claims check');
});

test('[2] blocked deliverable exits 1 and lists the blocks', () => {
  const dir = workdir();
  const r = run(dir, 'blocked.md', ...WITH_SOURCES, '--out', 'out/ledger.md');
  assert.equal(r.status, 2, 'missing out dir is an I/O error');
  const ok = run(dir, 'blocked.md', ...WITH_SOURCES, '--out', 'ledger.md');
  assert.equal(ok.status, 1, ok.stderr);
  assert.match(ok.stdout, /^claims=2 blocking=2 warnings=0 not_a_claim=0$/m);
  const md = readFileSync(join(dir, 'ledger.md'), 'utf8');
  assert.match(md, /^- `clm-001` CLAIM_UNSUPPORTED — /m);
  assert.match(md, /^- `clm-002` CLAIM_SOURCE_UNKNOWN — /m);
});

test('[3] a judgment written in the ledger carries over on re-run', () => {
  const dir = workdir();
  assert.equal(run(dir, 'blocked.md', ...WITH_SOURCES).status, 1);
  const path = join(dir, 'blocked.claims.md');
  const edited = readFileSync(path, 'utf8').replace(
    /^(\| clm-001 \|(?:[^|]*\|){4}) *\|/m,
    '$1 not_a_claim — frase de teste da fixture |',
  );
  writeFileSync(path, edited);
  const r = run(dir, 'blocked.md', ...WITH_SOURCES);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^claims=2 blocking=1 warnings=0 not_a_claim=1$/m);
});

test('[4] an unparsable previous ledger is overwritten with a note', () => {
  const dir = workdir();
  writeFileSync(join(dir, 'clean.claims.md'), 'lixo sem frontmatter');
  const r = run(dir, 'clean.md', ...WITH_SOURCES);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /ledger_note=previous-ledger-unparsable/);
  assert.equal(ledgerMeta(join(dir, 'clean.claims.md')).state, 'draft');
});

test('[5] usage and I/O errors exit 2 and write no ledger', () => {
  const dir = workdir();
  const cases = [
    [],
    ['nao-existe.md'],
    ['clean.md', '--as-of', '2026-02-30'],
    ['clean.md', '--as-of', '23/09/2026'],
    ['clean.md', '--benchmarks', 'bad-register.yaml'],
    ['clean.md', '--corpus', 'clean.md'],
    ['clean.md', '--bogus'],
  ];
  for (const args of cases) {
    const r = run(dir, ...args);
    assert.equal(r.status, 2, `${args.join(' ')} → ${r.status} ${r.stderr}`);
  }
  assert.equal(existsSync(join(dir, 'clean.claims.md')), false);
  assert.match(run(dir, 'nao-existe.md').stderr, /CLAIM_CHECK_ERROR/);
});

test('[6] without register and corpus, cited ids stay CITED with unresolved notes', () => {
  const dir = workdir();
  const r = run(dir, 'clean.md', '--as-of', '2026-09-23');
  assert.equal(r.status, 0, r.stderr);
  const md = readFileSync(join(dir, 'clean.claims.md'), 'utf8');
  assert.match(md, /unresolved: no corpus/);
  assert.match(md, /unresolved: no register/);
});
