// W3 — Final Check tests
// ============================================================================
// W3 changes the W2-era tests:
//   - buildReadyProject uses the W3 spec (scaffoldInstance +
//     writeClientIdentity) instead of the legacy 17-row spec.
//   - "missing top-level folder" targets `domain/` (a W3 generic root),
//     not the legacy `brand/`.
//   - New tests cover client-identity.json drift and instance.json
//     layout marker (creatio-client-instance-v1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import {
  CREATIO_INSTANCE_SPEC,
  scaffoldInstance,
} from '../../src/lib/instanceSpec.js';
import { installManagedResources, listManagedResourceRequiredPaths } from '../../src/lib/managedResources.js';
import {
  buildInstanceMetadata,
  writeInstanceMetadata,
  INSTANCE_FILENAME,
  LAYOUT,
} from '../../src/lib/instanceMetadata.js';
import {
  buildClientIdentity,
  writeClientIdentity,
  CLIENT_IDENTITY_FILENAME,
} from '../../src/lib/clientIdentity.js';
import { runFinalValidation } from '../../src/lib/finalCheck.js';
import { scaffoldOperationalWorkspace } from '../../src/lib/operationalWorkspaceSpec.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// W5: canonical context templates are now authoritative under
// studio/context-templates/.
const templatesDir = join(__dirname, '..', '..', 'studio', 'context-templates');
const resourcesDir = join(__dirname, '..', '..', 'resources');
const skillReferencesDir = join(resourcesDir, 'skills', 'claude', 'creatio-studio', 'references');

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };

async function buildReadyProject(dir) {
  // W3: scaffold from the W3 spec (6 generic roots + 8 domain subroots
  // + 15 canonical-context files). Legacy `scaffoldCreativeMarketingOS`
  // is no longer used for fresh installs.
  await scaffoldInstance(dir, CREATIO_INSTANCE_SPEC, {
    client,
    templatesDir,
    skillReferencesDir,
  });
  await scaffoldOperationalWorkspace(dir);
  // W3: write client-identity.json with the wizard data.
  const identity = buildClientIdentity({ client });
  await writeClientIdentity(dir, identity);
  // W2 managed install (preserved unchanged).
  await installManagedResources(dir, resourcesDir);
  // Skills + Claude Code integration (preserved).
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), '---\nname: creatio-studio\nversion: 1.0.0\n---\n');
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n');
  // W2: stamp technical install/version metadata. W3 default layout.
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

test('runFinalValidation reports ok:true for a fully-scaffolded W3 ready project', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);

  const result = await runFinalValidation(dir);
  assert.deepEqual(result, { ok: true, issues: [] });
});

test('runFinalValidation reports a missing W3 generic root (domain/)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'domain'), { recursive: true, force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(
    result.issues.some((i) => i.includes('domain/')),
    `expected a "domain/" issue; got: ${result.issues.join(' | ')}`
  );
});

test('runFinalValidation reports a missing W3 canonical-context file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(
    join(dir, 'domain', 'canonical-context', 'brand', 'context.md'),
    { force: true }
  );

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(
    result.issues.some((i) => i.includes('canonical-context') && i.includes('context.md')),
    `expected a canonical-context issue; got: ${result.issues.join(' | ')}`
  );
});

test('runFinalValidation reports a missing operational workspace surface', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'workspace', 'creative-direction'), { recursive: true, force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(
    result.issues.some((i) => i.includes('workspace/creative-direction')),
    `expected operational workspace issue; got: ${result.issues.join(' | ')}`,
  );
});

test('runFinalValidation fails closed when the operational workspace index drifts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await writeFile(join(dir, 'workspace', 'README.md'), 'tampered\n', 'utf-8');

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(
    result.issues.some((i) => i.includes('workspace/README.md') && i.includes('drift')),
    `expected operational workspace index drift issue; got: ${result.issues.join(' | ')}`,
  );
});

test('runFinalValidation rejects a regular file where a workspace projection directory is required', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'workspace', 'strategy'), { recursive: true, force: true });
  await writeFile(join(dir, 'workspace', 'strategy'), 'not a projection directory\n', 'utf-8');

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('workspace/strategy') && i.includes('tipo')));
});

test('runFinalValidation rejects independent content inside a workspace projection', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await writeFile(join(dir, 'workspace', 'strategy', 'independent-truth.md'), 'uncontrolled\n', 'utf-8');

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('workspace/strategy') && i.includes('conteúdo independente')));
});

test('runFinalValidation rejects a physical surface that is not linked to its canonical backing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'workspace', 'channels'), { recursive: true, force: true });
  await mkdir(join(dir, 'workspace', 'channels'));

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('workspace/channels') && i.includes('link canônico')));
});

test('runFinalValidation rejects a physical canonical backing that is itself a symlink', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'domain', 'channels'), { recursive: true, force: true });
  await symlink('assets', join(dir, 'domain', 'channels'));

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('domain/channels') && i.includes('autoridade canônica')));
});

