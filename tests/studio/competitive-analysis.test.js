// competitive-analysis capabilities — Studio artifacts contract test.
// Spec: docs/superpowers/specs/2026-09-23-competitive-brief-design.md §8
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  buildCapabilityRegistry,
  getCapabilityEntry,
} from '../../src/product-operations/capabilityRegistry.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const UNIVERSAL_STANDARDS = ['evidence-before-assertion', 'context-grounded', 'human-checkpoint-always'];
const METHOD_PATH = 'studio/methods/competitive-evidence-discipline.md';
const CORPUS_TEMPLATE_PATH = 'studio/templates/competitive-corpus.template.md';
const BRIEF_TEMPLATE_PATH = 'studio/templates/competitive-brief.template.md';
const CAPTURE_SKILL_PATH = 'studio/skills/competitive-source-capture/SKILL.md';
const ANALYSIS_SKILL_PATH = 'studio/skills/competitive-analysis/SKILL.md';
const AGENT_PATH = 'studio/agents/competitive-researcher.agent.yaml';
const QA_PATH = 'studio/qa/competitive-brief-qa-criteria.md';
const LEVELS = ['OBSERVED', 'SUGGESTS', 'INDICATES', 'CANNOT_BE_DETERMINED_FROM_CORPUS'];

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function readText(rel) {
  return readFile(join(repoRoot, rel), 'utf-8');
}

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, 'file must open with a YAML frontmatter block');
  return yaml.load(m[1]);
}

test('[1] method competitive-evidence-discipline declares origins, levels and the INDICATES ceiling', async () => {
  const text = await readText(METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'competitive-evidence-discipline');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['competitive-source-capture', 'competitive-brief']);
  assert.deepEqual(fm.applies_to_agents, ['competitive-researcher']);
  for (const origin of ['public', 'client-supplied']) {
    assert.match(text, new RegExp('^\\|\\s*`' + origin + '`\\s*\\|', 'm'), `origin row "${origin}" missing`);
  }
  for (const level of LEVELS) {
    assert.match(text, new RegExp('^\\|\\s*`' + level + '`\\s*\\|', 'm'), `level row "${level}" missing`);
  }
  assert.match(text, /`client-supplied`[^\n]*nunca[^\n]*acima de `INDICATES`/, 'ceiling rule missing');
  for (const field of ['source_id', 'competitor', 'url', 'captured_at', 'origin', 'access_note', 'captured_by', 'excerpt']) {
    assert.match(text, new RegExp(`^\\s*-?\\s*${field}:`, 'm'), `corpus field "${field}" missing`);
  }
});
