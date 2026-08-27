import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import { resolveDirectoryState } from '../../src/lib/directoryState.js';

async function writeClaudeCodeSkill(dir) {
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n', 'utf-8');
}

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

test('directory with a ready manifest AND a real Claude Code integration resolves to mode already-initialized', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  await writeClaudeCodeSkill(dir);
  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client }), {
    installerVersion: '0.1.1',
    opensquadVersion: '0.1.15',
    ides: ['claude-code'],
    skills: { claude: {}, opensquad: {} },
  });
  await writeManifest(dir, manifest);

  const state = await resolveDirectoryState(dir);
  assert.equal(state.mode, 'already-initialized');
});

test('a legacy ready manifest WITHOUT the Claude Code integration on disk resolves to mode ready-needs-repair, not already-initialized', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  // Simulates the real pilot: OpenSquad was installed only for Antigravity,
  // and the manifest predates the `opensquad.ides` field entirely.
  await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
  await mkdir(join(dir, '.agent', 'workflows'), { recursive: true });
  await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n', 'utf-8');
  await writeFile(join(dir, '.agent', 'workflows', 'opensquad.md'), '# workflows\n', 'utf-8');
  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client }), {
    installerVersion: '0.1.1',
    opensquadVersion: '0.1.15',
    skills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });
  await writeManifest(dir, manifest);

  const state = await resolveDirectoryState(dir);
  assert.equal(state.mode, 'ready-needs-repair');
  assert.equal(state.manifest.client.name, 'Acme');
});
