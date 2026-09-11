// FAST-5B — Creator / Critic isolation (separate contexts, shared mechanism from FAST-3)
export function buildCreatorContext(executionContext) { return { role: 'CREATOR', context: executionContext, rationaleNotForCritic: false }; }
export function buildCriticContext(artifact, approvedBrief, direction) { return { role: 'CRITIC', receives: { artifact, brief: approvedBrief, direction }, doesNotReceive: ['creatorRationale','executionChain','defensiveJustification'] }; }
