// W7 — Platform Core / Internal / Registry / Discovery
// ============================================================================
// Generic, filesystem-free discovery coordinator. W7 separates two concerns
// that the W4 in-memory registry deliberately left to the caller:
//
//   1. STORAGE  — what the registry holds (W4: in-memory Map)
//   2. ACQUISITION — where candidate manifests come from before they are
//                    handed to the registry
//
// This module is the ACQUISITION-side coordinator. It does NOT scan the
// filesystem, talk to OpenSquad, or know about concrete adapter shapes.
// Callers feed it a list of generic candidate objects. Each candidate
// holds:
//
//   - manifest:    the parsed manifest object (NOT yet validated for
//                  registry insertion; W4's validateVerticalManifest is
//                  reused here)
//   - source_ref:  an opaque string identifying where the candidate
//                  came from. Core never interprets it. Concrete
//                  sources/adapters live under W8 and own the actual
//                  shapes ("fixture://...", "canonical://...",
//                  "file://...", etc.)
//
// The coordinator's job is small and explicit:
//   - for each candidate, attempt to validate the manifest
//   - attempt to register into the provided registry
//   - on duplicate-id conflict, record the rejection (the registry
//     surfaces the existing declaration)
//   - on validation failure, record the rejection
//   - return a structured result so the caller can observe both
//     successful and failed candidates without losing evidence
//
// Core does NOT know:
//   - the meaning of any source_ref
//   - the meaning of any vertical_id
//   - the meaning of any capability identifier
//   - how candidates were physically acquired (W8's job)

import { validateVerticalManifest } from '../../public/contracts/vertical-manifest.contract.js';

const DUPLICATE_PREFIX = 'duplicate vertical_id';
const VALIDATION_PREFIX = 'InMemoryVerticalRegistry.register:';

/**
 * Try to classify an error from a failed `registry.register()` call.
 * Registry implementations in W4 distinguish two failure modes:
 *   - duplicate id       (Error.message starts with "InMemoryVerticalRegistry.register: duplicate vertical_id")
 *   - manifest malformed  (Error.message starts with "InMemoryVerticalRegistry.register: <reason>")
 * Both are surfaced as { kind, reason } records. Generic Core does not
 * know what a "duplicate" MEANS — it just records the kind tag and the
 * message verbatim so callers can decide.
 */
function classifyRegisterError(err) {
  if (err && typeof err.message === 'string') {
    if (err.message.includes(DUPLICATE_PREFIX)) {
      return { kind: 'duplicate', reason: err.message };
    }
    if (err.message.startsWith(VALIDATION_PREFIX)) {
      // Strip the well-known prefix to surface the W4 validator's reason.
      return {
        kind: 'invalid',
        reason: err.message.slice(VALIDATION_PREFIX.length).trim(),
      };
    }
  }
  return { kind: 'unknown', reason: err && err.message ? err.message : String(err) };
}

/**
 * Run generic discovery over a list of candidates.
 *
 * @param {Array<{manifest: object, source_ref: string}>} candidates
 * @param {object} registry  Any object exposing `register(manifest)`.
 *   The coordinator does NOT type-check the registry; it only calls
 *   `register` and catches its errors. The W4 InMemoryVerticalRegistry
 *   is the canonical implementation.
 *
 * @returns {{
 *   accepted: Array<{manifest: object, source_ref: string, vertical_id: string}>,
 *   rejected: Array<{source_ref: string, vertical_id: string | null, kind: string, reason: string}>,
 *   summary: { accepted_count: number, rejected_count: number }
 * }}
 *
 * Determinism: accepted and rejected arrays follow INPUT order (the
 * coordinator does not impose an ordering on the candidate stream —
 * callers do). The SUMMARY counts are stable for a given input.
 */
export function discoverIntoRegistry(candidates, registry) {
  const accepted = [];
  const rejected = [];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') {
      rejected.push({
        source_ref: null,
        vertical_id: null,
        kind: 'malformed_candidate',
        reason: 'candidate must be an object',
      });
      continue;
    }
    const { manifest, source_ref } = candidate;

    // Pre-flight: do not even call registry.register for an obviously
    // malformed manifest. The registry will also validate, but doing it
    // here gives a clearer rejection reason that does not depend on
    // the registry's error message format.
    const v = validateVerticalManifest(manifest);
    if (!v.ok) {
      rejected.push({
        source_ref: typeof source_ref === 'string' ? source_ref : null,
        vertical_id: manifest && typeof manifest.vertical_id === 'string'
          ? manifest.vertical_id
          : null,
        kind: 'invalid',
        reason: v.reason,
      });
      continue;
    }

    try {
      registry.register(manifest);
      accepted.push({
        manifest,
        source_ref: typeof source_ref === 'string' ? source_ref : null,
        vertical_id: manifest.vertical_id,
      });
    } catch (err) {
      const cls = classifyRegisterError(err);
      rejected.push({
        source_ref: typeof source_ref === 'string' ? source_ref : null,
        vertical_id: manifest.vertical_id,
        kind: cls.kind,
        reason: cls.reason,
      });
    }
  }

  return {
    accepted,
    rejected,
    summary: {
      accepted_count: accepted.length,
      rejected_count: rejected.length,
    },
  };
}
