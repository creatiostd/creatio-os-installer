import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runOpenSquadInit, validateOpenSquadInit, describeOpenSquadFailure } from '../../src/lib/opensquad.js';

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
    describeOpenSquadFailure({ valid: false, reason: 'algo-novo' }),
  ];

  assert.equal(new Set(messages).size, messages.length, 'each reason gets its own message');
  assert.match(messages[0], /npx/);
  assert.match(messages[0], /PATH/);
  assert.match(messages[1], /exit code 1/);
  assert.match(messages[2], /\.opensquad-version/);
  assert.doesNotMatch(messages[2], /npx/);
  assert.match(messages[3], /vazio/);
  assert.match(messages[4], /desconhecido/);
});
