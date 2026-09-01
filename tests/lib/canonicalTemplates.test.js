import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
// W5: canonical context templates are now authoritative under
// studio/context-templates/. The vendored Resolver's REQUIRED_READ_SET
// still expects these 15 files; they now live in the Studio layer.
const templatesDir = join(__dirname, '..', '..', 'studio', 'context-templates');

// The 15 canonical documents the vendored Resolver's REQUIRED_READ_SET
// (resources/creatio-core/resolver/resolve.py) expects to find, gating a
// squad instance between "ready" and "blocked".
const CANONICAL_DOCS = [
  'brand/context.md',
  'brand/positioning.md',
  'brand/audience.md',
  'brand/messaging.md',
  'brand/voice.md',
  'strategy/objectives.md',
  'strategy/marketing-strategy.md',
  'strategy/communication-strategy.md',
  'strategy/content-pillars.md',
  'design-system/foundations.md',
  'design-system/colors.md',
  'design-system/typography.md',
  'design-system/composition.md',
  'design-system/photography.md',
  'design-system/visual-language.md',
];

const FIXTURE_STRINGS = [
  'Test Client E2E',
  'human-e2e-test',
  '91b9fb47-695b-40ba-b731-605338db10d6',
  'objective-qualified-organic-demos',
  'pillar-source-of-truth',
  'pillar-rastreabilidade',
  'pillar-versionamento',
  'tema-1-quando-duas-referencias-concorrem',
  'asset::period::2026-09::channel-instagram-feed::01::duas-referencias::01',
];

test('all 15 canonical documents exist', async () => {
  for (const doc of CANONICAL_DOCS) {
    await readFile(join(templatesDir, doc), 'utf-8');
  }
});

test('all 15 canonical documents declare state: draft in frontmatter (the Resolver-proven field/value)', async () => {
  for (const doc of CANONICAL_DOCS) {
    const content = await readFile(join(templatesDir, doc), 'utf-8');
    assert.match(content, /^---\nstate: draft\n---\n/, `${doc} must open with a state: draft frontmatter block`);
  }
});

test('no canonical document ships state: approved by default', async () => {
  for (const doc of CANONICAL_DOCS) {
    const content = await readFile(join(templatesDir, doc), 'utf-8');
    assert.doesNotMatch(content, /state:\s*approved/, `${doc} must not ship pre-approved`);
  }
});

test('strategy/objectives.md ships an empty canonical objectives: [] block', async () => {
  const content = await readFile(join(templatesDir, 'strategy', 'objectives.md'), 'utf-8');
  const match = content.match(/```yaml\s*\n(.*?objectives:.*?)\n```/s);
  assert.ok(match, 'must contain a fenced ```yaml block with an objectives: key');
  assert.match(match[1].trim(), /^objectives:\s*\[\]$/);
});

test('strategy/content-pillars.md ships an empty canonical pillars: [] block', async () => {
  const content = await readFile(join(templatesDir, 'strategy', 'content-pillars.md'), 'utf-8');
  const match = content.match(/```yaml\s*\n(.*?pillars:.*?)\n```/s);
  assert.ok(match, 'must contain a fenced ```yaml block with a pillars: key');
  assert.match(match[1].trim(), /^pillars:\s*\[\]$/);
});

test('no canonical document contains a fabricated objective/pillar id that could pass as real', async () => {
  for (const doc of CANONICAL_DOCS) {
    const content = await readFile(join(templatesDir, doc), 'utf-8');
    assert.doesNotMatch(content, /\bid:\s*["']?(objective|pillar)-/, `${doc} must not contain a filled-in id`);
  }
});

test('zero fixture-identity leakage across the 15 canonical documents', async () => {
  for (const doc of CANONICAL_DOCS) {
    const content = await readFile(join(templatesDir, doc), 'utf-8');
    for (const fixture of FIXTURE_STRINGS) {
      assert.ok(!content.includes(fixture), `${doc} must not contain fixture string "${fixture}"`);
    }
  }
});
