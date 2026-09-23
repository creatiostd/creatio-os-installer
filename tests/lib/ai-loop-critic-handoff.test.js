/**
 * AI-LOOP-HARDEN-02A — Command verdict transport regression.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  parseVerdict,
  parseVerdictCombined,
  findStandaloneVerdictLines,
  parseCommandVerdictJsonl,
  buildBoundaryMarker,
  isValidVerdict,
} from '../../scripts/ai-loop/schemas/codex-review-schema.js';
import { buildReviewerPrompt } from '../../scripts/ai-loop/codex-runner.js';

describe('ParseCommandVerdictJsonl — command transport', () => {
  // A. Completed command ACCEPT -> ACCEPT
  it('A: completed command ACCEPT', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=ACCEPT\\n","exit_code":0,"status":"completed"}}';
    assert.equal(parseCommandVerdictJsonl(out), 'ACCEPT');
  });

  // B. Completed command REVISE -> REVISE
  it('B: completed command REVISE', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=REVISE\\n","exit_code":0,"status":"completed"}}';
    assert.equal(parseCommandVerdictJsonl(out), 'REVISE');
  });

  // C. Completed command BLOCK -> BLOCK
  it('C: completed command BLOCK', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=BLOCK\\n","exit_code":0,"status":"completed"}}';
    assert.equal(parseCommandVerdictJsonl(out), 'BLOCK');
  });

  // D. Agent_message containing CREATIO_VERDICT=ACCEPT does NOT count
  it('D: agent_message with token does NOT count', () => {
    const out = '{"type":"message","message":{"content":"CREATIO_VERDICT=ACCEPT"}}';
    assert.throws(() => parseCommandVerdictJsonl(out), /No valid/);
  });

  // E. Textual VERDICT: ACCEPT alone does NOT count for command transport
  it('E: textual VERDICT line does NOT count', () => {
    assert.throws(() => parseCommandVerdictJsonl('VERDICT: ACCEPT'), /No valid/);
  });

  // F. Item.started command does NOT count
  it('F: item.started does NOT count', () => {
    const out = '{"type":"item.started","item":{"type":"command_execution"}}';
    assert.throws(() => parseCommandVerdictJsonl(out), /No valid/);
  });

  // G. Completed command with exit_code!= 0 does NOT count
  it('G: exit_code non-zero does NOT count', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=ACCEPT\\n","exit_code":1,"status":"completed"}}';
    assert.throws(() => parseCommandVerdictJsonl(out), /No valid/);
  });

  // H. Output with extra prose does NOT count
  it('H: extra prose in aggregated_output does NOT count', () => {
    const out = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'command_execution',
        aggregated_output: 'some explanation\nCREATIO_VERDICT=ACCEPT\nmore\n',
        exit_code: 0,
        status: 'completed',
      },
    });
    assert.throws(
      () => parseCommandVerdictJsonl(out),
      /Invalid authoritative verdict command output/
    );
  });

  it('H2: verdict followed by explanatory stdout fails closed', () => {
    const out = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'command_execution',
        aggregated_output:
          'CREATIO_VERDICT=ACCEPT\nTransport proof verified: extra explanation\n',
        exit_code: 0,
        status: 'completed',
      },
    });
    assert.throws(
      () => parseCommandVerdictJsonl(out),
      /Invalid authoritative verdict command output/
    );
  });

  it('H3: explanatory stdout before verdict fails closed', () => {
    const out = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'command_execution',
        aggregated_output:
          'review complete\nCREATIO_VERDICT=ACCEPT\n',
        exit_code: 0,
        status: 'completed',
      },
    });
    assert.throws(
      () => parseCommandVerdictJsonl(out),
      /Invalid authoritative verdict command output/
    );
  });

  it('H4: surrounding whitespace around verdict fails closed', () => {
    const out = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'command_execution',
        aggregated_output: ' CREATIO_VERDICT=ACCEPT \n',
        exit_code: 0,
        status: 'completed',
      },
    });
    assert.throws(
      () => parseCommandVerdictJsonl(out),
      /Invalid authoritative verdict command output/
    );
  });

  it('H5: contaminated verdict followed by valid verdict still fails closed', () => {
    const contaminated = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'command_execution',
        aggregated_output:
          'CREATIO_VERDICT=ACCEPT\nextra explanation\n',
        exit_code: 0,
        status: 'completed',
      },
    });

    const valid = JSON.stringify({
      type: 'item.completed',
      item: {
        type: 'command_execution',
        aggregated_output: 'CREATIO_VERDICT=ACCEPT\n',
        exit_code: 0,
        status: 'completed',
      },
    });

    assert.throws(
      () => parseCommandVerdictJsonl(contaminated + '\n' + valid),
      /Invalid authoritative verdict command output/
    );
  });

  // I. Two identical verdict command events fail closed
  it('I: two identical verdict events fail closed', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=ACCEPT\\n","exit_code":0,"status":"completed"}}\n{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=ACCEPT\\n","exit_code":0,"status":"completed"}}';
    assert.throws(() => parseCommandVerdictJsonl(out), /More than one/);
  });

  // J. Conflicting verdict command events fail closed
  it('J: conflicting verdict events fail closed', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=ACCEPT\\n","exit_code":0,"status":"completed"}}\n{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=REVISE\\n","exit_code":0,"status":"completed"}}';
    assert.throws(() => parseCommandVerdictJsonl(out), /Conflicting/);
  });

  // K. Non-JSON OmniRoute prefix lines are ignored
  it('K: non-JSON prefix lines ignored', () => {
    const out = '[OMNIROUTE] some route info\n{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=REVISE\\n","exit_code":0,"status":"completed"}}\n';
    assert.equal(parseCommandVerdictJsonl(out), 'REVISE');
  });

  // L. Unrelated command_execution events are ignored
  it('L: unrelated command events ignored', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"ls -la\\n","exit_code":0,"status":"completed"}}\n{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=BLOCK\\n","exit_code":0,"status":"completed"}}';
    assert.equal(parseCommandVerdictJsonl(out), 'BLOCK');
  });

  // M. CRLF final newline may normalize safely
  it('M: CRLF final newline normalizes', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=ACCEPT\\r\\n","exit_code":0,"status":"completed"}}';
    assert.equal(parseCommandVerdictJsonl(out), 'ACCEPT');
  });

  // Zero valid verdict events -> fail
  it('zero events fail', () => {
    assert.throws(() => parseCommandVerdictJsonl(''), /No valid/);
  });

  // Incomplete status -> fail
  it('incomplete status fails', () => {
    const out = '{"type":"item.completed","item":{"type":"command_execution","aggregated_output":"CREATIO_VERDICT=ACCEPT\\n","exit_code":0,"status":"incomplete"}}';
    assert.throws(() => parseCommandVerdictJsonl(out), /No valid/);
  });

  // Non-JSON malformed with no valid verdict -> fail
  it('malformed JSON with no verdict fails', () => {
    assert.throws(() => parseCommandVerdictJsonl('not json at all'), /No valid/);
  });
});

describe('Existing strict textual parser preserved', () => {
  it('N: parseVerdict standalone remains', () => {
    assert.equal(parseVerdict('VERDICT: ACCEPT'), 'ACCEPT');
  });
  it('parseVerdictCombined still works', () => {
    assert.equal(parseVerdictCombined('', 'VERDICT: REVISE'), 'REVISE');
  });
  it('findStandaloneVerdictLines preserved', () => {
    const lines = findStandaloneVerdictLines('VERDICT: BLOCK\nother');
    assert.deepStrictEqual(lines, ['BLOCK']);
  });
  it('boundary marker preserved', () => {
    const b = buildBoundaryMarker('r', 't', 1);
    assert.ok(b.includes('<<<CREATIO_REVIEW_INPUT_END:r:t:1>>>'));
  });
  it('isValidVerdict preserved', () => {
    assert.ok(isValidVerdict('ACCEPT'));
    assert.ok(!isValidVerdict('BAD'));
  });
});

describe('Critic prompt command-verdict contract', () => {
  it('O: prompt contains command-verdict contract', () => {
    const p = buildReviewerPrompt({ id: 't', title: 'T', objective: 'O' }, { iteration: 0, taskId: 't', runId: 'r' });
    assert.ok(p.includes('CREATIO_VERDICT=ACCEPT'), 'ACCEPT token missing');
    assert.ok(p.includes('CREATIO_VERDICT=REVISE'), 'REVISE token missing');
    assert.ok(p.includes('CREATIO_VERDICT=BLOCK'), 'BLOCK token missing');
    assert.ok(p.includes('executing exactly one verdict command'), 'command-emission instruction missing');
    assert.ok(p.includes('must contain ONLY that printf operation'), 'pure verdict-command requirement missing');
    assert.ok(p.includes('Do NOT append echo'), 'combined-command prohibition missing');
  });

  it('P: prompt no longer makes final textual VERDICT line authoritative', () => {
    const p = buildReviewerPrompt({ id: 't', title: 'T', objective: 'O' }, { iteration: 0, taskId: 't', runId: 'r' });
    assert.ok(!p.includes('Your final non-empty output line MUST be exactly one of'), 'old authoritative line still present');
    assert.ok(!p.includes('VERDICT: ACCEPT'), 'old VERDICT line still authoritative-contract');
    // Must include new contract lines instead
    assert.ok(p.includes('authoritative verdict'), 'new authoritative clause missing');
  });

  it('prompt instructs no file writes', () => {
    const p = buildReviewerPrompt({ id: 't', title: 'T', objective: 'O' }, { iteration: 0, taskId: 't', runId: 'r' });
    assert.ok(p.includes('Do NOT write any file'), 'no file write prohibition missing');
  });
});
