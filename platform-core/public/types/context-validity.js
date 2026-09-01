// W4 — Platform Core / Public / Types / Context Validity
// ============================================================================
// Generic "execution may require valid/approved context" primitive.
//
// Core knows:
//   - a context_ref is an opaque reference to a context document
//   - a requirement expresses that a particular context ref must be
//     in some state before an execution may proceed
//   - a validation_result summarizes whether all requirements are met
//   - a blocking_reason is an opaque string explaining why
//
// Core does NOT know:
//   - that "brand/context.md" is a context document
//   - that "strategy/objectives.md" is a context document
//   - that "content-pillars.md" is a context document
//   - that "design-system/colors.md" is a context document
//   - that 15 specific Creatio context files exist
//
// The current Resolver is the implementation that DOES know those
// paths. W4 does NOT generalize the Resolver — that is later work.
// W4 only defines the generic contract surface.

export const CONTEXT_VALIDITY_STATES = Object.freeze([
  'unknown',
  'satisfied',
  'unsatisfied',
]);

export function isOpaqueRef(value) {
  return typeof value === 'string' && value.length > 0;
}

export function isContextValidityState(value) {
  return typeof value === 'string' && CONTEXT_VALIDITY_STATES.includes(value);
}

export function validateContextRequirement(req) {
  if (!req || typeof req !== 'object') {
    return { ok: false, reason: 'requirement must be an object' };
  }
  if (!isOpaqueRef(req.context_ref)) {
    return { ok: false, reason: 'context_ref must be a non-empty string' };
  }
  // Required state is opaque to Core — the interpreter decides what
  // states are valid (e.g. "approved", "current"). Core only checks
  // that, if present, it is a non-empty string.
  if (req.required_state !== undefined && typeof req.required_state !== 'string') {
    return { ok: false, reason: 'required_state must be a string when present' };
  }
  if (typeof req.blocking !== 'boolean') {
    return { ok: false, reason: 'blocking must be a boolean' };
  }
  return { ok: true };
}

export function validateContextValidationResult(result) {
  if (!result || typeof result !== 'object') {
    return { ok: false, reason: 'result must be an object' };
  }
  if (!isContextValidityState(result.overall)) {
    return {
      ok: false,
      reason: `overall must be one of: ${CONTEXT_VALIDITY_STATES.join(', ')}`,
    };
  }
  if (!Array.isArray(result.requirements)) {
    return { ok: false, reason: 'requirements must be an array' };
  }
  for (const r of result.requirements) {
    if (!isOpaqueRef(r.context_ref)) {
      return { ok: false, reason: 'each requirement must have a context_ref' };
    }
    if (!isContextValidityState(r.state)) {
      return { ok: false, reason: 'each requirement.state must be a valid state' };
    }
  }
  if (result.blocking_reasons !== undefined && !Array.isArray(result.blocking_reasons)) {
    return { ok: false, reason: 'blocking_reasons must be an array when present' };
  }
  return { ok: true };
}
