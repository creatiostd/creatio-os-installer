// W3 — Client Identity tests
// ============================================================================
// Six tests covering the W3 client-identity contract:
//   1. deriveStableClientSlug: deterministic, kebab-case, idempotent
//   2. buildClientIdentity: omits empty fields, no fabricated values
//   3. writeClientIdentity: writes fresh file on first call
//   4. writeClientIdentity: idempotent re-run preserves createdAt, refreshes updatedAt
//   5. writeClientIdentity: content drift raises CREATIO_OS_CLIENT_IDENTITY_CONFLICT
//   6. readClientIdentity: returns null on ENOENT, throws on parse failure

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CLIENT_IDENTITY_FILENAME,
  CLIENT_IDENTITY_SCHEMA_VERSION,
  deriveStableClientSlug,
  buildClientIdentity,
  writeClientIdentity,
  readClientIdentity,
} from '../../src/lib/clientIdentity.js';

const NOW = () => '2026-01-15T12:00:00.000Z';
const LATER = () => '2026-02-20T08:30:00.000Z';

async function freshDir() {
  return mkdtemp(join(tmpdir(), 'creatio-os-client-identity-'));
}

test('deriveStableClientSlug: deterministic, kebab-case, idempotent', () => {
  const client = { name: 'Acme Co.', brand: 'Acme Co' };
  const a = deriveStableClientSlug(client);
  const b = deriveStableClientSlug(client);
  assert.equal(a, b);
  assert.equal(a, 'acme-co');
  // ASCII-fold: café -> cafe
  assert.equal(deriveStableClientSlug({ name: 'Café & Co' }), 'cafe-co');
  // Non-ASCII stripped, only [a-z0-9] survive, deduped
  assert.equal(deriveStableClientSlug({ name: 'Foo!!! Bar?? Baz' }), 'foo-bar-baz');
  // Slug cap at 48 chars
  const long = 'a'.repeat(60);
  assert.ok(deriveStableClientSlug({ name: long }).length <= 48);
  // Empty when both name and brand are empty
  assert.equal(deriveStableClientSlug({ name: '', brand: '' }), '');
  // Falls back to brand if name is missing
  assert.equal(deriveStableClientSlug({ brand: 'Brand Only' }), 'brand-only');
});

test('buildClientIdentity: omits empty fields, no fabricated values', () => {
  const id = buildClientIdentity({
    client: { name: 'Acme', brand: 'Acme Co' },
    now: NOW,
  });
  assert.equal(id.schemaVersion, CLIENT_IDENTITY_SCHEMA_VERSION);
  assert.equal(id.slug, 'acme');
  assert.equal(id.name, 'Acme');
  assert.equal(id.brand, 'Acme Co');
  assert.equal(id.createdAt, '2026-01-15T12:00:00.000Z');
  assert.equal(id.updatedAt, '2026-01-15T12:00:00.000Z');
  // empty fields OMITTED, not blanked:
  assert.equal(id.industry, undefined);
  assert.equal(id.website, undefined);
  assert.equal(id.social, undefined);
  // No fabricated company/legal/UUID
  assert.equal(id.company, undefined);
  assert.equal(id.legalName, undefined);
  assert.equal(id.id, undefined);
});

test('buildClientIdentity: includes only non-empty social handles', () => {
  const id = buildClientIdentity({
    client: {
      name: 'Acme',
      brand: 'Acme Co',
      social: { instagram: '@acme', linkedin: 'acme-co', facebook: '' },
    },
    now: NOW,
  });
  assert.deepEqual(id.social, { instagram: '@acme', linkedin: 'acme-co' });
  // facebook was empty, so it must be OMITTED, not present as ''
  assert.equal(id.social.facebook, undefined);
});

test('buildClientIdentity: throws on empty name+brand', () => {
  assert.throws(
    () => buildClientIdentity({ client: { name: '', brand: '' }, now: NOW }),
    /cannot derive a stable slug/
  );
});

