import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { inspectInitTarget } from '../../src/lib/initTargetGuard.js';

test('init target guard rejects installer root and nested directories', async () => {
  const root = await mkdtemp(join(tmpdir(), 'creatio-installer-source-'));
  await mkdir(join(root, 'bin'));
  await mkdir(join(root, 'src', 'commands'), { recursive: true });
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'creatio-os', bin: { 'creatio-os': 'bin/creatio-os.js' } }));
  await writeFile(join(root, 'bin', 'creatio-os.js'), '');
  await writeFile(join(root, 'src', 'commands', 'init.js'), '');
  await mkdir(join(root, 'scratch'));

  assert.equal((await inspectInitTarget(root)).safe, false);
  assert.equal((await inspectInitTarget(join(root, 'scratch'))).safe, false);
});

test('init target guard accepts an ordinary new project directory', async () => {
  const project = await mkdtemp(join(tmpdir(), 'creatio-client-project-'));
  assert.deepEqual(await inspectInitTarget(project), { safe: true, target: await realpath(project) });
});
