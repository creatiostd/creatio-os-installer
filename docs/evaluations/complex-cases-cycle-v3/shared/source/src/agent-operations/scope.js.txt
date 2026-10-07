import { CLIENT_IDENTITY_FILENAME, readClientIdentity } from '../lib/clientIdentity.js';
import { WORK_STORAGE_DIR, getWork, isValidWorkId } from '../product-operations/workModel.js';
import { containedFile, requireText } from './shared.js';

// Canonical records remain instance-owned. Check their physical scope before
// allowing the existing readers to validate and interpret their contents.
export async function verifyInstanceWork({ root, clientId, workId }) {
  requireText(root, 'root');
  requireText(clientId, 'client_id');
  if (!isValidWorkId(workId)) throw new Error('invalid work_id');
  await containedFile(root, CLIENT_IDENTITY_FILENAME);
  const identity = await readClientIdentity(root);
  if (!identity || identity.slug !== clientId) throw new Error('client identity mismatch');
  await containedFile(root, `${WORK_STORAGE_DIR}/${workId}.json`);
  const work = await getWork(root, workId);
  if (work.workId !== workId) throw new Error('Work identity mismatch');
  return { identity, work };
}
