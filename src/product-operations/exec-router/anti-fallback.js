export function preventSilentHtmlFallback({ deliverableType, visualJudgmentRequired, availableExecutors }) {
  const hasVisualCapable = availableExecutors && availableExecutors.some(e => e === 'OPENSQUAD_EXTERNAL' || (e === 'HTML_CSS' && false)); // HTML never counts as fully capable
  if (visualJudgmentRequired && !hasVisualCapable) return { allowed: false, block: true, reason: 'NO_SUITABLE_VISUAL_EXECUTOR — silent HTML fallback prevented' };
  return { allowed: true };
}
