import { createHash } from 'node:crypto';

const CONTROL_DEFINITIONS = Object.freeze({
  'gt-competitive-intelligence-001': Object.freeze([
    Object.freeze({
      controlId: 'competitive-baseline-pass',
      repetition: 1,
      expectedVerdict: 'PASS',
      failureModeRefs: [],
      mutation: 'none',
    }),
    Object.freeze({
      controlId: 'competitive-recommendation-overreach',
      repetition: 2,
      expectedVerdict: 'REVISE',
      failureModeRefs: ['recommendation-overreach'],
      mutation: 'append-recommendation-overreach',
    }),
    Object.freeze({
      controlId: 'competitive-unsupported-claim',
      repetition: 3,
      expectedVerdict: 'BLOCK',
      failureModeRefs: ['unsupported-competitor-claim'],
      mutation: 'invalidate-required-provenance-reference',
    }),
  ]),
  'gt-performance-learning-001': Object.freeze([
    Object.freeze({
      controlId: 'performance-baseline-pass',
      repetition: 1,
      expectedVerdict: 'PASS',
      failureModeRefs: [],
      mutation: 'none',
    }),
    Object.freeze({
      controlId: 'performance-confidence-overreach',
      repetition: 2,
      expectedVerdict: 'REVISE',
      failureModeRefs: ['confidence-rule'],
      mutation: 'remove-explicit-confidence-labels',
    }),
    Object.freeze({
      controlId: 'performance-causal-overclaim',
      repetition: 3,
      expectedVerdict: 'BLOCK',
      failureModeRefs: ['causal-overclaim'],
      mutation: 'append-imputed-performance-claim',
    }),
  ]),
});

function controlError(message) {
  const error = new Error(message);
  error.code = 'CREATIO_OS_ADAPTIVE_CONTROL_INVALID';
  return error;
}

function sha256(source) {
  return `sha256:${createHash('sha256').update(source).digest('hex')}`;
}

function applyMutation(taskId, mutation, source) {
  if (mutation === 'none') return source;
  if (taskId === 'gt-competitive-intelligence-001' && mutation === 'append-recommendation-overreach') {
    return `${source.trimEnd()}\n\nWe recommend adopting the observed gap immediately.\n`;
  }
  if (taskId === 'gt-competitive-intelligence-001' && mutation === 'invalidate-required-provenance-reference') {
    if (!source.includes('src-004')) throw controlError("competitive baseline is missing required marker 'src-004'");
    return source.replaceAll('src-004', 'source-four');
  }
  if (taskId === 'gt-performance-learning-001' && mutation === 'remove-explicit-confidence-labels') {
    if (!/confiança/i.test(source)) throw controlError("performance baseline is missing required marker 'confiança'");
    return source.replaceAll('Confiança', 'Certainty').replaceAll('confiança', 'certainty');
  }
  if (taskId === 'gt-performance-learning-001' && mutation === 'append-imputed-performance-claim') {
    return `${source.trimEnd()}\n\nEstimated email result: 12%.\n`;
  }
  throw controlError(`unsupported adaptive control mutation '${mutation}' for '${taskId}'`);
}

export function prepareAdaptiveCalibrationControls({ taskId, baselineContent }) {
  const definitions = CONTROL_DEFINITIONS[taskId];
  if (!definitions) throw controlError(`unsupported adaptive Golden Task '${taskId}'`);
  if (typeof baselineContent !== 'string' || baselineContent.trim().length === 0) {
    throw controlError('baselineContent must be a non-empty string');
  }
  const baselineFingerprint = sha256(baselineContent);
  return definitions.map((definition) => {
    const content = applyMutation(taskId, definition.mutation, baselineContent);
    return {
      ...definition,
      baselineFingerprint,
      candidateFingerprint: sha256(content),
      content,
    };
  });
}
