import { access, lstat, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { isAbsolute, parse, relative, resolve, sep } from 'node:path';

function inside(root, path) {
  const rel = relative(root, path);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export async function inspectProductionRoot({ root, paths, clientId, workId } = {}) {
  if (typeof clientId !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(clientId)) throw new TypeError('clientId inválido');
  if (typeof workId !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(workId)) throw new TypeError('workId inválido');
  if (typeof root !== 'string' || !isAbsolute(root)) throw new TypeError('root absoluto é obrigatório');
  if (!Array.isArray(paths) || paths.length === 0 || paths.some((path) => typeof path !== 'string' || !path || isAbsolute(path))) {
    throw new TypeError('paths relativos e não vazios são obrigatórios');
  }

  const lexicalRoot = resolve(root);
  if (lexicalRoot === parse(lexicalRoot).root) throw new Error('raiz do sistema não pode ser vinculada integralmente');
  const rootState = await lstat(lexicalRoot);
  if (rootState.isSymbolicLink()) throw new Error('root não pode ser link simbólico');
  if (!rootState.isDirectory()) throw new Error('root precisa ser diretório');
  await access(lexicalRoot, constants.R_OK | constants.X_OK);
  const canonicalRoot = await realpath(lexicalRoot);

  const checkedPaths = [];
  for (const requestedPath of paths) {
    const lexicalTarget = resolve(canonicalRoot, requestedPath);
    if (!inside(canonicalRoot, lexicalTarget)) throw new Error('caminho fora da raiz autorizada');
    const canonicalTarget = await realpath(lexicalTarget);
    if (!inside(canonicalRoot, canonicalTarget)) throw new Error('caminho fora da raiz autorizada após link simbólico');
    await access(canonicalTarget, constants.R_OK);
    checkedPaths.push(requestedPath);
  }

  return Object.freeze({
    status: 'READY_FOR_CONTENT_REVIEW',
    clientId,
    workId,
    rootFingerprint: createHash('sha256').update(canonicalRoot).digest('hex'),
    checkedPaths: Object.freeze(checkedPaths),
    capabilities: Object.freeze(['fs.read', 'fs.stat', 'fs.list']),
    productionBindingApproved: false,
    credentialRegistered: false,
  });
}
