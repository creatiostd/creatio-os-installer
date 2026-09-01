// W3 — Creative & Marketing OS (LEGACY SPEC) characterization test
// ============================================================================
// The legacy 17-row spec lives in `src/lib/creativeMarketingOsSpec.js` as
// a HISTORICAL ARTIFACT. W3 fresh installs no longer wire through it; they
// go through `scaffoldInstance` and the W3 spec in `instanceSpec.js`.
//
// This test remains as a CHARACTERIZATION check: the legacy renderer
// still produces its 17 top-level folders, the social-channel subdirs,
// and renders the brand context with the wizard data. It is NOT a
// contract for fresh W3 installs — only proof that the legacy path is
// still readable (so legacy ready projects can be inspected/backfilled
// without surprises).
//
// The W3 fresh-install surface is covered by `tests/lib/instanceSpec.test.js`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  CREATIVE_MARKETING_OS_SPEC,
  scaffoldCreativeMarketingOS,
} from '../../src/lib/creativeMarketingOsSpec.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// LEGACY COMPATIBILITY: this test exercises the legacy 17-row spec
// (scaffoldCreativeMarketingOS). It points at the single authoritative
// template source (studio/context-templates/, W5) so the 15 canonical
// docs read identically here as in the W3 fresh-install path. The
// legacy 14 placeholder groups (analytics, assets, ...) live in the
// same Studio source as README.md.
const templatesDir = join(__dirname, '..', '..', 'studio', 'context-templates');
const skillReferencesDir = join(
  __dirname, '..', '..', 'resources', 'skills', 'claude', 'creatio-studio', 'references'
);

const client = {
  name: 'Acme',
  brand: 'Acme Co',
  industry: 'Varejo',
  website: 'https://acme.com',
  social: { instagram: '@acme', linkedin: 'acme-co', facebook: 'acmeco' },
};

test('legacy scaffoldCreativeMarketingOS still produces all 17 top-level folders (characterization)', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-legacy-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    const s = await stat(join(target, entry.dir));
    assert.ok(s.isDirectory(), `${entry.dir}/ should exist`);
  }
});

test('legacy scaffoldCreativeMarketingOS still produces the channels/[instagram,facebook,linkedin,other] subdirs (characterization)', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-legacy-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  for (const sub of ['instagram', 'facebook', 'linkedin', 'other']) {
    assert.ok((await stat(join(target, 'channels', sub))).isDirectory());
  }
});

test('legacy scaffoldCreativeMarketingOS still renders brand/context.md with the real client data (characterization)', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-legacy-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  const content = await readFile(join(target, 'brand', 'context.md'), 'utf-8');
  assert.match(content, /Acme Co/);
  assert.match(content, /Varejo/);
  assert.match(content, /@acme/);
});
