import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';

export function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} must be non-empty text`);
  return value;
}

export function stringList(value, label, { empty = true } = {}) {
  if (!Array.isArray(value) || (!empty && !value.length)) throw new Error(`${label} must be an array`);
  value.forEach(item => requireText(item, label));
  if (new Set(value).size !== value.length) throw new Error(`${label} has duplicates`);
  return value;
}

export function finiteNumber(value, label, { positive = false, integer = false } = {}) {
  if (!Number.isFinite(value) || value < 0 || (positive && value === 0) || (integer && !Number.isInteger(value))) {
    throw new Error(`${label} must be a ${positive ? 'positive' : 'non-negative'} finite number`);
  }
  return value;
}

export function relativePath(value) {
  requireText(value, 'path');
  if (isAbsolute(value) || value.includes('\\') || value.includes('\0') || value.split('/').some(p => !p || p === '..' || p === '.')) {
    throw new Error('path escape or non-canonical relative path');
  }
  return value;
}

export async function containedFile(root, path) {
  relativePath(path);
  const base = await realpath(root);
  const resolved = await realpath(resolve(base, path));
  const rel = relative(base, resolved);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('path escape outside selected root');
  if (!(await stat(resolved)).isFile()) throw new Error('expected regular file');
  return resolved;
}

export async function readContained(root, path, { optional = false, maxBytes = 2 * 1024 * 1024 } = {}) {
  try {
    const file = await containedFile(root, path);
    if ((await stat(file)).size > maxBytes) throw new Error(`file exceeds ${maxBytes} byte budget`);
    const data = await readFile(file);
    if (data.byteLength > maxBytes) throw new Error('file exceeded byte budget while reading');
    return data;
  } catch (error) {
    if (optional && error.code === 'ENOENT') return null;
    throw error;
  }
}

export const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

export function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

export function uniqueBy(items, field, label) {
  const ids = items.map(item => requireText(item[field], `${label}.${field}`));
  if (new Set(ids).size !== ids.length) throw new Error(`duplicate ${label} identity`);
}
