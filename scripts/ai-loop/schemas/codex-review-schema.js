/**
 * Schema for Codex review result (VERDICT parser).
 * Normalized for real Codex stdout: ANSI stripped, line endings normalized,
 * last non-empty line used as boundary, accepts trailing punctuation/explanation.
 */

const VALID_VERDICTS = ['ACCEPT', 'REVISE', 'BLOCK'];

function stripAnsi(str) {
  // Remove ANSI escape sequences
  return str.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '').replace(/\x1B\][0-9;]*\x07/g, '');
}

export function parseVerdict(output) {
  if (typeof output !== 'string') {
    throw new Error('Cannot parse verdict: output is not a string');
  }

  // Only stdout; never parse stderr
  let normalized = stripAnsi(output);
  normalized = normalized.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  // Use last non-empty line as primary boundary
  let lastNonEmpty = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (trimmed.length > 0) {
      lastNonEmpty = trimmed;
      break;
    }
  }

  if (!lastNonEmpty) {
    throw new Error('No valid verdict found in output');
  }

  // Capture verdict from last non-empty line with word boundary
  const match = lastNonEmpty.match(/^VERDICT:\s*(ACCEPT|REVISE|BLOCK)\b/i);
  if (match) {
    return match[1].toUpperCase();
  }

  // Fallback: scan all lines (only if no valid last-line match found)
  let found = null;
  for (const line of lines) {
    const trimmed = line.trim();
    const m = trimmed.match(/^VERDICT:\s*(ACCEPT|REVISE|BLOCK)\b/i);
    if (m) {
      if (found !== null && found !== m[1].toUpperCase()) {
        throw new Error(`Conflicting verdicts found: "${found}" and "${m[1].toUpperCase()}"`);
      }
      found = m[1].toUpperCase();
    }
  }

  if (found === null) {
    throw new Error('No valid verdict found in output');
  }
  return found;
}

export function isValidVerdict(verdict) {
  return VALID_VERDICTS.includes(verdict);
}

export { VALID_VERDICTS };
