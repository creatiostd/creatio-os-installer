import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runInit } from '../../src/commands/init.js';
import { applyInstanceUpdate } from '../../src/lib/instanceUpdater.js';
import { readInstalledStudioRecord } from '../../src/lib/studioInstaller.js';
import { buildStudioIntegrityReport } from '../../src/lib/studioIntegrity.js';

const sourceRoot = join(import.meta.dirname, '../..');
const exec = promisify(execFile);
const stamp = '2026-10-07T17:00:00.000Z';
const historyName = 'studio-' + stamp.replace(/[:.]/g, '-') + '.json';

async function fixture(t, failHistory) {
  const scratch = await mkdtemp(join(tmpdir(), 'creatio-history-delivery-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const dir = join(scratch, 'instance');
  const oldStudio = join(scratch, 'old-studio');
  await mkdir(dir);
  await cp(join(sourceRoot, 'studio'), oldStudio, { recursive: true });
  const manifest = await readFile(join(oldStudio, 'MANIFEST.yaml'), 'utf8');
  await writeFile(join(oldStudio, 'MANIFEST.yaml'), manifest.replace(/version: ".*?"/, 'version: "0.0.1-delivery-fixture"'));
  const result = await runInit(dir, {
    installerVersion: '0.3.0-experimental',
    templatesDir: join(sourceRoot, 'studio/context-templates'),
    skillsSourceDir: join(sourceRoot, 'resources/skills'),
    managedResourcesDir: join(sourceRoot, 'resources'),
    studioSourceDir: oldStudio,
    wizard: async () => ({ name: 'Internal', brand: 'Internal', industry: 'Software', website: '', social: {} }),
    openSquadRun: async () => {
      await mkdir(join(dir, '.claude/skills/opensquad'), { recursive: true });
      await writeFile(join(dir, '.claude/skills/opensquad/SKILL.md'), '---\nname: opensquad\n---\n# OpenSquad\n');
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    logger: { log() {}, error() {} },
  });
  assert.equal(result.status, 'ready');
  assert.equal((await readInstalledStudioRecord({ instanceRoot: dir })).version, '0.0.1-delivery-fixture');
  await writeFile(join(dir, 'domain/assets/client-note.txt'), 'keep this');
  if (failHistory) {
    await mkdir(join(dir, 'managed/studio/upgrade-history', historyName), { recursive: true });
    // Fix only the child's ISO timestamp so the real history write hits the
    // collision. The operation marker directory remains usable.
    await writeFile(join(dir, '.history-clock.mjs'), 'Date.prototype.toISOString = () => ' + JSON.stringify(stamp) + ';\n');
  }
  return dir;
}

async function verifyApplied(dir) {
  assert.notEqual((await readInstalledStudioRecord({ instanceRoot: dir })).version, '0.0.1-delivery-fixture');
  assert.equal((await buildStudioIntegrityReport({ instanceRoot: dir })).ok, true);
  assert.equal(await readFile(join(dir, 'domain/assets/client-note.txt'), 'utf8'), 'keep this');
}

test('updater propagates nonfatal audit warning after real applied upgrade', async t => {
  const dir = await fixture(t, true);
  t.mock.method(Date.prototype, 'toISOString', () => stamp);
  const result = await applyInstanceUpdate(dir, { sourceRoot });
  await verifyApplied(dir);
  assert.equal(result.applied, true);
  assert.equal(result.result.historyFile, null);
  assert.equal(result.warnings?.[0]?.code, 'UPGRADE_HISTORY_WRITE_FAILED');
  assert.deepEqual(result.warnings, result.result.warnings);
});

test('CLI explicitly warns after applied upgrade with missing history and does not encourage retry', async t => {
  const dir = await fixture(t, true);
  const preview = await exec(process.execPath, [join(sourceRoot, 'bin/creatio-os.js'), 'update'], { cwd: dir });
  assert.match(preview.stdout, /Prévia apenas/);
  assert.equal(preview.stderr, '');
  const result = await exec(process.execPath, ['--import', join(dir, '.history-clock.mjs'), join(sourceRoot, 'bin/creatio-os.js'), 'update', '--apply'], { cwd: dir });
  await verifyApplied(dir);
  assert.match(result.stdout, /Atualização aplicada com avisos/);
  assert.match(result.stderr, /UPGRADE_HISTORY_WRITE_FAILED/);
  assert.match(result.stderr, /não repita.*update --apply/i);
  assert.deepEqual(await readdir(join(dir, 'managed/studio/upgrade-history', historyName)), []);
  const previous = (await readdir(join(dir, 'managed/studio'))).filter(p => p.startsWith('_prev_'));
  assert.equal(previous.length, 1);
});

test('CLI successful history path stays clean and subsequent update is a no-op', async t => {
  const dir = await fixture(t, false);
  const result = await exec(process.execPath, [join(sourceRoot, 'bin/creatio-os.js'), 'update', '--apply'], { cwd: dir });
  await verifyApplied(dir);
  assert.match(result.stdout, /Atualização aplicada\./);
  assert.equal(result.stderr, '');
  const history = await readdir(join(dir, 'managed/studio/upgrade-history'));
  assert.equal(history.length, 1);
  const record = JSON.parse(await readFile(join(dir, 'managed/studio/upgrade-history', history[0]), 'utf8'));
  assert.equal(record.from.version, '0.0.1-delivery-fixture');
  const next = await exec(process.execPath, [join(sourceRoot, 'bin/creatio-os.js'), 'update', '--apply'], { cwd: dir });
  assert.match(next.stdout, /Nenhuma alteração/);
  assert.equal(next.stderr, '');
  assert.deepEqual(await readdir(join(dir, 'managed/studio/upgrade-history')), history);
});

const requiresFilePermissions = { skip: process.platform === 'win32' || process.getuid?.() === 0 };

async function readOnlyLegacyIndex(dir) {
  const legacy = await readFile(join(sourceRoot, 'tests/fixtures/operational-workspace-readme-v1.md'), 'utf8');
  await writeFile(join(dir, 'workspace/README.md'), legacy);
  await chmod(join(dir, 'workspace/README.md'), 0o444);
  return legacy;
}

test('partial updater failure retains committed Studio and audit warning', requiresFilePermissions, async t => {
  const dir = await fixture(t, true);
  const legacy = await readOnlyLegacyIndex(dir);
  t.mock.method(Date.prototype, 'toISOString', () => stamp);
  let failure;
  try { await applyInstanceUpdate(dir, { sourceRoot }); } catch (error) { failure = error; }
  assert.equal(failure?.code, 'EACCES');
  await verifyApplied(dir);
  assert.equal(await readFile(join(dir, 'workspace/README.md'), 'utf8'), legacy);
  assert.equal(failure.partialUpdate?.studioApplied, true);
  assert.equal(failure.partialUpdate.failedAction, 'refresh-workspace-index');
  assert.equal(failure.partialUpdate.result.historyFile, null);
  assert.equal(failure.partialUpdate.warnings[0].code, 'UPGRADE_HISTORY_WRITE_FAILED');
  assert.equal((await readdir(join(dir, 'managed/studio'))).filter(p => p.startsWith('_prev_')).length, 1);
});

test('CLI partial failure displays committed Studio and warning while retaining exit 1', requiresFilePermissions, async t => {
  const dir = await fixture(t, true);
  await readOnlyLegacyIndex(dir);
  let failure;
  try {
    await exec(process.execPath, ['--import', join(dir, '.history-clock.mjs'), join(sourceRoot, 'bin/creatio-os.js'), 'update', '--apply'], { cwd: dir });
  } catch (error) { failure = error; }
  assert.equal(failure?.code, 1);
  await verifyApplied(dir);
  assert.match(failure.stderr, /Studio.*aplicad[ao].*instância.*incompleta/i);
  assert.match(failure.stderr, /UPGRADE_HISTORY_WRITE_FAILED/);
  assert.match(failure.stderr, /não repita.*update --apply/i);
  assert.match(failure.stderr, /Falha na atualização.*EACCES/);
  assert.doesNotMatch(failure.stdout, /Atualização aplicada\./);
});
