import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  buildInstanceMetadata,
  writeInstanceMetadata,
  readInstanceMetadata,
  readTransitionalBundleVersion,
  readInstalledTransitionalBundleVersion,
  MANAGED_DIR,
  INSTANCE_FILENAME,
  TRANSITIONAL_BUNDLE_DIR,
  TRANSITIONAL_BUNDLE_ID,
  MANAGED_SUBDIRS,
  INSTANCE_SCHEMA_VERSION,
  LAYOUT,
} from '../../src/lib/instanceMetadata.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const resourcesDir = join(__dirname, '..', '..', 'resources');

test('buildInstanceMetadata marks the core as installed-legacy with the transitional bundle id and version', () => {
  const meta = buildInstanceMetadata({
    productVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    transitionalBundleVersion: '0.1.0-experimental',
  });

  assert.equal(meta.schemaVersion, INSTANCE_SCHEMA_VERSION);
  assert.equal(meta.product.name, 'creatio-os');
  assert.equal(meta.product.version, '0.2.0');
  assert.equal(meta.domains.core.state, 'installed-legacy');
  assert.equal(meta.domains.core.package, TRANSITIONAL_BUNDLE_ID);
  assert.equal(meta.domains.core.version, '0.1.0-experimental');
  assert.equal(meta.domains.studio.state, 'pending-source-split');
  assert.equal(meta.domains.verticals.state, 'pending-source-split');
  assert.equal(meta.domains.adapters.state, 'pending-source-split');
  assert.equal(meta.domains.externalEngines.opensquad.state, 'installed');
  assert.equal(meta.domains.externalEngines.opensquad.version, '0.1.15');
});

test('buildInstanceMetadata marks the core as not-installed when no bundle version is available', () => {
  const meta = buildInstanceMetadata({ productVersion: '0.2.0' });
  assert.equal(meta.domains.core.state, 'not-installed');
  assert.equal(meta.domains.externalEngines.opensquad.state, 'not-installed');
});

test('writeInstanceMetadata writes a stable JSON file at the client instance root (not managed/)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  const meta = buildInstanceMetadata({
    productVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    transitionalBundleVersion: '0.1.0-experimental',
  });

  await writeInstanceMetadata(dir, meta);

  // W2 CORRECTIVE: instance.json lives at the client instance ROOT,
  // not under managed/. Verify it was written there.
  const rootPath = join(dir, INSTANCE_FILENAME);
  const rootRaw = await readFile(rootPath, 'utf-8');
  const rootParsed = JSON.parse(rootRaw);
  assert.equal(rootParsed.schemaVersion, 1);
  assert.equal(rootParsed.domains.core.state, 'installed-legacy');
  assert.equal(rootParsed.domains.core.package, TRANSITIONAL_BUNDLE_ID);

  // Assert that managed/instance.json was NOT created (W2 invariant).
  const { stat } = await import('node:fs/promises');
  let managedInstanceExists = false;
  try {
    await stat(join(dir, MANAGED_DIR, INSTANCE_FILENAME));
    managedInstanceExists = true;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    managedInstanceExists = false;
  }
  assert.equal(managedInstanceExists, false, 'managed/instance.json must NOT be created');
});

test('writeInstanceMetadata is idempotent: re-writing identical metadata is a no-op for content', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  const meta = buildInstanceMetadata({
    productVersion: '0.2.0',
    transitionalBundleVersion: '0.1.0-experimental',
  });

  await writeInstanceMetadata(dir, meta);
  const first = await readFile(join(dir, INSTANCE_FILENAME), 'utf-8');

  // Second call with semantically-identical content; updatedAt may differ
  // but the rest must be preserved. Drift check must NOT fire.
  await writeInstanceMetadata(dir, meta);
  const second = await readFile(join(dir, INSTANCE_FILENAME), 'utf-8');

  const firstParsed = JSON.parse(first);
  const secondParsed = JSON.parse(second);
  assert.equal(firstParsed.domains.core.package, secondParsed.domains.core.package);
  assert.equal(firstParsed.domains.core.version, secondParsed.domains.core.version);
  assert.equal(firstParsed.product.version, secondParsed.product.version);
});

test('writeInstanceMetadata raises CREATIO_OS_INSTANCE_DRIFT on semantic drift', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  const meta = buildInstanceMetadata({
    productVersion: '0.2.0',
    transitionalBundleVersion: '0.1.0-experimental',
  });
  await writeInstanceMetadata(dir, meta);

  // Now build a divergent metadata object and attempt to overwrite.
  const divergent = buildInstanceMetadata({
    productVersion: '0.3.0',
    transitionalBundleVersion: '0.1.0-experimental',
  });

  await assert.rejects(
    () => writeInstanceMetadata(dir, divergent),
    (err) => {
      assert.equal(err.code, 'CREATIO_OS_INSTANCE_DRIFT');
      return true;
    }
  );
});

test('writeInstanceMetadata raises CREATIO_OS_INSTANCE_DRIFT on non-JSON existing file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await writeFile(join(dir, INSTANCE_FILENAME), 'this is not json\n', 'utf-8');

  const meta = buildInstanceMetadata({ productVersion: '0.2.0' });
  await assert.rejects(
    () => writeInstanceMetadata(dir, meta),
    (err) => {
      assert.equal(err.code, 'CREATIO_OS_INSTANCE_DRIFT');
      return true;
    }
  );
});