test('writeClientIdentity: writes fresh file on first call', async () => {
  const dir = await freshDir();
  try {
    const identity = buildClientIdentity({
      client: { name: 'Acme', brand: 'Acme Co' },
      now: NOW,
    });
    const written = await writeClientIdentity(dir, identity, { now: NOW });
    assert.equal(written.slug, 'acme');
    const onDisk = JSON.parse(
      await readFile(join(dir, CLIENT_IDENTITY_FILENAME), 'utf-8')
    );
    assert.equal(onDisk.schemaVersion, CLIENT_IDENTITY_SCHEMA_VERSION);
    assert.equal(onDisk.slug, 'acme');
    assert.equal(onDisk.createdAt, '2026-01-15T12:00:00.000Z');
    assert.equal(onDisk.updatedAt, '2026-01-15T12:00:00.000Z');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('writeClientIdentity: idempotent re-run preserves createdAt, refreshes updatedAt', async () => {
  const dir = await freshDir();
  try {
    const identity = buildClientIdentity({
      client: { name: 'Acme', brand: 'Acme Co' },
      now: NOW,
    });
    await writeClientIdentity(dir, identity, { now: NOW });
    // Re-run with a LATER now()
    const refreshed = await writeClientIdentity(dir, identity, { now: LATER });
    assert.equal(refreshed.createdAt, '2026-01-15T12:00:00.000Z',
      'createdAt must be preserved on idempotent re-run');
    assert.equal(refreshed.updatedAt, '2026-02-20T08:30:00.000Z',
      'updatedAt must be refreshed');
    // On disk too
    const onDisk = JSON.parse(
      await readFile(join(dir, CLIENT_IDENTITY_FILENAME), 'utf-8')
    );
    assert.equal(onDisk.createdAt, '2026-01-15T12:00:00.000Z');
    assert.equal(onDisk.updatedAt, '2026-02-20T08:30:00.000Z');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('writeClientIdentity: content drift raises CREATIO_OS_CLIENT_IDENTITY_CONFLICT', async () => {
  const dir = await freshDir();
  try {
    const identity = buildClientIdentity({
      client: { name: 'Acme', brand: 'Acme Co' },
      now: NOW,
    });
    await writeClientIdentity(dir, identity, { now: NOW });
    // Same wizard, but write a diverged identity (different brand)
    const drifted = buildClientIdentity({
      client: { name: 'Acme', brand: 'Acme Corporation' },
      now: NOW,
    });
    await assert.rejects(
      writeClientIdentity(dir, drifted, { now: NOW }),
      (err) => {
        assert.equal(err.code, 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT');
        assert.equal(err.detail.existingSlug, 'acme');
        assert.equal(err.detail.derivedSlug, 'acme');
        assert.equal(err.detail.reason, 'content-drift');
        return true;
      }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('writeClientIdentity: parse failure on existing file raises conflict', async () => {
  const dir = await freshDir();
  try {
    // Pre-populate with garbage
    await writeFile(join(dir, CLIENT_IDENTITY_FILENAME), 'not-valid-json{', 'utf-8');
    const identity = buildClientIdentity({
      client: { name: 'Acme', brand: 'Acme Co' },
      now: NOW,
    });
    await assert.rejects(
      writeClientIdentity(dir, identity, { now: NOW }),
      (err) => {
        assert.equal(err.code, 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT');
        assert.equal(err.detail.reason, 'parse-failure');
        return true;
      }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('writeClientIdentity: schema-mismatch on existing file raises conflict', async () => {
  const dir = await freshDir();
  try {
    // Pre-populate with a different schema version
    await writeFile(
      join(dir, CLIENT_IDENTITY_FILENAME),
      JSON.stringify({ schemaVersion: 99, slug: 'x' }),
      'utf-8'
    );
    const identity = buildClientIdentity({
      client: { name: 'Acme', brand: 'Acme Co' },
      now: NOW,
    });
    await assert.rejects(
      writeClientIdentity(dir, identity, { now: NOW }),
      (err) => {
        assert.equal(err.code, 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT');
        assert.equal(err.detail.reason, 'schema-mismatch');
        return true;
      }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('readClientIdentity: returns null on ENOENT', async () => {
  const dir = await freshDir();
  try {
    const result = await readClientIdentity(dir);
    assert.equal(result, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('readClientIdentity: returns parsed object on success', async () => {
  const dir = await freshDir();
  try {
    const identity = buildClientIdentity({
      client: { name: 'Acme', brand: 'Acme Co' },
      now: NOW,
    });
    await writeClientIdentity(dir, identity, { now: NOW });
    const read = await readClientIdentity(dir);
    assert.equal(read.slug, 'acme');
    assert.equal(read.name, 'Acme');
    assert.equal(read.brand, 'Acme Co');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('readClientIdentity: throws conflict on parse failure', async () => {
  const dir = await freshDir();
  try {
    await writeFile(join(dir, CLIENT_IDENTITY_FILENAME), 'not-json', 'utf-8');
    await assert.rejects(
      readClientIdentity(dir),
      (err) => {
        assert.equal(err.code, 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT');
        assert.equal(err.detail.reason, 'parse-failure');
        return true;
      }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
