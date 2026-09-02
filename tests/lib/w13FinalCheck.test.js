// W13 — tests/lib/w13FinalCheck.test.js
// ============================================================================
// W13 finalCheck integration: when `checkManagedVerticals: true`,
// runFinalValidation must surface drift and unrecorded files
// without auto-repairing. When the option is omitted (default),
// fresh installs with no verticals must still pass (no regression).
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { runFinalValidation } from '../../src/lib/finalCheck.js';
import { installManagedVertical } from '../../src/lib/verticalInstaller.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const canonicalSourceRoot = join(repoRoot, 'verticals');
const canonicalVerticalId = 'monthly-content-planning';

async function mkTmp(prefix) {
  return mkdtemp(join(tmpdir(), `creatio-w13fc-${prefix}-`));
}

async function buildSyntheticSourcePackage({ id, version }) {
  const root = await mkTmp('source-');
  const pkgDir = join(root, id);
  await mkdir(join(pkgDir, 'blueprint'), { recursive: true });
  await mkdir(join(pkgDir, 'state-machine'), { recursive: true });
  await mkdir(join(pkgDir, 'workflow'), { recursive: true });
  await mkdir(join(pkgDir, 'contracts'), { recursive: true });
  await mkdir(join(pkgDir, 'registries'), { recursive: true });
  const m = {
    vertical_id: id,
    vertical_version: version,
    schema_version: '0.1.0-experimental',
    capabilities: ['x'],
    compatibility: ['platform-core:0.1.0-experimental'],
    extension_surface: {
      blueprint: { path: `verticals/${id}/blueprint/${id}.blueprint.yaml`, id, version },
      state_machine: { path: `verticals/${id}/state-machine/${id}.state-machine.yaml`, id, version },
      workflow: { path: `verticals/${id}/workflow/synthetic.workflow.yaml`, id: 'w', version },
      contracts: [{ id: 'c', version, path: `verticals/${id}/contracts/c.contract.md` }],
      registries: [{ id: 'r', version, path: `verticals/${id}/registries/r.yaml`, count: 1, vendor_agnostic: true }],
      bindings: {},
    },
  };
  await writeFile(join(pkgDir, 'manifest.creatio-vertical.json'), JSON.stringify(m));
  await writeFile(join(pkgDir, 'blueprint', `${id}.blueprint.yaml`), '# bp\n');
  await writeFile(join(pkgDir, 'state-machine', `${id}.state-machine.yaml`), '# sm\n');
  await writeFile(join(pkgDir, 'workflow', 'synthetic.workflow.yaml'), '# wf\n');
  await writeFile(join(pkgDir, 'contracts', 'c.contract.md'), '# c\n');
  await writeFile(join(pkgDir, 'registries', 'r.yaml'), 'r: 1\n');
  return root;
}

test('[W13-FC-1] runFinalValidation: checkManagedVerticals opt-in is false by default', async () => {
  // Fresh empty dir; default option must NOT add managed-vertical
  // issues. The validation may produce OTHER issues for a totally
  // empty root (missing folders etc.), but none should be of the
  // W13 "vertical gerenciado" form because the option is off.
  const root = await mkTmp('empty-');
  try {
    const r = await runFinalValidation(root);
    const w13issues = r.issues.filter((s) => s.includes('vertical gerenciado'));
    assert.deepEqual(w13issues, [], 'no W13 issues when option is off');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('[W13-FC-2] runFinalValidation: checkManagedVerticals passes for a clean install', async () => {
  const root = await mkTmp('clean-');
  const sourceRoot = await buildSyntheticSourcePackage({ id: 'fc-clean', version: '0.1.0' });
  try {
    await installManagedVertical({ instanceRoot: root, sourceRoot, verticalId: 'fc-clean' });
    const r = await runFinalValidation(root, { checkManagedVerticals: true });
    const w13issues = r.issues.filter((s) => s.includes('vertical gerenciado'));
    assert.deepEqual(w13issues, []);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(sourceRoot, { recursive: true, force: true });
  }
});

test('[W13-FC-3] runFinalValidation: checkManagedVerticals reports a content drift', async () => {
  const root = await mkTmp('drift-');
  const sourceRoot = await buildSyntheticSourcePackage({ id: 'fc-drift', version: '0.1.0' });
  try {
    await installManagedVertical({ instanceRoot: root, sourceRoot, verticalId: 'fc-drift' });
    // Tamper with one managed file.
    const tampered = join(root, 'managed', 'verticals', 'fc-drift', 'blueprint', 'fc-drift.blueprint.yaml');
    await writeFile(tampered, '# TAMPERED\n');
    const r = await runFinalValidation(root, { checkManagedVerticals: true });
    const w13issues = r.issues.filter((s) => s.includes('vertical gerenciado'));
    assert.equal(w13issues.length, 1);
    assert.match(w13issues[0], /drift em .*blueprint/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(sourceRoot, { recursive: true, force: true });
  }
});

test('[W13-FC-4] runFinalValidation: checkManagedVerticals reports a missing managed file', async () => {
  const root = await mkTmp('miss-');
  const sourceRoot = await buildSyntheticSourcePackage({ id: 'fc-miss', version: '0.1.0' });
  try {
    await installManagedVertical({ instanceRoot: root, sourceRoot, verticalId: 'fc-miss' });
    await rm(join(root, 'managed', 'verticals', 'fc-miss', 'blueprint', 'fc-miss.blueprint.yaml'));
    const r = await runFinalValidation(root, { checkManagedVerticals: true });
    const w13issues = r.issues.filter((s) => s.includes('vertical gerenciado'));
    assert.equal(w13issues.length, 1);
    assert.match(w13issues[0], /arquivo gerenciado ausente/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(sourceRoot, { recursive: true, force: true });
  }
});

test('[W13-FC-5] runFinalValidation: checkManagedVerticals reports an unrecorded file', async () => {
  const root = await mkTmp('extra-');
  const sourceRoot = await buildSyntheticSourcePackage({ id: 'fc-extra', version: '0.1.0' });
  try {
    await installManagedVertical({ instanceRoot: root, sourceRoot, verticalId: 'fc-extra' });
    await writeFile(join(root, 'managed', 'verticals', 'fc-extra', 'sneaky.txt'), 'hi');
    const r = await runFinalValidation(root, { checkManagedVerticals: true });
    const w13issues = r.issues.filter((s) => s.includes('vertical gerenciado'));
    assert.equal(w13issues.length, 1);
    assert.match(w13issues[0], /arquivo nao registrado presente: sneaky\.txt/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(sourceRoot, { recursive: true, force: true });
  }
});

test('[W13-FC-6] runFinalValidation: checkManagedVerticals can verify the W6 canonical install', async () => {
  const root = await mkTmp('canonical-');
  try {
    await installManagedVertical({
      instanceRoot: root,
      sourceRoot: canonicalSourceRoot,
      verticalId: canonicalVerticalId,
    });
    const r = await runFinalValidation(root, { checkManagedVerticals: true });
    const w13issues = r.issues.filter((s) => s.includes('vertical gerenciado'));
    assert.deepEqual(w13issues, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
