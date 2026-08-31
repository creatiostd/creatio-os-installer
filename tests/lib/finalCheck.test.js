import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import { CREATIVE_MARKETING_OS_SPEC, scaffoldCreativeMarketingOS } from '../../src/lib/creativeMarketingOsSpec.js';
import { installManagedResources, listManagedResourceRequiredPaths } from '../../src/lib/managedResources.js';
import { runFinalValidation } from '../../src/lib/finalCheck.js';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'src', 'templates');
const resourcesDir = join(__dirname, '..', '..', 'resources');
const skillReferencesDir = join(resourcesDir, 'skills', 'claude', 'creatio-studio', 'references');

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };

async function buildReadyProject(dir) {
  await scaffoldCreativeMarketingOS(dir, { client, templatesDir, skillReferencesDir });
  await installManagedResources(dir, resourcesDir);
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), '---\nname: creatio-studio\nversion: 1.0.0\n---\n');
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n');
  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client }), {
    installerVersion: '0.2.0',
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

test('runFinalValidation reports a missing OpenSquad Claude Code integration', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true, force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('.claude/skills/opensquad/SKILL.md')));
});

test('runFinalValidation reports a missing managed resource (kernel resolver)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, '_creatio-core', 'resolver', 'resolve.py'), { force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes(join('_creatio-core', 'resolver', 'resolve.py'))));
});

test('runFinalValidation reports a missing squad source (squad.yaml)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'squads', 'monthly-content-planning', 'squad.yaml'), { force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes(join('squads', 'monthly-content-planning', 'squad.yaml'))));
});

test('runFinalValidation rejects a fresh install that somehow shipped runtime artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await writeFile(join(dir, 'squads', 'monthly-content-planning', 'instance.yaml'), 'status: ready\n');

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('instance.yaml')));
});

test('runFinalValidation passes for a fully-scaffolded project including all managed resource paths', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);

  for (const requiredPath of listManagedResourceRequiredPaths()) {
    // sanity: buildReadyProject's helper really did install these
    await stat(join(dir, requiredPath));
  }
  const result = await runFinalValidation(dir);
  assert.equal(result.ok, true);
});

test('runFinalValidation catches a legacy ready project that never had the Claude Code integration', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await scaffoldCreativeMarketingOS(dir, { client, templatesDir, skillReferencesDir });
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), '---\nname: creatio-studio\nversion: 1.0.0\n---\n');
  await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
  await mkdir(join(dir, '.agent', 'workflows'), { recursive: true });
  await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n');
  await writeFile(join(dir, '.agent', 'workflows', 'opensquad.md'), '# workflows\n');
  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client }), {
    installerVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    skills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });
  await writeManifest(dir, manifest);

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('opensquad')));
});
