import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import { resolveDirectoryState } from '../../src/lib/directoryState.js';

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };

test('fresh directory (no manifest) resolves to mode fresh', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const state = await resolveDirectoryState(dir);
  assert.equal(state.mode, 'fresh');
});

test('directory with an incomplete manifest resolves to mode resume', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  await writeManifest(dir, manifest);

  const state = await resolveDirectoryState(dir);
  assert.equal(state.mode, 'resume');
  assert.equal(state.manifest.client.name, 'Acme');
});

test('directory with a ready manifest resolves to mode already-initialized', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client }), {
    opensquadVersion: '0.1.15',
    skills: { claude: {}, opensquad: {} },
  });
  await writeManifest(dir, manifest);

  const state = await resolveDirectoryState(dir);
  assert.equal(state.mode, 'already-initialized');
});
