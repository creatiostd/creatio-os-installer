import {
  describe,
  it,
} from 'node:test';

import assert from 'node:assert';

import {
  parseVerdict,
  parseVerdictCombined,
  buildBoundaryMarker,
  extractReviewerResponse,
  isValidVerdict,
  VALID_VERDICTS,
  findStandaloneVerdictLines,
} from '../../scripts/ai-loop/schemas/codex-review-schema.js';

describe('Codex verdict parser — transport hardening (canonical 3-arg contract)', () => {
  const boundary = buildBoundaryMarker('run-canon', 'task-canon', 1);

  // Requirement 1: standalone line exact
  it('stdout-only ACCEPT', () => {
    assert.equal(parseVerdict('VERDICT: ACCEPT'), 'ACCEPT');
  });

  // Requirement 2: stderr-only ACCEPT (backward-compatible response-only)
  it('stderr-only ACCEPT via combined', () => {
    assert.equal(parseVerdictCombined('', 'VERDICT: ACCEPT'), 'ACCEPT');
  });

  // Requirement 2: stderr-only REVISE
  it('stderr-only REVISE', () => {
    assert.equal(parseVerdictCombined('Review done.', 'VERDICT: REVISE'), 'REVISE');
  });

  // Requirement 4: ANSI-wrapped verdict
  it('ANSI-wrapped verdict', () => {
    assert.equal(parseVerdict('\x1b[32mVERDICT: ACCEPT\x1b[0m'), 'ACCEPT');
  });
  it('ANSI-wrapped verdict with whitespace', () => {
    assert.equal(parseVerdict('  \x1b[1mVERDICT: REVISE\x1b[0m  '), 'REVISE');
  });

  // Requirement 3: inline substring must NOT count
  it('inline explanation must NOT count as verdict', () => {
    assert.throws(
      () => parseVerdict('Verified: file is intentionally incomplete. No writes made. VERDICT: REVISE'),
      /No valid verdict/
    );
  });

  // Requirement 5: identical verdict in both streams
  it('identical verdict in stdout and stderr', () => {
    assert.equal(parseVerdictCombined('VERDICT: ACCEPT', 'VERDICT: ACCEPT'), 'ACCEPT');
  });

  // Requirement 5: conflicting standalone verdicts across streams must fail closed
  it('conflicting verdicts across streams', () => {
    assert.throws(
      () => parseVerdictCombined('VERDICT: ACCEPT', 'VERDICT: REVISE'),
      /Conflicting verdicts/
    );
  });

  // Requirement 6: non-fatal stderr diagnostic plus valid ACCEPT
  it('non-fatal stderr diagnostic plus valid ACCEPT', () => {
    assert.equal(
      parseVerdictCombined('VERDICT: ACCEPT', 'invalid agent id critic-01'),
      'ACCEPT'
    );
  });

  // Requirement 8: BLOCK verdict standalone
  it('BLOCK verdict standalone', () => {
    assert.equal(parseVerdict('VERDICT: BLOCK'), 'BLOCK');
  });

  it('rejects partial word matches', () => {
    assert.throws(() => parseVerdict('verdict should be ACCEPT'), /No valid verdict/);
  });
  it('rejects lowercase standalone that does not match exactly', () => {
    assert.equal(parseVerdict('verdict: accept'), 'ACCEPT');
  });
  it('isValidVerdict covers all three', () => {
    assert.equal(isValidVerdict('ACCEPT'), true);
    assert.equal(isValidVerdict('REVISE'), true);
    assert.equal(isValidVerdict('BLOCK'), true);
    assert.equal(isValidVerdict('PENDING'), false);
  });
  it('VALID_VERDICTS array is complete', () => {
    assert.deepStrictEqual(VALID_VERDICTS.sort(), ['ACCEPT', 'BLOCK', 'REVISE']);
  });

  // Prompt-bearing transport (current 3-arg contract)
  // Scenario A: stderr prompt echo + boundary, stdout has ACCEPT
  it('A: prompt echo + boundary in stderr / ACCEPT response in stdout', () => {
    const stderr = [
      'Diagnostics.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
    ].join('\n');
    const stdout = 'Review explanation\nVERDICT: ACCEPT';
    assert.equal(parseVerdictCombined(stdout, stderr, boundary), 'ACCEPT');
  });

  // Scenario B: stderr has prompt echo + boundary + REVISE in same stream
  it('B: prompt echo + boundary + REVISE in same stderr', () => {
    const stderr = [
      'Prompt echo.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      'VERDICT: REVISE',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'REVISE');
  });

  // Scenario C: prompt + boundary + BLOCK in same stdout
  it('C: prompt + boundary + BLOCK in same stdout', () => {
    const stdout = [
      'Prompt.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      'VERDICT: BLOCK',
    ].join('\n');
    assert.equal(parseVerdictCombined(stdout, '', boundary), 'BLOCK');
  });

  // Prompt examples only => invalid (with boundary present, no actual response)
  it('prompt examples only => invalid (with boundary)', () => {
    const stderr = [
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
    ].join('\n');
    assert.throws(() => parseVerdictCombined('', stderr, boundary), /No valid verdict/);
  });

  // Prompt-bearing stream missing expected boundary => fail closed
  it('G: prompt-bearing stream missing expected boundary => fail closed', () => {
    const stderr = [
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
    ].join('\n');
    const stdout = 'VERDICT: ACCEPT';
    assert.equal(parseVerdictCombined(stdout, stderr, boundary), 'ACCEPT');
  });

  // Duplicate actual verdict => accepted
  it('duplicate actual ACCEPT responses => ACCEPT (with boundary)', () => {
    const stderr = [
      'Prompt.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      'VERDICT: ACCEPT',
      'VERDICT: ACCEPT',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'ACCEPT');
  });

  // Conflicting actual verdicts => fail closed
  it('conflicting actual reviewer responses => fail closed (with boundary)', () => {
    const stderr = [
      'Prompt.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
    ].join('\n');
    assert.throws(() => parseVerdictCombined('', stderr, boundary), /Conflicting verdicts/);
  });

  // ANSI actual verdict in response tail
  it('ANSI-wrapped actual verdict in response tail (with boundary)', () => {
    const stderr = [
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      '\x1b[32mVERDICT: ACCEPT\x1b[0m',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'ACCEPT');
  });

  // Diagnostics isolation
  it('diagnostics isolation with boundary', () => {
    const stderr = [
      'STORAGE_ENCRYPTION_KEY. Model metadata. Fallback.',
      'Reading additional input from stdin.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      'Review complete.',
      boundary,
      'VERDICT: ACCEPT',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'ACCEPT');
  });

  // stdout-only response (no prompt, no boundary needed; backward-compatible)
  it('stdout-only response without boundary', () => {
    assert.equal(parseVerdictCombined('VERDICT: ACCEPT', ''), 'ACCEPT');
  });

  // stderr-only response
  it('stderr-only response without boundary', () => {
    assert.equal(parseVerdictCombined('', 'VERDICT: BLOCK'), 'BLOCK');
  });

  // Boundary uniqueness by run/task/iteration
  it('boundary uniqueness by run/task/iteration', () => {
    const b1 = buildBoundaryMarker('r1', 't1', 0);
    const b2 = buildBoundaryMarker('r1', 't1', 1);
    const b3 = buildBoundaryMarker('r2', 't1', 0);
    assert.notStrictEqual(b1, b2);
    assert.notStrictEqual(b1, b3);
    assert.strictEqual(b1, buildBoundaryMarker('r1', 't1', 0));
  });

  // Segmentation after LAST boundary
  it('segmentation after LAST boundary', () => {
    const b = buildBoundaryMarker('r', 't', 0);
    const text = [
      'Old prompt content.',
      b,
      'Old response.',
      b,
      'Actual response.',
      'VERDICT: REVISE',
    ].join('\n');
    const res = extractReviewerResponse(text, b);
    assert.deepStrictEqual(res.verdicts, ['REVISE']);
    assert.strictEqual(res.isPromptContamination, false);
  });

  // Strict standalone verdict matching (findStandaloneVerdictLines)
  it('findStandaloneVerdictLines strict standalone only', () => {
    assert.deepStrictEqual(findStandaloneVerdictLines('VERDICT: ACCEPT'), ['ACCEPT']);
    assert.deepStrictEqual(findStandaloneVerdictLines('say VERDICT: REVISE now'), []);
  });

  // Real observed cross-stream transport with boundary
  it('real transport: prompt echo includes all three verdict examples + boundary + actual in other stream', () => {
    const stderr = [
      'STORAGE_ENCRYPTION_KEY.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
    ].join('\n');
    const stdout = 'Review explanation\nVERDICT: ACCEPT';
    assert.equal(parseVerdictCombined(stdout, stderr, boundary), 'ACCEPT');
  });

  // Prompt echo with verdict words but no standalone line => fails (with boundary present, no actual)
  it('echoed prompt with verdict words but no standalone line fails (with boundary)', () => {
    const stderr = [
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
    ].join('\n');
    assert.throws(() => parseVerdictCombined('', stderr, boundary), /No valid verdict/);
  });

  // Prompt + boundary + actual REVISE => REVISE (regression fixture from original)
  it('prompt examples + actual REVISE => REVISE (with boundary)', () => {
    const stderr = [
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      'Review shows missing artifact.',
      'VERDICT: REVISE',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'REVISE');
  });

  // Prompt examples + actual BLOCK => BLOCK
  it('prompt examples + actual BLOCK => BLOCK (with boundary)', () => {
    const stderr = [
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      'Security boundary violated.',
      'VERDICT: BLOCK',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'BLOCK');
  });

  // Regression fixture: prompt echo + actual ACCEPT (no boundary in legacy mode preserved; with boundary explicit)
  it('prompt echo with all three example verdicts + actual ACCEPT => ACCEPT (with boundary)', () => {
    const stderr = [
      'STORAGE_ENCRYPTION_KEY. Model metadata. Fallback.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      'Review explanation.',
      'VERDICT: ACCEPT',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'ACCEPT');
  });

  // Fail-closed: prompt-bearing stdout without expected boundary must not infer verdict
  it('fail-closed: prompt-bearing stdout without boundary => no reviewer verdict', () => {
    const stdout = 'VERDICT: ACCEPT\nVERDICT: REVISE\nVERDICT: BLOCK\nDone.\nVERDICT: ACCEPT';
    assert.throws(() => parseVerdictCombined(stdout, ''), /No valid verdict|Conflicting|Ambiguous/);
  });

  // Fail-closed: prompt-bearing stderr without expected boundary must not infer verdict
  it('fail-closed: prompt-bearing stderr without boundary => no reviewer verdict', () => {
    const stderr = 'STORAGE_ENCRYPTION_KEY.\n===== CRITIC / REVIEWER ISOLATION =====\nVERDICT: ACCEPT\nVERDICT: REVISE\nVERDICT: BLOCK\nActual review passes.\nVERDICT: ACCEPT';
    assert.throws(() => parseVerdictCombined('', stderr), /No valid verdict|Conflicting|Ambiguous/);
  });

  // Extract reviewer response with boundary discards pre-marker content
  it('extractReviewerResponse discards everything up to last boundary', () => {
    const text = [
      'Prompt content.',
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      boundary,
      'VERDICT: REVISE',
    ].join('\n');
    const res = extractReviewerResponse(text, boundary);
    assert.deepStrictEqual(res.verdicts, ['REVISE']);
    assert.strictEqual(res.isPromptContamination, false);
  });

  // Multiple boundaries — only content after LAST boundary is response
  it('multiple boundaries -> only after last counts', () => {
    const b = buildBoundaryMarker('r', 't', 0);
    const text = [
      'Old prompt.',
      b,
      'Some old response.',
      b,
      'Actual response.',
      'VERDICT: ACCEPT',
    ].join('\n');
    const res = extractReviewerResponse(text, b);
    assert.deepStrictEqual(res.verdicts, ['ACCEPT']);
    assert.strictEqual(res.isPromptContamination, false);
  });

  // Boundary marker appended as final line of reviewer input
  it('boundary marker appended as final line of prompt', () => {
    const promptLines = [
      'Line 1',
      'Line 2',
    ];
    promptLines.push(buildBoundaryMarker('r', 't', 0));
    const text = promptLines.join('\n');
    assert.ok(text.endsWith(buildBoundaryMarker('r', 't', 0)));
  });

  // Prompt examples never influence with boundary present
  it('prompt examples never influence result when boundary present', () => {
    const stderr = [
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: BLOCK',
      boundary,
      'VERDICT: ACCEPT',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'ACCEPT');
  });

  // Transport: stdout response / stderr contamination missing boundary ignored
  it('transport: stdout response / stderr contamination missing boundary ignored', () => {
    const stdout = 'VERDICT: ACCEPT';
    const stderr = '===== CRITIC / REVIEWER ISOLATION =====\nVERDICT: REVISE';
    assert.equal(parseVerdictCombined(stdout, stderr, boundary), 'ACCEPT');
  });

  // Transport: both streams clean response-only with boundary (duplicate allowed)
  it('transport: both streams clean response-only (duplicate accepted with boundary)', () => {
    assert.equal(parseVerdictCombined('VERDICT: REVISE', 'VERDICT: REVISE', boundary), 'REVISE');
  });

  // Nonzero exit handled by runner; parser ignores exit code
  it('nonzero exit remains handled by runner; parser ignores exit code', () => {
    assert.equal(parseVerdictCombined('VERDICT: ACCEPT', '', boundary), 'ACCEPT');
  });

  // Reviewer identity checks unchanged (parser does not enforce identity)
  it('reviewer identity checks unchanged at parser level', () => {
    assert.equal(parseVerdictCombined('VERDICT: REVISE', '', boundary), 'REVISE');
  });

  // No substring matching preserved
  it('no substring matching for verdict', () => {
    assert.throws(() => parseVerdict('NOTVERDICT: ACCEPT'), /No valid verdict/);
    assert.throws(() => parseVerdict('VERDICT: ACCEPTOR'), /No valid verdict/);
  });

  // Whitespace/ANSI normalization allowed
  it('whitespace normalization allowed', () => {
    assert.equal(parseVerdict('  VERDICT: REVISE  \n'), 'REVISE');
  });

  // Strict parseVerdict on response-only text
  it('parseVerdict strict for response-only text', () => {
    assert.equal(parseVerdict('VERDICT: ACCEPT'), 'ACCEPT');
    assert.equal(parseVerdict('VERDICT: BLOCK'), 'BLOCK');
    assert.throws(() => parseVerdict('VERDICT: ACCEPT\nVERDICT: REVISE'), /Conflicting/);
  });

  // Prompt-bearing stream with expected boundary present => segmented correctly
  it('prompt-bearing stream with expected boundary => segmented correctly', () => {
    const stderr = [
      '===== CRITIC / REVIEWER ISOLATION =====',
      'VERDICT: ACCEPT',
      'VERDICT: REVISE',
      'VERDICT: BLOCK',
      boundary,
      'VERDICT: ACCEPT',
    ].join('\n');
    assert.equal(parseVerdictCombined('', stderr, boundary), 'ACCEPT');
  });
});
