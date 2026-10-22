import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillDir = join(__dirname, '..', 'resources', 'skills', 'claude', 'creatio-studio');

test('vendored creatio-studio SKILL.md has name and version in front-matter', async () => {
  const content = await readFile(join(skillDir, 'SKILL.md'), 'utf-8');
  const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fmMatch, 'front-matter block not found');
  assert.match(fmMatch[1], /^name:\s*creatio-studio$/m);
  assert.match(fmMatch[1], /^version:\s*1\.0\.0$/m);
});

test('vendored creatio-studio has all 4 reference files', async () => {
  const files = await readdir(join(skillDir, 'references'));
  assert.deepEqual(
    files.sort(),
    ['briefing-diario.md', 'checklist-qualidade.md', 'contexto-cliente.md', 'roteiro-autoridade.md']
  );
});

test('vendored vidiq SKILL.md has name and version in front-matter', async () => {
  const content = await readFile(join(__dirname, '..', 'resources', 'skills', 'claude', 'vidiq', 'SKILL.md'), 'utf-8');
  const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fmMatch, 'front-matter block not found');
  assert.match(fmMatch[1], /^name:\s*vidiq$/m);
  assert.match(fmMatch[1], /^version:\s*1\.0\.0$/m);
});
