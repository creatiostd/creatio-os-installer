// FAST-5B — Thin Engine Resolver (declared executor identities; NO silent HTML fallback).
// A supported routing identity is not evidence of a live provider/connector binding.
const ENGINES = {
  OPENSQUAD_EXTERNAL: { supported: false, reason: 'no external runtime found (FAST-5A)' },
  CLAUDE_CODE: { supported: true, bestFor: ['text','strategy','code'], visualJudgment: false },
  HTML_CSS: { supported: true, bestFor: ['web-layout','prototype'], visualJudgment: 'PARTIAL', highEndEditorial: 'UNSUITABLE' },
};
export function resolveEngine({ deliverableCharacteristics = {}, visualJudgmentRequired = false, available = Object.keys(ENGINES) }) {
  if (visualJudgmentRequired && ENGINES.OPENSQUAD_EXTERNAL.supported === false && ENGINES.HTML_CSS.visualJudgment !== 'FULL') {
    return { selected: 'BLOCKED', reason: 'NO_SUITABLE_VISUAL_EXECUTOR', details: 'visual judgment required; only HTML/CSS available (PARTIAL/UNSUITABLE for high-end visual); OpenSquad external unavailable' };
  }
  // Non-visual / strategy → Claude Code or HTML; do NOT silently pick HTML for visual
  return { selected: 'CLAUDE_CODE', reason: 'default non-visual executor; visual blocked if required' };
}
