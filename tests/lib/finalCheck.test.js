import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import { CREATIVE_MARKETING_OS_SPEC, scaffoldCreativeMarketingOS } from '../../src/lib/creativeMarketingOsSpec.js';
import { runFinalValidation, creativeMarketingOsExists } from '../../src/lib/finalCheck.js';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'src', 'templates');
const skillReferencesDir = join(__dirname, '..', '..', 'resources', 'skills', 'claude', 'creatio-studio', 'references');

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };

async function buildReadyProject(dir) {
  await scaffoldCreativeMarketingOS(dir, { client, templatesDir, skillReferencesDir });
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), '---\nname: creatio-studio\nversion: 1.0.0\n---\n');
  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client }), {
    opensquadVersion: '0.1.15',
    ides: ['claude-code'],
    skills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });
  await writeManifest(dir, manifest);
}

test('runFinalValidation reports ok:true for a fully-scaffolded ready project', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);

  const result = await runFinalValidation(dir);
  assert.deepEqual(result, { ok: true, issues: [] });
});

test('runFinalValidation reports a missing top-level folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'brand'), { recursive: true, force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('brand/')));
});

test('runFinalValidation reports a missing manifest', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, '.creatio-os.json'), { force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.includes('manifesto ausente'));
});

test('creativeMarketingOsExists is false for an empty directory and true after scaffolding', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  assert.equal(await creativeMarketingOsExists(dir), false);

  await buildReadyProject(dir);
  assert.equal(await creativeMarketingOsExists(dir), true);

  await rm(join(dir, CREATIVE_MARKETING_OS_SPEC[0].dir), { recursive: true, force: true });
  assert.equal(await creativeMarketingOsExists(dir), false, 'one missing folder is enough');
});
