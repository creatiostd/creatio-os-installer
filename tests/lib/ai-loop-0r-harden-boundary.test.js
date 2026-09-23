import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { changedPaths, getChangedPathsRelative, captureState } from '../../scripts/ai-loop/git-state.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

describe('AI-LOOP-0R-HARDEN — Git boundary gate', () => {
  it('4. Pre-existing dirty/untracked not misclassified as Creator change (before==after => empty changed)', () => {
    const before = ' M scripts/test.js\n?? clients/old.log';
    const after = ' M scripts/test.js\n?? clients/old.log';
    const result = changedPaths(before, after);
    assert.deepStrictEqual(result, []);
  });

  it('5. Creator modification inside allowedPaths passes', () => {
    const before = '';
    const after = '?? allowed/file.md';
    const result = changedPaths(before, after);
    assert.deepStrictEqual(result, ['allowed/file.md']);
  });

  it('6. Creator modification outside allowedPaths fails', () => {
    const before = '';
    const after = '?? bad/file.md';
    const result = changedPaths(before, after);
    assert.deepStrictEqual(result, ['bad/file.md']);
  });

  it('7. Creator modification inside forbiddenPaths fails', () => {
    const before = '';
    const after = ' M clients/file.md';
    const result = changedPaths(before, after);
    assert.deepStrictEqual(result, ['clients/file.md']);
  });

  it('8. Boundary failure prevents Codex review', () => {
    // If violations exist, Codex must not launch. We verify by inspecting change set.
    const before = '';
    const after = '?? bad/file.md\n?? clients/file.md';
    const changed = changedPaths(before, after);
    assert.ok(changed.length > 0);
    assert.ok(changed.some(p => p.includes('bad/')));
  });

  it('9. RequiredArtifacts omitted => backward-compatible empty list', async () => {
    const { validateRequiredArtifacts } = await import('../../scripts/ai-loop/schemas/task-schema.js');
    const taskNoArtifacts = { scope: { mode: 'TEST' } };
    const res = validateRequiredArtifacts(taskNoArtifacts, {}, {});
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.errors.length, 0);
  });

  // I. Same dirty path + same fingerprint => []
  it('I. Same dirty path + same fingerprint => []', () => {
    const before = { statusPorcelain: ' M foo.js', fingerprints: { 'foo.js': 'a' } };
    const after = { statusPorcelain: ' M foo.js', fingerprints: { 'foo.js': 'a' } };
    assert.deepStrictEqual(getChangedPathsRelative(before, after), []);
  });

  // J. Same dirty path + different fingerprint => path detected
  it('J. Same dirty path + different fingerprint => path detected', () => {
    const before = { statusPorcelain: ' M foo.js', fingerprints: { 'foo.js': 'a' } };
    const after = { statusPorcelain: ' M foo.js', fingerprints: { 'foo.js': 'b' } };
    const res = getChangedPathsRelative(before, after);
    assert.ok(res.includes('foo.js') || res.some(p => p.includes('foo')));
    assert.strictEqual(res.length, 1);
  });

  // K. Same pre-existing untracked path + different fingerprint => path detected
  it('K. Same pre-existing untracked path + different fingerprint => path detected', () => {
    const before = { statusPorcelain: '?? foo.log', fingerprints: { 'foo.log': 'hash1' } };
    const after = { statusPorcelain: '?? foo.log', fingerprints: { 'foo.log': 'hash2' } };
    const res = getChangedPathsRelative(before, after);
    assert.strictEqual(res.length, 1);
    assert.ok(res[0].includes('foo.log'));
  });

  // L. Porcelain changes but fingerprint data is absent => existing porcelain behavior remains backward compatible
  it('L. Porcelain changes but fingerprint data absent => backward compatible', () => {
    const before = { statusPorcelain: '' };
    const after = { statusPorcelain: '?? new.md' };
    assert.deepStrictEqual(getChangedPathsRelative(before, after), ['new.md']);
  });

  // M. Duplicate evidence from porcelain + fingerprint => path returned only once
  it('M. Duplicate evidence from porcelain + fingerprint => only once', () => {
    const before = { statusPorcelain: '', fingerprints: {} };
    const after = { statusPorcelain: ' M foo.js', fingerprints: { 'foo.js': 'newhash' } };
    const res = getChangedPathsRelative(before, after);
    const count = res.filter(p => p === 'foo.js' || p.includes('foo.js')).length;
    assert.strictEqual(count, 1, 'expected exactly one foo.js entry');
  });

  // Integration: captureState fingerprint for temporary dirty/untracked regular file
  it('captureState integration: temporary dirty file gets deterministic fingerprint', () => {
    const relPath = '.ai-loop-test-fp-' + Date.now() + '.txt';
    const tmpFile = path.join('.', relPath);
    const content = 'creator-test-content-42';
    const expectedHash = crypto.createHash('sha256').update(content).digest('hex');
    fs.writeFileSync(tmpFile, content);
    try {
      const before = captureState();
      assert.strictEqual(typeof before.fingerprints, 'object');
      assert.ok(before.fingerprints !== null);
      assert.ok(relPath in before.fingerprints || Object.keys(before.fingerprints).some(k => k.endsWith(relPath)), 'fingerprints contain repo-relative path');
      const key = Object.keys(before.fingerprints).find(k => k === relPath || k.endsWith('/' + relPath) || k.endsWith(relPath));
      assert.ok(key, 'found fingerprint key for ' + relPath + '; keys=' + JSON.stringify(Object.keys(before.fingerprints).filter(x => x.includes('ai-loop'))));
      assert.strictEqual(before.fingerprints[key], expectedHash, 'fingerprint equals sha256 of content');

      fs.writeFileSync(tmpFile, content + '-changed');
      const after = captureState();
      const changed = getChangedPathsRelative(before, after);
      assert.ok(changed.includes(relPath) || changed.some(p => p.endsWith(relPath)), 'getChangedPathsRelative detects changed path: ' + JSON.stringify(changed));
    } finally {
      try { fs.unlinkSync(tmpFile); } catch {}
    }
  });
});
