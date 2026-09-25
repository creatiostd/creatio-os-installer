// C06 — Semantic Runtime Build-Reference Boundary
// ============================================================================
// LookupRuntimeBuildReference — read-only semantic lookup of Runtime build
// record by semantic build_ref. Keeps fs_key / physical path fully internal.
// ============================================================================
import { join, sep } from 'node:path';
import { readFile } from 'node:fs/promises';

export const RUNTIME_ROOTS = Object.freeze({
  BUILDS: 'runtime/builds',
  MANIFESTS: 'runtime/manifests',
  MATERIALIZED: 'runtime/materialized',
  WORKSPACES: 'runtime/workspaces',
  SESSIONS: 'runtime/sessions',
  FAILED: 'runtime/failed',
  EXECUTIONS: 'runtime/executions',
});

export class BuildReferenceError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.name = 'BuildReferenceError';
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
}

export function runtimeKeyFromBuildRef(buildRef) {
  if (typeof buildRef !== 'string' || buildRef.length === 0) {
    throw new BuildReferenceError(
      'CREATIO_RUNTIME_INVALID_BUILD_REF',
      'runtimeKeyFromBuildRef: buildRef must be a non-empty string',
    );
  }
  if (buildRef.includes('/') || buildRef.includes(sep)) {
    throw new BuildReferenceError(
      'CREATIO_RUNTIME_INVALID_BUILD_REF',
      'runtimeKeyFromBuildRef: buildRef must not contain path separators',
    );
  }
  if (buildRef.startsWith('sha256:')) {
    return buildRef.slice('sha256:'.length);
  }
  return buildRef;
}

export async function lookupRuntimeBuildReference({ instanceRoot, buildRef }) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw new Error('lookupRuntimeBuildReference: instanceRoot required');
  }
  if (typeof buildRef !== 'string' || buildRef.length === 0) {
    return null;
  }
  // Fail closed on invalid buildRef format (path separators, etc.)
  try {
    const fsKey = runtimeKeyFromBuildRef(buildRef);
    const buildPath = join(instanceRoot, RUNTIME_ROOTS.BUILDS, `${fsKey}.json`);
    const raw = await readFile(buildPath, 'utf-8');
    const record = JSON.parse(raw);
    // Integrity: if physical record explicitly sets build_ref, it must match
    if (record.build_ref !== undefined && record.build_ref !== buildRef) {
      throw new Error('lookupRuntimeBuildReference: integrity mismatch between physical record and semantic build_ref');
    }
    // If record lacks build_ref but has fs_key-derived identity, treat as mismatch
    if (!record.build_ref && typeof record.fs_key === 'string') {
      throw new Error('lookupRuntimeBuildReference: integrity mismatch — record missing semantic build_ref');
    }
    // Minimal public surface — semantic only, no fs_key / path
    // If physical record has build_ref matching semantic, trust it
    return { build_ref: record.build_ref };
  } catch (e) {
    if (e.code === 'ENOENT') {
      return null;
    }
    // Fail closed for integrity mismatch (must propagate, not swallow)
    if (e.message && (e.message.includes('integrity mismatch') || e.message.includes('missing semantic build_ref'))) {
      throw e;
    }
    // Any other error (invalid format, parse error) fails closed
    return null;
  }
}
