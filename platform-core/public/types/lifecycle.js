// W4 — Platform Core / Public / Types / Lifecycle
// ============================================================================
// Generic artifact lifecycle primitive.
//
// W4 contract:
//   - The set of states is CLOSED: draft, proposed, approved, archived.
//   - "deprecated" is NOT a state. It is a maintenance signal expressed
//     elsewhere (e.g. via a `supersedes` reference in a deliverable).
//   - Persisted V1 artifacts use the field name `state`. W4 does NOT
//     rename it. A Core contract may refer to the concept "artifact
//     lifecycle" while the on-disk field continues to read `state`.
//   - Transitions are not mandated by Core. Specific workflows (Studio,
//     verticals) define their own allowed transitions and conditions;
//     Core only knows that the state value must be one of the four.
//
// W4 is generic. It does NOT know:
//   - what triggers a transition
//   - whether a transition is automatic or human-approved
//   - which artifacts must follow which transitions
//   - what the lifecycle means for "content", "design", or "campaign"

export const LIFECYCLE_STATES = Object.freeze([
  'draft',
  'proposed',
  'approved',
  'archived',
]);

export function isValidLifecycleState(value) {
  return typeof value === 'string' && LIFECYCLE_STATES.includes(value);
}

export const LIFECYCLE = Object.freeze({
  DRAFT: 'draft',
  PROPOSED: 'proposed',
  APPROVED: 'approved',
  ARCHIVED: 'archived',
});
