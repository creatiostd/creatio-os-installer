import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildFirstUseGuide } from '../../src/lib/firstUseGuide.js';

test('first-use guide reports draft context and human gates without mutation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-first-use-'));
  await mkdir(join(dir, 'domain', 'canonical-context', 'brand'), { recursive: true });
  await writeFile(join(dir, 'domain', 'canonical-context', 'brand', 'context.md'), '---\nstate: draft\n---\n');
  const text = await buildFirstUseGuide(dir);
  assert.match(text, /context\.md: draft/);
  assert.match(text, /Intake → Work → Job → execução governada → Deliverable → revisão/);
  assert.match(text, /aprovação humana/i);
  assert.match(text, /Nenhuma execução foi iniciada/);
});