test('readInstanceMetadata returns the parsed metadata', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  const meta = buildInstanceMetadata({
    productVersion: '0.2.0',
    transitionalBundleVersion: '0.1.0-experimental',
  });
  await writeInstanceMetadata(dir, meta);

  const round = await readInstanceMetadata(dir);
  assert.equal(round.schemaVersion, 1);
  assert.equal(round.domains.core.state, 'installed-legacy');
  assert.equal(round.domains.core.package, TRANSITIONAL_BUNDLE_ID);
});

test('readInstanceMetadata returns null when the file is absent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  const round = await readInstanceMetadata(dir);
  assert.equal(round, null);
});

test('readTransitionalBundleVersion reads version from resources/creatio-core/MANIFEST.yaml', async () => {
  const v = await readTransitionalBundleVersion(resourcesDir);
  assert.equal(v, '0.1.0-experimental');
});

test('readTransitionalBundleVersion returns "" when the source manifest is missing', async () => {
  const empty = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  // No creatio-core/MANIFEST.yaml under it.
  const v = await readTransitionalBundleVersion(empty);
  assert.equal(v, '');
});

test('readInstalledTransitionalBundleVersion reads version from managed/creatio-bundle/MANIFEST.yaml', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  await mkdir(join(dir, MANAGED_DIR, TRANSITIONAL_BUNDLE_DIR), { recursive: true });
  await writeFile(
    join(dir, MANAGED_DIR, TRANSITIONAL_BUNDLE_DIR, 'MANIFEST.yaml'),
    'version: "9.9.9-from-managed"\n',
    'utf-8'
  );

  const v = await readInstalledTransitionalBundleVersion(dir);
  assert.equal(v, '9.9.9-from-managed');
});

test('readInstalledTransitionalBundleVersion returns "" when the managed manifest is missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  const v = await readInstalledTransitionalBundleVersion(dir);
  assert.equal(v, '');
});

test('MANAGED_SUBDIRS is the closed list of W2 semantic subdirs (no product)', () => {
  assert.deepEqual(MANAGED_SUBDIRS, ['core', 'studio', 'verticals', 'adapters', 'manifests']);
  assert.ok(!MANAGED_SUBDIRS.includes('product'), 'managed/product/ is forbidden');
});

// =============================================================================
// W3 — Layout marker
// =============================================================================

test('LAYOUT pins the W3 client instance layout id and version', () => {
  assert.equal(LAYOUT.ID, 'creatio-client-instance-v1');
  assert.equal(LAYOUT.VERSION, 1);
  assert.ok(Object.isFrozen(LAYOUT));
});

test('buildInstanceMetadata defaults to the W3 layout marker', () => {
  const meta = buildInstanceMetadata({
    productVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    transitionalBundleVersion: '0.1.0-experimental',
  });
  assert.ok(meta.layout, 'layout must be present by default');
  assert.equal(meta.layout.id, LAYOUT.ID);
  assert.equal(meta.layout.version, LAYOUT.VERSION);
});

test('buildInstanceMetadata accepts an explicit layout override', () => {
  const meta = buildInstanceMetadata({
    productVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    transitionalBundleVersion: '0.1.0-experimental',
    layout: { id: 'custom-layout', version: 99 },
  });
  assert.equal(meta.layout.id, 'custom-layout');
  assert.equal(meta.layout.version, 99);
});

test('buildInstanceMetadata omits layout when explicitly null (legacy repair path)', () => {
  const meta = buildInstanceMetadata({
    productVersion: '0.2.0',
    opensquadVersion: '0.1.15',
    transitionalBundleVersion: '0.1.0-experimental',
    layout: null,
  });
  assert.equal(meta.layout, undefined, 'layout must be omitted when null is passed');
});

test('writeInstanceMetadata round-trips the W3 layout marker', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  try {
    const meta = buildInstanceMetadata({
      productVersion: '0.2.0',
      opensquadVersion: '0.1.15',
      transitionalBundleVersion: '0.1.0-experimental',
    });
    await writeInstanceMetadata(dir, meta);
    const onDisk = JSON.parse(await readFile(join(dir, INSTANCE_FILENAME), 'utf-8'));
    assert.equal(onDisk.layout.id, LAYOUT.ID);
    assert.equal(onDisk.layout.version, LAYOUT.VERSION);
    // Reader is generic and round-trips unknown fields.
    const read = await readInstanceMetadata(dir);
    assert.equal(read.layout.id, LAYOUT.ID);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('readInstanceMetadata tolerates W2-era instance.json without a layout field', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-instance-'));
  try {
    const legacy = {
      schemaVersion: 1,
      installedAt: '2026-01-15T12:00:00.000Z',
      updatedAt: '2026-01-15T12:00:00.000Z',
      product: { name: 'creatio-os', version: '0.1.0' },
      domains: { core: { state: 'not-installed' } },
    };
    await writeFile(join(dir, INSTANCE_FILENAME), JSON.stringify(legacy, null, 2) + '\n', 'utf-8');
    const read = await readInstanceMetadata(dir);
    assert.equal(read.layout, undefined, 'W2-era instance.json must remain readable without a layout');
    assert.equal(read.schemaVersion, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
