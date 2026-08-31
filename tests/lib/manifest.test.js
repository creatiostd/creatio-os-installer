import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MANIFEST_FILENAME,
  createManifest,
  markReady,
  readManifest,
  writeManifest,
} from '../../src/lib/manifest.js';

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };

test('readManifest returns null when no manifest file exists', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const result = await readManifest(dir);
  assert.equal(result, null);
});

test('readManifest throws a guided error when the manifest is not valid JSON', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  await writeFile(join(dir, MANIFEST_FILENAME), 'not json {', 'utf-8');

  await assert.rejects(
    () => readManifest(dir),
    (err) => {
      assert.ok(err instanceof Error);
      assert.equal(err.code, 'CREATIO_OS_INVALID_MANIFEST');
      assert.match(err.message, /Revise/);
      assert.match(err.message, /restaure/);
      assert.match(err.message, /renomeie/);
      assert.doesNotMatch(err.message, /apague|delete|remova|exclua/i);
      return true;
    }
  );
});

test('createManifest starts as incomplete with the given client', () => {
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  assert.equal(manifest.status, 'incomplete');
  assert.equal(manifest.installer.version, '0.1.0');
  assert.deepEqual(manifest.client, client);
  assert.deepEqual(manifest.opensquad, { version: '', ides: [] });
  assert.deepEqual(manifest.skills, { claude: {}, opensquad: {} });
});

test('writeManifest then readManifest round-trips and stamps updatedAt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  const written = await writeManifest(dir, manifest);
  assert.ok(written.updatedAt);

  const raw = await readFile(join(dir, MANIFEST_FILENAME), 'utf-8');
  assert.match(raw, /"schemaVersion": 1/);

  const readBack = await readManifest(dir);
  assert.equal(readBack.status, 'incomplete');
  assert.equal(readBack.client.name, 'Acme');
});

test('markReady sets status ready and fills opensquad/skills without losing other fields', () => {
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  const ready = markReady(manifest, {
    installerVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    ides: ['claude-code', 'antigravity'],
    skills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });
  assert.equal(ready.status, 'ready');
  assert.deepEqual(ready.opensquad, { version: '0.1.15', ides: ['claude-code', 'antigravity'] });
  assert.deepEqual(ready.skills, { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} });
  assert.equal(ready.client.name, 'Acme');
  assert.equal(ready.installer.version, '0.2.0');
});

test('markReady defaults ides to an empty array when not provided', () => {
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  const ready = markReady(manifest, {
    installerVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    skills: { claude: {}, opensquad: {} },
  });
  assert.deepEqual(ready.opensquad, { version: '0.1.15', ides: [] });
});
