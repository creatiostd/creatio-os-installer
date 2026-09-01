// W3 — Identity Machine (legacy compatibility facade)
// ============================================================================
// The W3 module `src/lib/identityMachine.js` was the first
// implementation of generic identity primitives. W4 elevated those
// primitives to Platform Core's authoritative ownership: the
// implementation now lives at
// `platform-core/public/types/identity.js`.
//
// This file is preserved as a minimum compatibility facade so the
// existing W3 call sites and tests continue to function without
// modification. The facade:
//   - re-exports the authoritative `contentAddress` and `ephemeralId`
//     from `platform-core/public/types/identity.js`
//   - re-exports the W3-era `LABEL` constant
//
// The dependency direction is now: legacy/Product (this file) ->
// platform-core/public/**. The Core implementation does NOT depend
// on this facade (no cycle).
//
// W3 behavior is preserved: same `contentAddress` semantics, same
// `ephemeralId` semantics, same `LABEL` shape.

import {
  contentAddress,
  ephemeralId,
} from '../../platform-core/public/types/identity.js';

export { contentAddress, ephemeralId };

export const LABEL = Object.freeze({
  RUN: 'run',
  SESSION: 'session',
  EVENT: 'event',
});
