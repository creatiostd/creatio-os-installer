import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  runOpenSquadInit,
  validateOpenSquadInit,
  describeOpenSquadFailure,
  detectOpenSquadIdes,
  validateClaudeCodeIntegration,
  buildOpenSquadIdeNotice,
  sameIdeSet,
} from '../../src/lib/opensquad.js';

async function writeClaudeCodeSkill(dir) {
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n\n# OpenSquad\n', 'utf-8');
}

async function writeAntigravityFiles(dir) {
  await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
  await mkdir(join(dir, '.agent', 'workflows'), { recursive: true });
  await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n', 'utf-8');
  await writeFile(join(dir, '.agent', 'workflows', 'opensquad.md'), '# workflows\n', 'utf-8');
}

function fakeSpawn({ closeCode = null, emitError = null } = {}) {
  return () => {
    const child = new EventEmitter();
    process.nextTick(() => {
      if (emitError) child.emit('error', emitError);
      else child.emit('close', closeCode);
    });
    return child;
  };
}

test('runOpenSquadInit resolves success:true on exit code 0', async () => {
  const result = await runOpenSquadInit('/tmp/whatever', { spawnFn: fakeSpawn({ closeCode: 0 }) });
  assert.deepEqual(result, { success: true, exitCode: 0 });
});

test('runOpenSquadInit resolves success:false on non-zero exit code', async () => {
  const result = await runOpenSquadInit('/tmp/whatever', { spawnFn: fakeSpawn({ closeCode: 1 }) });
  assert.deepEqual(result, { success: false, exitCode: 1 });
});

test('runOpenSquadInit resolves success:false when the process errors (e.g. npx not found)', async () => {
  const result = await runOpenSquadInit('/tmp/whatever', {
    spawnFn: fakeSpawn({ emitError: new Error('spawn npx ENOENT') }),
  });
  assert.equal(result.success, false);
  assert.match(result.error, /ENOENT/);
});

test('validateOpenSquadInit returns valid:true with the version when the marker file exists', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-osq-'));
  await mkdir(join(dir, '_opensquad'), { recursive: true });
  await writeFile(join(dir, '_opensquad', '.opensquad-version'), '0.1.15\n');

  const result = await validateOpenSquadInit(dir);
  assert.deepEqual(result, { valid: true, version: '0.1.15' });
});

test('validateOpenSquadInit returns valid:false when the marker file is missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-osq-'));
  const result = await validateOpenSquadInit(dir);
  assert.equal(result.valid, false);
  assert.equal(result.reason, 'version-file-missing');
});

test('describeOpenSquadFailure produces a distinct message per failure reason', () => {
  const messages = [
    describeOpenSquadFailure({ valid: false, reason: 'spawn-error', detail: 'spawn npx ENOENT' }),
    describeOpenSquadFailure({ valid: false, reason: 'exit-code', detail: 'exit code 1' }),
    describeOpenSquadFailure({ valid: false, reason: 'version-file-missing' }),
    describeOpenSquadFailure({ valid: false, reason: 'empty-version-file' }),
    describeOpenSquadFailure({ valid: false, reason: 'claude-code-integration-missing' }),
    describeOpenSquadFailure({ valid: false, reason: 'algo-novo' }),
  ];

  assert.equal(new Set(messages).size, messages.length, 'each reason gets its own message');
  assert.match(messages[0], /npx/);
  assert.match(messages[0], /PATH/);
  assert.match(messages[1], /exit code 1/);
  assert.match(messages[2], /\.opensquad-version/);
  assert.doesNotMatch(messages[2], /npx/);
  assert.match(messages[3], /vazio/);
  assert.match(messages[4], /Claude Code/);
  assert.match(messages[5], /desconhecido/);
});

test('describeOpenSquadFailure for missing Claude Code integration is operational and leaks no internal details', () => {
  const message = describeOpenSquadFailure({ valid: false, reason: 'claude-code-integration-missing' });
  assert.match(message, /creatio-os init/);
  assert.doesNotMatch(message, /_ides/);
  assert.doesNotMatch(message, /_skipPrompts/);
  assert.doesNotMatch(message, /flag/i);
});

test('detectOpenSquadIdes returns claude-code only when just the Claude Code skill is present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeClaudeCodeSkill(dir);

  assert.deepEqual(await detectOpenSquadIdes(dir), ['claude-code']);
});

test('detectOpenSquadIdes returns antigravity only when just the Antigravity files are present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeAntigravityFiles(dir);

  assert.deepEqual(await detectOpenSquadIdes(dir), ['antigravity']);
});

test('detectOpenSquadIdes returns both when Claude Code and Antigravity are present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeClaudeCodeSkill(dir);
  await writeAntigravityFiles(dir);

  assert.deepEqual(await detectOpenSquadIdes(dir), ['claude-code', 'antigravity']);
});

test('detectOpenSquadIdes returns an empty array when nothing is present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  assert.deepEqual(await detectOpenSquadIdes(dir), []);
});

test('detectOpenSquadIdes requires both Antigravity files, not just one', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
  await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n', 'utf-8');

  assert.deepEqual(await detectOpenSquadIdes(dir), []);
});

test('detectOpenSquadIdes ignores a Claude Code opensquad skill with the wrong front-matter name', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: something-else\n---\n', 'utf-8');

  assert.deepEqual(await detectOpenSquadIdes(dir), []);
});

test('validateClaudeCodeIntegration is valid when claude-code is detected', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeClaudeCodeSkill(dir);

  assert.deepEqual(await validateClaudeCodeIntegration(dir), { valid: true });
});

test('validateClaudeCodeIntegration is invalid when claude-code is not detected, even with other IDEs present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeAntigravityFiles(dir);

  assert.deepEqual(await validateClaudeCodeIntegration(dir), { valid: false, reason: 'claude-code-integration-missing' });
});

test('buildOpenSquadIdeNotice mentions Claude Code as mandatory and other IDEs as optional, without leaking internal details', () => {
  const notice = buildOpenSquadIdeNotice();
  assert.match(notice, /Claude Code/);
  assert.doesNotMatch(notice, /_ides/);
  assert.doesNotMatch(notice, /_skipPrompts/);
  assert.doesNotMatch(notice, /flag/i);
});

test('sameIdeSet is true for identical arrays in the same order', () => {
  assert.equal(sameIdeSet(['claude-code', 'antigravity'], ['claude-code', 'antigravity']), true);
});

test('sameIdeSet is true regardless of order (deterministic set comparison)', () => {
  assert.equal(sameIdeSet(['antigravity', 'claude-code'], ['claude-code', 'antigravity']), true);
});

test('sameIdeSet is true for two empty arrays', () => {
  assert.equal(sameIdeSet([], []), true);
});

test('sameIdeSet is false when lengths differ', () => {
  assert.equal(sameIdeSet(['claude-code'], ['claude-code', 'antigravity']), false);
});

test('sameIdeSet is false when contents differ', () => {
  assert.equal(sameIdeSet(['claude-code'], ['antigravity']), false);
});

test('sameIdeSet is false when either side is not an array (e.g. a legacy manifest missing opensquad.ides)', () => {
  assert.equal(sameIdeSet(undefined, ['claude-code']), false);
  assert.equal(sameIdeSet(['claude-code'], undefined), false);
  assert.equal(sameIdeSet(null, []), false);
});
