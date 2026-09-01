import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import { CREATIVE_MARKETING_OS_SPEC, scaffoldCreativeMarketingOS } from '../../src/lib/creativeMarketingOsSpec.js';
import { installManagedResources, listManagedResourceRequiredPaths } from '../../src/lib/managedResources.js';
import { buildInstanceMetadata, writeInstanceMetadata, INSTANCE_FILENAME } from '../../src/lib/instanceMetadata.js';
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
  // W2: stamp technical install/version metadata.
  await writeInstanceMetadata(dir, buildInstanceMetadata({
    productVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    transitionalBundleVersion: '0.1.0-experimental',
  }));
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

test('runFinalValidation reports a missing managed resource (transitional bundle resolver)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'managed', 'creatio-bundle', 'resolver', 'resolve.py'), { force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes(join('managed', 'creatio-bundle', 'resolver', 'resolve.py'))));
});

test('runFinalValidation reports a missing instance.json on a fresh install', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, INSTANCE_FILENAME), { force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes(INSTANCE_FILENAME)));
});

test('runFinalValidation rejects a fresh install that somehow shipped runtime artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await writeFile(join(dir, 'managed', 'creatio-bundle', 'instance.yaml'), 'status: ready\n');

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

// =============================================================================
// W2 CORRECTIVE — Final validation must check BOTH root instance.json AND
// legacy compiled squad as SEPARATE checks.
// =============================================================================

// D) FinalCheck validates instance.json at the client instance root.
test('[D] runFinalValidation validates instance.json at the instance root (not managed/instance.json)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);

  // Sanity: instance.json lives at the client instance root.
  const rootInstance = await stat(join(dir, INSTANCE_FILENAME));
  assert.ok(rootInstance.isFile(), 'instance.json must be at the instance root');

  // Final validation must pass with the root instance.json present.
  const result = await runFinalValidation(dir);
  assert.equal(result.ok, true);
});

// L) FinalCheck fails if the legacy compiled squad is missing — and the
//    failure message is SEPARATE from the instance.json one (do not
//    conflate the two checks).
test('[L] runFinalValidation fails if the legacy compiled squad is missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  // Remove the legacy compiled squad entirely.
  await rm(join(dir, 'squads', 'monthly-content-planning'), { recursive: true, force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  // The dedicated error message names the legacy compiled squad, not
  // instance.json.
  assert.ok(
    result.issues.some(
      (i) => i.includes('squad legado') && i.includes('LEGACY COMPILED ENGINE REPRESENTATION')
    ),
    'must have a dedicated legacy-squad error message'
  );
  // The legacy squad error must NOT be conflated with the instance.json
  // error — these are two separate checks.
  assert.ok(
    !result.issues.some((i) => i.includes('squad legado') && i.includes('instance.json ausente'))
  );
});

// C) Preflight detects root instance.json collision (tested via preflight).
//    FinalCheck also implicitly proves this by re-running validation on
//    a project that has its instance.json at the root. This is the
//    companion test for the preflight collision path.
test('[C] buildReadyProject writes instance.json at the root, never under managed/', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);

  // instance.json is at the root.
  const rootInstance = await stat(join(dir, INSTANCE_FILENAME));
  assert.ok(rootInstance.isFile());

  // managed/instance.json does NOT exist.
  let managedInstanceExists = false;
  try {
    await stat(join(dir, 'managed', 'instance.json'));
    managedInstanceExists = true;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    managedInstanceExists = false;
  }
  assert.equal(managedInstanceExists, false, 'managed/instance.json must NOT be created');
});
