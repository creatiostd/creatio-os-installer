import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClientFromAnswers } from '../../src/lib/wizard.js';

test('buildClientFromAnswers trims values and nests social handles', () => {
  const client = buildClientFromAnswers({
    name: '  Acme  ',
    brand: 'Acme Co',
    industry: 'Varejo',
    website: 'https://acme.com',
    instagram: '@acme',
    linkedin: '',
    facebook: undefined,
  });

  assert.deepEqual(client, {
    name: 'Acme',
    brand: 'Acme Co',
    industry: 'Varejo',
    website: 'https://acme.com',
    social: { instagram: '@acme', linkedin: '', facebook: '' },
  });
});

test('buildClientFromAnswers defaults missing optional fields to empty strings', () => {
  const client = buildClientFromAnswers({ name: 'Acme', brand: 'Acme Co', industry: 'Varejo' });
  assert.equal(client.website, '');
  assert.deepEqual(client.social, { instagram: '', linkedin: '', facebook: '' });
});
