import { describe, test } from 'node:test';
import assert from 'node:assert';
import { lookupRuntimeBuildReference, runtimeKeyFromBuildRef, RUNTIME_ROOTS } from '../../src/runtime/build-reference.js';
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('C06 — LookupRuntimeBuildReference', () => {
  const instanceRoot = join(tmpdir(), 'build-ref-test-' + Date.now());
  const buildDir = join(instanceRoot, RUNTIME_ROOTS.BUILDS);

  async function setup() {
    await mkdir(buildDir, { recursive: true });
  }

  test('semantic sha256:<64hex> build_ref resolves through Runtime-owned fs_key', async () => {
    await setup();
    const semantic = 'sha256:' + 'a'.repeat(64);
    const fsKey = runtimeKeyFromBuildRef(semantic);
    await writeFile(join(buildDir, `${fsKey}.json`), JSON.stringify({ build_ref: semantic, status: 'ok' }), 'utf-8');
    const result = await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    assert.ok(result, 'should return object');
    assert.strictEqual(result.build_ref, semantic);
  });

  test('missing semantic build_ref returns null', async () => {
    await setup();
    const result = await lookupRuntimeBuildReference({ instanceRoot, buildRef: 'sha256:' + 'b'.repeat(64) });
    assert.strictEqual(result, null);
  });

  test('returned object contains semantic build_ref', async () => {
    await setup();
    const semantic = 'sha256:' + 'c'.repeat(64);
    const fsKey = runtimeKeyFromBuildRef(semantic);
    await writeFile(join(buildDir, `${fsKey}.json`), JSON.stringify({ build_ref: semantic }), 'utf-8');
    const result = await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    assert.ok(result && typeof result === 'object');
    assert.strictEqual(result.build_ref, semantic);
  });

  test('returned object does NOT expose fs_key', async () => {
    await setup();
    const semantic = 'sha256:' + 'd'.repeat(64);
    const fsKey = runtimeKeyFromBuildRef(semantic);
    await writeFile(join(buildDir, `${fsKey}.json`), JSON.stringify({ build_ref: semantic }), 'utf-8');
    const result = await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    assert.strictEqual('fs_key' in result, false);
  });

  test('returned object does NOT expose physical path', async () => {
    await setup();
    const semantic = 'sha256:' + 'e'.repeat(64);
    const fsKey = runtimeKeyFromBuildRef(semantic);
    await writeFile(join(buildDir, `${fsKey}.json`), JSON.stringify({ build_ref: semantic }), 'utf-8');
    const result = await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    assert.strictEqual('path' in result, false);
    assert.strictEqual('physical_path' in result, false);
    assert.strictEqual('build_path' in result, false);
  });

  test('mismatched physical record provenance fails closed', async () => {
    await setup();
    const semantic = 'sha256:' + 'f'.repeat(64);
    const fsKey = runtimeKeyFromBuildRef(semantic);
    // Write record with DIFFERENT build_ref
    await writeFile(join(buildDir, `${fsKey}.json`), JSON.stringify({ build_ref: 'sha256:' + 'badbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbad' }), 'utf-8');
    await assert.rejects(async () => {
      await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    }, /integrity mismatch/);
  });

  test('lookup is read-only', async () => {
    await setup();
    const semantic = 'sha256:' + 'a'.repeat(64);
    const fsKey = runtimeKeyFromBuildRef(semantic);
    await writeFile(join(buildDir, `${fsKey}.json`), JSON.stringify({ build_ref: semantic }), 'utf-8');
    const before = await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    const after = await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    assert.deepStrictEqual(before, after);
  });

  test('lookup does not materialize', async () => {
    await setup();
    const semantic = 'sha256:' + 'b'.repeat(64);
    // No record; lookup should return null, not create anything
    const result = await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    assert.strictEqual(result, null);
    // Assert no new build record created beyond what previous tests may have left
    const entries = await (await import('node:fs/promises')).readdir(buildDir).catch(() => []);
    // We only assert that the specific expected file was not created
    const targetFile = join(buildDir, `${runtimeKeyFromBuildRef(semantic)}.json`);
    assert.strictEqual(entries.includes(`${runtimeKeyFromBuildRef(semantic)}.json`), false);
  });

  test('lookup does not create session', async () => {
    await setup();
    const semantic = 'sha256:' + 'c'.repeat(64);
    const fsKey = runtimeKeyFromBuildRef(semantic);
    await writeFile(join(buildDir, `${fsKey}.json`), JSON.stringify({ build_ref: semantic }), 'utf-8');
    await lookupRuntimeBuildReference({ instanceRoot, buildRef: semantic });
    const sessionsDir = join(instanceRoot, RUNTIME_ROOTS.SESSIONS);
    const existsSessions = await (await import('node:fs/promises')).access(sessionsDir).then(() => true, () => false);
    assert.strictEqual(existsSessions, false, 'session directory must not be created by lookup');
  });

  test('invalid buildRef fails closed', async () => {
    await setup();
    const result = await lookupRuntimeBuildReference({ instanceRoot, buildRef: 'bad/name' });
    assert.strictEqual(result, null);
  });
});
