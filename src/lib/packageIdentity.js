// W13 — src/lib/packageIdentity.js
// ============================================================================
// Deterministic content-identity primitives for W13 managed package
// installation.
//
// W13 separates three distinct concepts that must NOT collapse onto each
// other:
//   - vertical_version   : semantic, declared in canonical manifest
//   - manifest_schema_version : contract/version of the manifest itself
//   - snapshot_identity  : sha256 of (sorted-concat sha256(file_bytes))
//                          for every file in the package snapshot
//
// `snapshotIdentity` answers "did the bytes change?" with byte-level
// precision, independent of versioning. Same content => same identity.
// Different bytes => different identity. mtime is NEVER used.
//
// All functions are pure (no I/O). The caller passes file contents as
// `{ relativePath: Buffer }` so the identity can be computed for either
// source-side or installed-side content.
// ============================================================================

import { createHash } from 'node:crypto';

// `contentAddress` is the W7 W11 generic identity primitive: takes a
// string|Buffer|Uint8Array, returns 'sha256:<64hex>'. Re-exported here
// for W13 installer convenience.
export function contentAddress(input) {
  const hash = createHash('sha256');
  if (typeof input === 'string') {
    hash.update(Buffer.from(input, 'utf-8'));
  } else if (Buffer.isBuffer(input)) {
    hash.update(input);
  } else if (input instanceof Uint8Array) {
    hash.update(Buffer.from(input));
  } else {
    throw new TypeError('contentAddress: input must be string|Buffer|Uint8Array');
  }
  return `sha256:${hash.digest('hex')}`;
}

// `packageIdentity` computes the deterministic package content
// identity from a map of { relativePath: Buffer }. The path list is
// sorted lexically so re-ordering the source tree yields the same
// identity. The output is a 'sha256:<64hex>' string.
//
// `relativePath` is the package-relative path (forward slashes only).
// Buffer is the raw file bytes.
export function packageIdentity(files) {
  if (!files || typeof files !== 'object') {
    throw new TypeError('packageIdentity: files must be an object {path: Buffer}');
  }
  const paths = Object.keys(files).sort();
  // Stream each (path + content-hash) into a single sha256 so the
  // identity covers BOTH path membership AND content bytes. Two
  // different file sets that happen to hash to the same single
  // multi-file hash would be a sha256 collision — infeasible.
  const combined = createHash('sha256');
  for (const p of paths) {
    const buf = files[p];
    if (!Buffer.isBuffer(buf) && !(buf instanceof Uint8Array)) {
      throw new TypeError(`packageIdentity: file ${p} must be Buffer or Uint8Array`);
    }
    combined.update(Buffer.from(p, 'utf-8'));
    combined.update(Buffer.from([0])); // path/content separator (NUL)
    combined.update(Buffer.from(contentAddress(buf).slice(7), 'hex')); // 32 raw bytes
  }
  return `sha256:${combined.digest('hex')}`;
}

// `fileDigests` is the per-file sha256 list used for drift detection.
// Returns Array<{ path, sha256 }> sorted by path. The same input bytes
// MUST always produce the same output; re-ordering the source tree
// does NOT change the per-file digests (path-independent at the
// per-file level).
export function fileDigests(files) {
  if (!files || typeof files !== 'object') {
    throw new TypeError('fileDigests: files must be an object {path: Buffer}');
  }
  const paths = Object.keys(files).sort();
  return paths.map((p) => ({
    path: p,
    sha256: contentAddress(files[p]),
  }));
}
