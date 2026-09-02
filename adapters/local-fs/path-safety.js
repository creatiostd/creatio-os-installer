// W8 — adapters/local-fs/path-safety.js
// ============================================================================
// Minimum deterministic path-safety helpers for the Local FS adapter.
//
// Policy (truthful, intentionally narrow):
//
//   - When an adapter operation is configured with a `root` argument,
//     the resolved path MUST stay inside that root.
//   - Escape via `..` segments is rejected.
//   - Escape via absolute-path override is rejected.
//   - The adapter does NOT resolve symlinks for the root-confinement
//     check. Callers that rely on symlink-tight containment should pass
//     a realpath'd root from outside.
//
// The adapter does NOT claim general sandboxing (no chroot, no FS
// isolation, no kernel-level confinement). It only enforces a
// configuration-time root boundary on a best-effort lexical basis.

import { resolve, sep, isAbsolute } from 'node:path';
import { rootEscape, invalidArgument } from './errors.js';

function normalizeRoot(root) {
  if (typeof root !== 'string' || root.length === 0) {
    throw invalidArgument('root');
  }
  return resolve(root);
}

/**
 * Resolve `path` against `root` (or, if absolute, against it directly)
 * and assert the result stays inside `root`. Returns the absolute path
 * on success. Throws a deterministic root-escape error on escape.
 */
export function resolveWithinRoot(root, path) {
  const absRoot = normalizeRoot(root);
  if (typeof path !== 'string' || path.length === 0) {
    throw invalidArgument('path');
  }
  // Reject absolute-path override against the root confinement. The
  // adapter must not be tricked into reading /etc/passwd by an
  // attacker-controlled root + absolute path combo.
  if (isAbsolute(path)) {
    const abs = resolve(path);
    if (abs !== absRoot && !abs.startsWith(absRoot + sep)) {
      throw rootEscape(path);
    }
    return abs;
  }
  const joined = resolve(absRoot, path);
  if (joined !== absRoot && !joined.startsWith(absRoot + sep)) {
    throw rootEscape(path);
  }
  return joined;
}

/**
 * Boolean variant: returns true if `path` (absolute or relative) would
 * resolve under `root`. Never throws. Useful for soft policy decisions.
 */
export function isInsideRoot(root, path) {
  try {
    resolveWithinRoot(root, path);
    return true;
  } catch {
    return false;
  }
}
