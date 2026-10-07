import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { inspectProductionRoot } from '../../src/connectors/local-fs-production-root.js';

test('production root inspection is scoped and requires content review', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-prod-root-'));
  await writeFile(join(root, 'brief.md'), 'draft');
  const result = await inspectProductionRoot({ root, paths: ['brief.md'], clientId: 'creatio-studio', workId: 'work-001' });
  assert.equal(result.status, 'READY_FOR_CONTENT_REVIEW');
  assert.equal(result.productionBindingApproved, false);
  assert.deepEqual(result.capabilities, ['fs.read', 'fs.stat', 'fs.list']);
});

test('production root inspection denies path escape and symlink escape', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-prod-root-'));
  const outside = await mkdtemp(join(tmpdir(), 'creatio-prod-outside-'));
  await symlink(outside, join(root, 'escape'));
  await assert.rejects(inspectProductionRoot({ root, paths: ['../outside'], clientId: 'c', workId: 'w' }), /fora da raiz/);
  await assert.rejects(inspectProductionRoot({ root, paths: ['escape'], clientId: 'c', workId: 'w' }), /fora da raiz/);
});

test('production root inspection denies root symlink and missing binding', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-prod-root-'));
  const link = join(await mkdtemp(join(tmpdir(), 'creatio-prod-link-')), 'root');
  await symlink(root, link);
  await assert.rejects(inspectProductionRoot({ root: link, paths: ['.'], clientId: 'c', workId: 'w' }), /link simbólico/);
  await assert.rejects(inspectProductionRoot({ root, paths: ['.'], clientId: '', workId: 'w' }), /clientId/);
  await assert.rejects(inspectProductionRoot({ root: join(root, 'missing'), paths: ['.'], clientId: 'c', workId: 'w' }), { code: 'ENOENT' });
  await assert.rejects(inspectProductionRoot({ root, paths: ['missing'], clientId: 'c', workId: 'w' }), { code: 'ENOENT' });
});
