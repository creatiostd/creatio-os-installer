import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC, scaffoldCreativeMarketingOS } from '../../src/lib/creativeMarketingOsSpec.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'src', 'templates');
const skillReferencesDir = join(__dirname, '..', '..', 'resources', 'skills', 'claude', 'creatio-studio', 'references');

const client = {
  name: 'Acme',
  brand: 'Acme Co',
  industry: 'Varejo',
  website: 'https://acme.com',
  social: { instagram: '@acme', linkedin: 'acme-co', facebook: 'acmeco' },
};

test('scaffoldCreativeMarketingOS creates all 17 top-level folders', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    const s = await stat(join(target, entry.dir));
    assert.ok(s.isDirectory(), `${entry.dir}/ should exist`);
  }
});

test('scaffoldCreativeMarketingOS creates the channels/references/assets subdirectories', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  for (const sub of ['instagram', 'facebook', 'linkedin', 'other']) {
    assert.ok((await stat(join(target, 'channels', sub))).isDirectory());
  }
  for (const sub of ['graphic', 'photography', 'typography', 'editorial', 'social', 'campaigns', 'competitors']) {
    assert.ok((await stat(join(target, 'references', sub))).isDirectory());
  }
  for (const sub of ['logos', 'images', 'icons', 'fonts-reference', 'other']) {
    assert.ok((await stat(join(target, 'assets', sub))).isDirectory());
  }
});

test('brand/context.md is rendered with the real client data', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  const content = await readFile(join(target, 'brand', 'context.md'), 'utf-8');
  assert.match(content, /Acme Co/);
  assert.match(content, /Varejo/);
  assert.match(content, /@acme/);
});

test('the state: draft frontmatter added for the Resolver does not break {{client.*}} rendering', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  const content = await readFile(join(target, 'brand', 'context.md'), 'utf-8');
  assert.match(content, /^---\nstate: draft\n---\n/, 'frontmatter must survive renderTemplate untouched');
  assert.match(content, /Acme Co/, '{{client.brand}} must still be substituted after the frontmatter block');
  assert.doesNotMatch(content, /\{\{/, 'no unresolved {{ }} placeholder should remain');
});

test('standards/checklist-qualidade.md matches the vendored skill reference file verbatim', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  const scaffolded = await readFile(join(target, 'standards', 'checklist-qualidade.md'), 'utf-8');
  const source = await readFile(join(skillReferencesDir, 'checklist-qualidade.md'), 'utf-8');
  assert.equal(scaffolded, source);
});

test('moodboards/moodboard-template.md has the 8 required fields', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  const content = await readFile(join(target, 'moodboards', 'moodboard-template.md'), 'utf-8');
  for (const field of ['Projeto', 'Objetivo', 'Conceito', 'Direção desejada', 'Características visuais', 'Características a evitar', 'Referências selecionadas', 'Observações de direção criativa']) {
    assert.match(content, new RegExp(field));
  }
});
