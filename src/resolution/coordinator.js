// W11 — src/resolution/coordinator.js
// ============================================================================
// Product-side Resolution Coordinator. This is the ONLY public entry
// point for resolution in W11.
//
// Flow:
//   1. Read installed state (filesystem) via installedState.js.
//   2. Validate the request against the public Core contract.
//   3. Call the generic Core resolver (pure).
//   4. Return the validated ResolverResult to the caller.
//
// W11 does NOT:
//   - mutate the filesystem (no install, no materialize, no write)
//   - touch governance (no candidate, decision, approval, promotion)
//   - touch the legacy Python resolver (that lives in
//     resources/creatio-core/resolver/resolve.py and is preserved for
//     characterization/compatibility only)
//
// Cutover (W11 §28):
//   The "active" entry point is resolveResolution() in this module.
//   The legacy Python resolve.py is preserved at
//   resources/creatio-core/resolver/resolve.py and is reachable via
//   its CLI for characterization only; no Node-side path imports it.
// ============================================================================

import { resolve as coreResolve } from '../../platform-core/public/interfaces/resolver.js';
import {
  validateResolverRequest,
  validateResolverResult,
} from '../../platform-core/public/contracts/resolver/resolver-contract.contract.js';
import { readInstalledState } from './installedState.js';

// ---------------------------------------------------------------------------
// resolveResolution — the W11 active entry point.
//
// Inputs:
//   instanceRoot: string — the Client Instance directory
//   request:      ResolverRequest — closed shape, validated by Core
//   options:      { registry, now }
//     registry: the W7 vertical-registry (may be null if no registry
//               is configured; the resolver still works on managed/
//               manifests/* and W10 history)
//     now:      ISO-8601 timestamp (test seam; production calls without)
//
// Output:
//   ResolverResult (always validated). The caller decides what to do
//   with status=ok|blocked|missing and the failure_code.
//
// Errors:
//   - 'CREATIO_INSTANCE_LAYOUT_MISSING' if instance.json is absent
//   - 'CREATIO_RESOLUTION_REQUEST_INVALID' if the request is malformed
//   - any I/O error from installedState.js is rethrown as-is
// ---------------------------------------------------------------------------
export async function resolveResolution(instanceRoot, request, options = {}) {
  // 1. Pre-validate the request shape. Core's resolver also validates,
  //    but pre-validation gives us a tighter error code for the
  //    active path.
  const v = validateResolverRequest(request);
  if (!v.ok) {
    const e = new Error(`resolveResolution: invalid request: ${v.reason}`);
    e.code = 'CREATIO_RESOLUTION_REQUEST_INVALID';
    e.reason = v.reason;
    throw e;
  }

  // 2. Read the installed state.
  const installed = await readInstalledState({
    instanceRoot,
    registry: options.registry,
    now: options.now,
  });

  // 3. Hand off to the pure Core resolver.
  const result = coreResolve(request, {
    installed_artifacts: installed.installed_artifacts,
    context_records: installed.context_records,
  });

  // 4. Self-check. The Core resolver already self-checks, but we
  //    re-validate at the boundary so a future Core change cannot
  //    silently produce a malformed result here.
  const rv = validateResolverResult(result);
  if (!rv.ok) {
    const e = new Error(`resolveResolution: Core produced invalid result: ${rv.reason}`);
    e.code = 'CREATIO_RESOLUTION_RESULT_INVALID';
    throw e;
  }

  return {
    ...result,
    diagnostics: {
      ...(result.diagnostics || {}),
      layout_id: installed.layout_id,
      package_count: installed.package_count,
      vertical_count: installed.vertical_count,
    },
  };
}
