import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderTemplate, scaffoldFromSpec } from '../../src/lib/scaffold.js';

test('renderTemplate substitutes nested paths and blanks missing values', () => {
  const result = renderTemplate('Olá {{client.name}}, site: {{client.website}}', {
    client: { name: 'Acme' },
  });
  assert.equal(result, 'Olá Acme, site: ');
});

test('scaffoldFromSpec creates dirs, subdirs, and renders both template and skill-sourced files', async () => {
  const templatesDir = await mkdtemp(join(tmpdir(), 'creatio-os-templates-'));
  const skillReferencesDir = await mkdtemp(join(tmpdir(), 'creatio-os-skillrefs-'));
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-target-'));

  await mkdir(join(templatesDir, 'greeting'), { recursive: true });
  await writeFile(join(templatesDir, 'greeting', 'hello.md'), 'Olá {{client.name}}');
  await writeFile(join(skillReferencesDir, 'quote.md'), 'Fixture quote');

  const spec = [
    { dir: 'greeting', files: ['hello.md'] },
    { dir: 'quotes', files: [{ name: 'quote.md', source: 'skill' }] },
    { dir: 'channels', subdirs: ['instagram', 'other'], files: [] },
  ];

  await scaffoldFromSpec(target, spec, {
    templatesDir,
    skillReferencesDir,
    vars: { client: { name: 'Acme' } },
  });

  assert.equal(await readFile(join(target, 'greeting', 'hello.md'), 'utf-8'), 'Olá Acme');
  assert.equal(await readFile(join(target, 'quotes', 'quote.md'), 'utf-8'), 'Fixture quote');
  assert.ok((await stat(join(target, 'channels', 'instagram'))).isDirectory());
  assert.ok((await stat(join(target, 'channels', 'other'))).isDirectory());
});

test('scaffoldFromSpec never overwrites a file that already exists, file by file', async () => {
  const templatesDir = await mkdtemp(join(tmpdir(), 'creatio-os-templates-'));
  const skillReferencesDir = await mkdtemp(join(tmpdir(), 'creatio-os-skillrefs-'));
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-target-'));

  await mkdir(join(templatesDir, 'greeting'), { recursive: true });
  await writeFile(join(templatesDir, 'greeting', 'hello.md'), 'Olá {{client.name}}');
  await writeFile(join(templatesDir, 'greeting', 'outro.md'), 'Até logo {{client.name}}');

  // Only one of the two destination files already exists, with content the
  // operator wrote by hand.
  const clientContent = 'CONTEÚDO REAL DO CLIENTE\n';
  await mkdir(join(target, 'greeting'), { recursive: true });
  await writeFile(join(target, 'greeting', 'hello.md'), clientContent, 'utf-8');

  const spec = [{ dir: 'greeting', files: ['hello.md', 'outro.md'] }];

  await scaffoldFromSpec(target, spec, {
    templatesDir,
    skillReferencesDir,
    vars: { client: { name: 'Acme' } },
  });

  assert.equal(
    await readFile(join(target, 'greeting', 'hello.md'), 'utf-8'),
    clientContent,
    'an existing file is preserved byte-for-byte'
  );
  assert.equal(
    await readFile(join(target, 'greeting', 'outro.md'), 'utf-8'),
    'Até logo Acme',
    'a missing file in the same dir is still written normally'
  );
});