test('runFinalValidation rejects a symlinked ancestor of a physical canonical backing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  const externalDomain = await mkdtemp(join(tmpdir(), 'creatio-os-external-domain-'));
  await buildReadyProject(dir);
  await mkdir(join(externalDomain, 'channels'));
  await rm(join(dir, 'domain'), { recursive: true, force: true });
  await symlink(externalDomain, join(dir, 'domain'));

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('domain/channels') && i.includes('autoridade canônica')));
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
  await scaffoldInstance(dir, CREATIO_INSTANCE_SPEC, {
    client,
    templatesDir,
    skillReferencesDir,
  });
  const identity = buildClientIdentity({ client });
  await writeClientIdentity(dir, identity);
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), '---\nname: creatio-studio\nversion: 1.0.0\n---\n');
  await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
  await mkdir(join(dir, '.agent', 'workflows'), { recursive: true });
  await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n');
  await writeFile(join(dir, '.agent', 'workflows', 'opensquad.md'), '# workflows\n');
  await writeInstanceMetadata(dir, buildInstanceMetadata({
    productVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    transitionalBundleVersion: '0.1.0-experimental',
  }));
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
// W3 — Client identity and layout marker.
// =============================================================================

test('runFinalValidation reports a missing client-identity.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, CLIENT_IDENTITY_FILENAME), { force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(
    result.issues.some((i) => i.includes(CLIENT_IDENTITY_FILENAME) && i.includes('ausente')),
    `expected ${CLIENT_IDENTITY_FILENAME} ausente; got: ${result.issues.join(' | ')}`
  );
});

test('runFinalValidation reports a slug that does not match the derived slug', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  // Tamper: keep the same schemaVersion but change the slug so it does
  // not match deriveStableClientSlug({ name, brand }).
  const tampered = {
    schemaVersion: 1,
    slug: 'totally-wrong-slug',
    name: 'Acme',
    brand: 'Acme Co',
    industry: 'Varejo',
    createdAt: '2026-01-15T12:00:00.000Z',
    updatedAt: '2026-01-15T12:00:00.000Z',
  };
  await writeFile(
    join(dir, CLIENT_IDENTITY_FILENAME),
    JSON.stringify(tampered, null, 2) + '\n',
    'utf-8'
  );

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(
    result.issues.some((i) => i.includes('slug nao confere')),
    `expected slug drift issue; got: ${result.issues.join(' | ')}`
  );
});

test('runFinalValidation reports a missing layout marker on instance.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  // Strip the layout marker
  const current = JSON.parse(
    await (await import('node:fs/promises')).readFile(join(dir, INSTANCE_FILENAME), 'utf-8')
  );
  delete current.layout;
  await writeFile(join(dir, INSTANCE_FILENAME), JSON.stringify(current, null, 2) + '\n', 'utf-8');

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(
    result.issues.some((i) => i.includes('layout marker')),
    `expected layout marker issue; got: ${result.issues.join(' | ')}`
  );
});

test('runFinalValidation passes with the W3 layout marker present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  // The default buildReadyProject writes the layout marker. Sanity.
  const result = await runFinalValidation(dir);
  assert.equal(result.ok, true);
  // Verify the marker is the W3 value
  const meta = JSON.parse(
    await (await import('node:fs/promises')).readFile(join(dir, INSTANCE_FILENAME), 'utf-8')
  );
  assert.equal(meta.layout.id, LAYOUT.ID);
  assert.equal(meta.layout.version, LAYOUT.VERSION);
});

test('runFinalValidation with requireLayout:false skips the layout-marker check (legacy repair path)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  // Strip the layout marker
  const current = JSON.parse(
    await (await import('node:fs/promises')).readFile(join(dir, INSTANCE_FILENAME), 'utf-8')
  );
  delete current.layout;
  await writeFile(join(dir, INSTANCE_FILENAME), JSON.stringify(current, null, 2) + '\n', 'utf-8');

  const result = await runFinalValidation(dir, { requireLayout: false });
  // No layout-marker issue raised.
  assert.ok(
    !result.issues.some((i) => i.includes('layout marker')),
    `expected no layout-marker issue; got: ${result.issues.join(' | ')}`
  );
  // Other W3 checks still pass.
  assert.equal(result.ok, true);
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

// C) FinalCheck proves that the W3 client instance root contains
//    instance.json and never under managed/.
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

// C2) W3: client-identity.json is at the client instance root, and
//      W3 generic roots + domain subroots are present.
test('[C2] buildReadyProject writes the W3 client instance surface', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);

  // client-identity.json at the root
  const rootIdentity = await stat(join(dir, CLIENT_IDENTITY_FILENAME));
  assert.ok(rootIdentity.isFile());

  // 6 generic structural roots
  for (const root of ['managed', 'domain', 'records', 'intake', 'derived', 'runtime']) {
    const s = await stat(join(dir, root));
    assert.ok(s.isDirectory(), `${root}/ must exist`);
  }
  // runtime/materialized/
  const materialized = await stat(join(dir, 'runtime', 'materialized'));
  assert.ok(materialized.isDirectory());

  // 8 domain subroots
  for (const sub of [
    'domain/canonical-context', 'domain/source-material', 'domain/projects',
    'domain/campaigns', 'domain/assets', 'domain/references',
    'domain/channels', 'domain/memory',
  ]) {
    const s = await stat(join(dir, sub));
    assert.ok(s.isDirectory(), `${sub}/ must exist`);
  }
});
