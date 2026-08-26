import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNextStepsMessage } from '../../src/lib/nextSteps.js';

test('buildNextStepsMessage mentions client, opensquad version, installed skills, and detected IDEs', () => {
  const message = buildNextStepsMessage({
    client: { name: 'Acme', brand: 'Acme Co' },
    opensquadVersion: '0.1.15',
    installedSkills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
    ides: ['claude-code'],
  });

  assert.match(message, /Acme Co/);
  assert.match(message, /0\.1\.15/);
  assert.match(message, /creatio-studio/);
  assert.match(message, /claude-code/);
});

test('buildNextStepsMessage lists every detected IDE', () => {
  const message = buildNextStepsMessage({
    client: { name: 'Acme', brand: 'Acme Co' },
    opensquadVersion: '0.1.15',
    installedSkills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
    ides: ['claude-code', 'antigravity'],
  });

  assert.match(message, /claude-code, antigravity/);
});

test('buildNextStepsMessage handles no installed claude skills gracefully', () => {
  const message = buildNextStepsMessage({
    client: { name: 'Acme', brand: 'Acme Co' },
    opensquadVersion: '0.1.15',
    installedSkills: { claude: {}, opensquad: {} },
    ides: ['claude-code'],
  });

  assert.match(message, /nenhuma/);
});
