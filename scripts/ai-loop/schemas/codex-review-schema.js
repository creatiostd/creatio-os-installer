/**
 * Schema for Codex review result (VERDICT parser).
 */

const VALID_VERDICTS = ['ACCEPT', 'REVISE', 'BLOCK'];

/**
 * Parse the last line of output for a VERDICT.
 * Returns the uppercase verdict string or throws.
 */
export function parseVerdict(output) {
  if (typeof output !== 'string') {
    throw new Error('Cannot parse verdict: output is not a string');
  }

  const lines = output.split('\n');
  let found = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(/^VERDICT:\s*(ACCEPT|REVISE|BLOCK)\s*$/i);
    if (match) {
      if (found !== null) {
        throw new Error(
          `Conflicting verdicts found: "${found}" and "${match[1].toUpperCase()}"`
        );
      }
      found = match[1].toUpperCase();
    }
  }

  if (found === null) {
    throw new Error('No valid verdict found in output');
  }

  return found;
}

/**
 * Validate a verdict string against the allowed set.
 */
export function isValidVerdict(verdict) {
  return VALID_VERDICTS.includes(verdict);
}

export { VALID_VERDICTS };
