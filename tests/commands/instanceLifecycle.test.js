import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { diagnoseInstance } from '../../src/lib/instanceDoctor.js';
import { applyInstanceUpdate, applyWorkspaceIndexRefresh, planInstanceUpdate, planWorkspaceIndexRefresh } from '../../src/lib/instanceUpdater.js';
import { buildOperationalWorkspaceReadme } from '../../src/lib/operationalWorkspaceSpec.js';
import { runInit } from '../../src/commands/init.js';

test('doctor reports missing manifest without mutating target', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-doctor-'));
  const result = await diagnoseInstance(dir);
  assert.equal(result.ok, false);
  assert.match(result.issues.join(' '), /manifesto/i);
});

test('doctor reports structural drift of a ready instance', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-doctor-'));
  await writeFile(join(dir, '.creatio-os.json'), JSON.stringify({ schemaVersion: 1, status: 'ready', installer: { name: 'creatio-os', version: '0.2.0' }, client: { name: 'Acme', brand: 'Acme', industry: 'Retail', website: '', social: {} }, opensquad: { version: '0.1.15', ides: ['claude-code'] }, creatioCore: { version: '0.1.0' }, skills: { claude: {}, opensquad: {} }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }));
  const result = await diagnoseInstance(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.length > 0);
});

test('update planning refuses an instance with drift', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-update-'));
  const result = await planInstanceUpdate(dir, { sourceRoot: join(import.meta.dirname, '..', '..') });
  assert.equal(result.ready, false);
  assert.equal(result.actions.length, 0);
});

test('workspace index refresh accepts only the known generated V1 index', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-index-upgrade-'));
  await mkdir(join(dir, 'workspace'));
  const legacy = await readFile(join(import.meta.dirname, '..', 'fixtures', 'operational-workspace-readme-v1.md'), 'utf8');
  await writeFile(join(dir, 'workspace', 'README.md'), legacy);
  assert.equal((await planWorkspaceIndexRefresh(dir)).kind, 'refresh-workspace-index');
  await applyWorkspaceIndexRefresh(dir);
  assert.equal(await readFile(join(dir, 'workspace', 'README.md'), 'utf8'), buildOperationalWorkspaceReadme());
  await writeFile(join(dir, 'workspace', 'README.md'), 'edited by operator\n');
  await assert.rejects(planWorkspaceIndexRefresh(dir), /desconhecido/);
});

test('update migrates a known index and preserves client-owned content', async () => {
  const sourceRoot = join(import.meta.dirname, '..', '..');
  const dir = await mkdtemp(join(tmpdir(), 'creatio-instance-update-'));
  const client = { name: 'Acme', brand: 'Acme', industry: 'Retail', website: '', social: { instagram: '', linkedin: '', facebook: '' } };
  const result = await runInit(dir, {
    installerVersion: '0.2.0',
    templatesDir: join(sourceRoot, 'studio', 'context-templates'),
    skillsSourceDir: join(sourceRoot, 'resources', 'skills'),
    managedResourcesDir: join(sourceRoot, 'resources'),
    studioSourceDir: join(sourceRoot, 'studio'),
    wizard: async () => client,
    openSquadRun: async () => {
      await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
      await writeFile(join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n\n# OpenSquad\n');
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    logger: { log() {}, error() {} },
  });
  assert.equal(result.status, 'ready');
  const legacy = await readFile(join(import.meta.dirname, '..', 'fixtures', 'operational-workspace-readme-v1.md'), 'utf8');
  await writeFile(join(dir, 'workspace', 'README.md'), legacy);
  await writeFile(join(dir, 'domain', 'assets', 'client-note.txt'), 'preserve me');
  const plan = await planInstanceUpdate(dir, { sourceRoot });
  assert.deepEqual(plan.actions, [{ kind: 'refresh-workspace-index', from: 'v1', to: 'v2' }]);
  await applyInstanceUpdate(dir, { sourceRoot });
  assert.equal(await readFile(join(dir, 'domain', 'assets', 'client-note.txt'), 'utf8'), 'preserve me');
  assert.equal((await diagnoseInstance(dir)).ok, true);
});
