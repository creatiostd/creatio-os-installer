/**
 * Schema for Codex review result (VERDICT parser).
 * Hardened: standalone normalized line only; stdout OR stderr; no substring; ANSI stripped.
 *
 * RUN-SCOPED REVIEW INPUT BOUNDARY:
 * The Codex runner generates a deterministic boundary marker tied to the
 * current run/task/iteration and appends it as the FINAL line of the
 * reviewer input. The parser uses this marker to reliably separate echoed
 * prompt content from actual reviewer response — independent of human-readable
 * prompt wording.
 *
 * Transport semantics:
 * - stdout and stderr are segmented INDEPENDENTLY (never concatenated before segmentation)
 * - For each stream, content up to and including the LAST occurrence of the
 *   run-scoped boundary marker is discarded (prompt echo / diagnostics).
 * - Only content AFTER the marker (or streams with no marker, treated as response-only)
 *   is considered for verdict extraction.
 * - If a stream contains a reviewer prompt header but does NOT contain the
 *   expected boundary marker, it is treated as prompt contamination and
 *   its content is NOT scanned for verdicts (fail closed).
 */

const VALID_VERDICTS = ['ACCEPT', 'REVISE', 'BLOCK'];

/**
 * Generate a deterministic run-scoped review input boundary marker.
 * Tied to runId/taskId/iteration — unique per execution.
 * Format: <<<CREATIO_REVIEW_INPUT_END:{runId}:{taskId}:{iteration}>>>
 */
export function buildBoundaryMarker(runId, taskId, iteration) {
  const r = String(runId ?? '');
  const t = String(taskId ?? '');
  const i = String(iteration ?? '');
  return `<<<CREATIO_REVIEW_INPUT_END:${r}:${t}:${i}>>>`;
}

/**
 * Check whether a stream contains a reviewer prompt header (indicating it
 * carries echoed prompt content). Used for fail-closed detection when a
 * stream has a prompt header but no expected boundary marker.
 */
const PROMPT_HEADERS = [
  '===== CRITIC / REVIEWER ISOLATION =====',
  '===== CRITIC / REVIEWER',
  'You are a REVIEWER',
  'Do NOT modify files',
  '===== CREATOR TASK CONTEXT',
  'Final line MUST be:',
];

function containsPromptHeader(text) {
  const sample = (text || '').slice(0, 4000);
  return PROMPT_HEADERS.some((h) => sample.includes(h));
}

function stripAnsi(str) {
  return str.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '').replace(/\x1B\][0-9;]*\x07/g, '');
}

/**
 * Normalize text: strip ANSI, unify line endings.
 */
