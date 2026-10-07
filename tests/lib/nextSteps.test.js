import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNextStepsMessage } from '../../src/lib/nextSteps.js';

test('buildNextStepsMessage mentions client, opensquad version, and installed skills', () => {
  const message = buildNextStepsMessage({
    client: { name: 'Acme', brand: 'Acme Co' },
    opensquadVersion: '0.1.15',
    installedSkills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });

  assert.match(message, /Acme Co/);
  assert.match(message, /0\.1\.15/);
  assert.match(message, /creatio-studio/);
});

test('buildNextStepsMessage handles no installed claude skills gracefully', () => {
  const message = buildNextStepsMessage({
    client: { name: 'Acme', brand: 'Acme Co' },
    opensquadVersion: '0.1.15',
    installedSkills: { claude: {}, opensquad: {} },
  });

  assert.match(message, /nenhuma/);
});

test('buildNextStepsMessage presents workspace/ as the operator entry without moving canonical authority', () => {
  const message = buildNextStepsMessage({
    client: { name: 'Acme', brand: 'Acme Co' },
    opensquadVersion: '0.1.15',
    installedSkills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });

  assert.match(message, /workspace\//);
  assert.match(message, /entrada operacional/i);
  assert.match(message, /one writable authority|única autoridade gravável/i);
  assert.match(message, /domain\/canonical-context\/brand/);
});
