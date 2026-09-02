// W8 — adapters/local-fs/errors.js
// ============================================================================
// Deterministic, adapter-level error codes for the Local FS adapter.
//
// The adapter never lets raw Node.js fs errors leak as the public adapter
// return shape. The host (W7 discovery, future intake layer) sees a stable
// code + a human-readable message and can branch on the code.

export const ERROR_CODES = Object.freeze({
  PATH_NOT_FOUND:        'local_fs.path_not_found',
  NOT_A_FILE:            'local_fs.not_a_file',
  NOT_A_DIRECTORY:       'local_fs.not_a_directory',
  PERMISSION_DENIED:     'local_fs.permission_denied',
  ROOT_ESCAPE:           'local_fs.root_escape',
  INVALID_ARGUMENT:      'local_fs.invalid_argument',
  UNEXPECTED_FS_ERROR:   'local_fs.unexpected_fs_error',
});

function makeError(code, message, detail) {
  const err = new Error(message);
  err.code = code;
  if (detail !== undefined) err.detail = detail;
  return err;
}

export function pathNotFound(path, detail) {
  return makeError(ERROR_CODES.PATH_NOT_FOUND, `path not found: ${path}`, detail);
}
export function notAFile(path, detail) {
  return makeError(ERROR_CODES.NOT_A_FILE, `not a regular file: ${path}`, detail);
}
export function notADirectory(path, detail) {
  return makeError(ERROR_CODES.NOT_A_DIRECTORY, `not a directory: ${path}`, detail);
}
export function permissionDenied(path, detail) {
  return makeError(ERROR_CODES.PERMISSION_DENIED, `permission denied: ${path}`, detail);
}
export function rootEscape(path, detail) {
  return makeError(ERROR_CODES.ROOT_ESCAPE, `path escapes configured root: ${path}`, detail);
}
export function invalidArgument(argName, detail) {
  return makeError(ERROR_CODES.INVALID_ARGUMENT, `invalid argument: ${argName}`, detail);
}
export function unexpectedFsError(path, err) {
  return makeError(
    ERROR_CODES.UNEXPECTED_FS_ERROR,
    `unexpected filesystem error at ${path}: ${err && err.message ? err.message : String(err)}`,
    { path, original: err && err.code ? err.code : null },
  );
}