function normalizeText(text) {
  return stripAnsi(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

/**
 * Find standalone verdict lines (exact match after normalization).
 * Returns array of verdict strings (e.g. ['ACCEPT', 'REVISE']).
 * No substring matching — only standalone normalized lines.
 */
export function findStandaloneVerdictLines(text) {
  const normalized = normalizeText(text);
  const lines = normalized.split('\n');
  const verdicts = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    const m = trimmed.match(/^VERDICT:\s*(ACCEPT|REVISE|BLOCK)\s*$/i);
    if (m) verdicts.push(m[1].toUpperCase());
  }
  return verdicts;
}

/**
 * Extract reviewer-response content from a single stream.
 *
 * IF the run-scoped boundary marker is present:
 *   - discard everything up to and including the LAST occurrence of that exact marker
 *   - only content after marker may be considered reviewer-response content
 *
 * IF boundary marker is absent (legacy mode):
 *   - stream is treated as response-only and scanned for verdicts
 *   - prompt contamination check is NOT applied (backward compatibility)
 *
 * IF boundary marker was expected but absent (hasBoundary=false but caller expected it):
 *   - if stream contains a reviewer prompt header, treat as prompt contamination
 *
 * Returns { verdicts: string[], isPromptContamination: boolean }
 */
export function extractReviewerResponse(text, boundaryMarker) {
  if (typeof text !== 'string') {
    return { verdicts: [], isPromptContamination: false };
  }

  const normalized = normalizeText(text);
  const marker = stripAnsi(boundaryMarker || '');
  const hasBoundary = marker && normalized.includes(marker);

  // Case 1: boundary marker present — segment and keep post-marker content
  if (hasBoundary) {
    const lastIdx = normalized.lastIndexOf(marker);
    const afterMarker = normalized.slice(lastIdx + marker.length);
    const verdicts = findStandaloneVerdictLines(afterMarker);
    return { verdicts, isPromptContamination: false };
  }

  // Case 2: no boundary marker in this stream
  // Check if boundary was expected but absent (caller provided a boundary marker string
  // that doesn't appear in this stream) vs truly legacy mode (no boundary at all)
  const boundaryExpected = boundaryMarker !== undefined && boundaryMarker !== null && boundaryMarker !== '';

  if (boundaryExpected && !hasBoundary) {
    // Boundary was expected but this stream lacks it — check for prompt contamination
    if (containsPromptHeader(normalized)) {
      // Stream contains reviewer prompt header but no expected boundary.
      // Fail closed — do NOT scan for verdicts.
      return { verdicts: [], isPromptContamination: true };
    }
    // No prompt header but no boundary either — treat as response-only
    const verdicts = findStandaloneVerdictLines(normalized);
    return { verdicts, isPromptContamination: false };
  }

  // Case 3: legacy mode (no boundary at all) — scan normally
  const verdicts = findStandaloneVerdictLines(normalized);
  return { verdicts, isPromptContamination: false };
}

/**
 * Parse a single standalone verdict from a response-only text.
 * Strict: only standalone normalized line exactly matching VERDICT: ACCEPT|REVISE|BLOCK.
 * Throws on conflict or no verdict.
 */
export function parseVerdict(output) {
  if (typeof output !== 'string') {
    throw new Error('Cannot parse verdict: output is not a string');
  }
  const lines = findStandaloneVerdictLines(output);
  if (lines.length === 0) {
    throw new Error('No valid verdict found in output');
  }
  const unique = [...new Set(lines)];
  if (unique.length > 1) {
    throw new Error('Conflicting verdicts found: ' + unique.map(v => '"' + v + '"').join(' and '));
  }
  return unique[0];
}

/**
 * Parse verdict from combined stdout/stderr transport.
 *
 * Key architectural fix: stdout and stderr are segmented INDEPENDENTLY.
 * They are NEVER concatenated before segmentation.
 *
 * Transport semantics:
 * 1. Each stream is segmented independently using the run-scoped boundary marker.
 * 2. For each stream:
 *    - IF boundary marker present: discard everything up to and including the LAST
 *      occurrence of the marker; only content after is reviewer-response.
 *    - IF boundary marker absent: LEGACY MODE — scan for verdicts normally without
 *      prompt contamination check (for backward compatibility with tests/older data).
 * 3. After segmentation, combine only reviewer-response verdict candidates from
 *    stdout and stderr.
 * 4. If any stream was prompt-contaminated (header present, no boundary), that
 *    stream contributes NO verdicts.
 * 5. Parse the combined verdict set: empty => no verdict; unique => that verdict;
 *    multiple distinct => fail closed.
 */
export function parseVerdictCombined(stdout, stderr, boundaryMarker) {
  const hasBoundary = boundaryMarker !== undefined && boundaryMarker !== null && boundaryMarker !== '';

  // Segment each stream independently — NEVER concatenate before segmentation
  const stdoutResult = extractReviewerResponse(stdout, hasBoundary ? boundaryMarker : null);
  const stderrResult = extractReviewerResponse(stderr, hasBoundary ? boundaryMarker : null);

  // If boundary was provided and stream was prompt-contaminated (header but no boundary),
  // fail closed for that stream — it contributes no verdicts
  const allVerdicts = [];

  if (!hasBoundary || !stdoutResult.isPromptContamination) {
    allVerdicts.push(...stdoutResult.verdicts);
  }
  if (!hasBoundary || !stderrResult.isPromptContamination) {
    allVerdicts.push(...stderrResult.verdicts);
  }

  if (allVerdicts.length === 0) {
    throw new Error('No valid verdict found in output');
  }

  const unique = [...new Set(allVerdicts)];
  if (unique.length > 1) {
    throw new Error('Conflicting verdicts found: ' + unique.map(v => '"' + v + '"').join(' and '));
  }
  return unique[0];
}

/**
 * Backward-compatible signature: parseVerdictCombined(stdout, stderr)
 * When called with 2 args (no boundary), falls back to the strict independent-segmentation
 * logic without a boundary marker.
 *
 * In this mode:
 * - If a stream contains a prompt header and no standalone verdict line that is
 *   truly response-only, it is ignored (fail closed).
 * - Streams without prompt headers are scanned normally.
 */
export function parseVerdictCombinedLegacy(stdout, stderr) {
  return parseVerdictCombined(stdout, stderr, null);
}

/**
 * ParseCommandVerdictJsonl — authoritative verdict transport from Codex --json.
 * Splits stdout into lines, ignores non-JSON safely, parses independently.
 * Only considers item.completed + command_execution + completed + exit_code 0.
 * Inspects ONLY event.item.aggregated_output.
 * Normalizes CRLF/LF. Requires EXACTLY ONE authoritative verdict event.
 * Fail closed on any deviation.
 */
export function parseCommandVerdictJsonl(stdout) {
  if (typeof stdout !== 'string') {
    throw new Error('ParseCommandVerdictJsonl: stdout must be string');
  }

  const lines = stdout.split(/\r?\n/);
  const verdicts = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (trimmed === '') continue;

    // Transport noise from OmniRoute may be non-JSON.
    // Catch ONLY JSON decoding failures.
    let event;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }

    if (!event || typeof event !== 'object') continue;

    if (
      event.type !== 'item.completed' ||
      !event.item ||
      typeof event.item !== 'object' ||
      event.item.type !== 'command_execution' ||
      event.item.status !== 'completed' ||
      event.item.exit_code !== 0
    ) {
      continue;
    }

    const output = event.item.aggregated_output;

    if (typeof output !== 'string') continue;

    // Normalize line endings only.
    // Do NOT trim whitespace and do NOT scan individual lines.
    const normalized = output
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n');

    // Permit at most one terminal newline produced by printf.
    const exactPayload = normalized.endsWith('\n')
      ? normalized.slice(0, -1)
      : normalized;

    const allowed = {
      'CREATIO_VERDICT=ACCEPT': 'ACCEPT',
      'CREATIO_VERDICT=REVISE': 'REVISE',
      'CREATIO_VERDICT=BLOCK': 'BLOCK',
    };

    if (Object.prototype.hasOwnProperty.call(allowed, exactPayload)) {
      verdicts.push(allowed[exactPayload]);
      continue;
    }

    // A completed successful command that attempts to use the verdict
    // protocol but contaminates it is a protocol violation.
    // This error MUST escape the parser — never downgrade to "no verdict".
    if (/CREATIO_VERDICT=/i.test(normalized)) {
      throw new Error('Invalid authoritative verdict command output');
    }

    // Otherwise this is simply an unrelated read-only inspection command.
  }

  if (verdicts.length === 0) {
    throw new Error('No valid command verdict event found');
  }

  const unique = [...new Set(verdicts)];

  if (unique.length > 1) {
    throw new Error(
      'Conflicting command verdict events: ' + unique.join(', ')
    );
  }

  if (verdicts.length > 1) {
    throw new Error('More than one authoritative verdict command event');
  }

  return unique[0];
}

export function isValidVerdict(verdict) {
  return VALID_VERDICTS.includes(verdict);
}

export { VALID_VERDICTS };

// Internal export for testing
export { containsPromptHeader };

// Default export
export default {
  parseVerdict,
  parseVerdictCombined,
  parseCommandVerdictJsonl,
  isValidVerdict,
  buildBoundaryMarker,
  extractReviewerResponse,
  findStandaloneVerdictLines,
  VALID_VERDICTS,
};
