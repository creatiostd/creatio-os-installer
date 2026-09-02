// W11 — Platform Core / Public / Interfaces / Resolver
// ============================================================================
// Public Resolver interface. This is the SOLE public entry point to the
// generic Core Resolver. Product code (anything outside `platform-core/`)
// MUST import from this file. The internal implementation lives in
// `platform-core/internal/resolver/genericResolver.js` and is reached
// ONLY through this facade.
//
// What this surface exposes:
//   - resolve(request, installedState) — the generic resolution operation
//   - validateResolverRequest / validateResolverResult — re-exports
//
// What this surface does NOT expose:
//   - the internal implementation module
//   - the canonicalization helper
//   - the normalization helper
//   - any internal class or state
//
// Boundary rule (binding):
//   - Product code MUST import `resolve` from this file
//   - Internal code (inside platform-core/) may import from
//     `platform-core/internal/resolver/genericResolver.js` directly
//   - Tests that exercise the internal implementation explicitly may
//     import from the internal module
// ============================================================================

import { resolve as _internalResolve,
         computeBuildRef as _internalComputeBuildRef } from '../../internal/resolver/genericResolver.js';
import {
  validateResolverRequest as _validateResolverRequest,
  validateResolverResult as _validateResolverResult,
} from '../contracts/resolver/resolver-contract.contract.js';

// ---------------------------------------------------------------------------
// resolve — public entry point. Pure function. Same request bytes +
// same installedState bytes => same result, same build_ref.
//
// Delegates to the internal implementation. This is the ONLY path
// product code may use to invoke resolution.
// ---------------------------------------------------------------------------
export function resolve(request, installedState) {
  return _internalResolve(request, installedState);
}

// ---------------------------------------------------------------------------
// computeBuildRef — public entry point. Pure content identity over the
// request bytes alone. Two identical request byte strings produce the
// same id, regardless of installed state.
//
// Useful for cache keys and for the "INVALID_REQUEST" reproducer case.
// For a valid resolution, prefer the `build_ref` returned in the
// ResolverResult — that one is over the EFFECTIVE resolution
// (request + selected artifacts + effective governed context).
// ---------------------------------------------------------------------------
export function computeBuildRef(request) {
  return _internalComputeBuildRef(request);
}

// Re-export the contract validators so product code has a single import.
export const validateResolverRequest = _validateResolverRequest;
export const validateResolverResult = _validateResolverResult;
