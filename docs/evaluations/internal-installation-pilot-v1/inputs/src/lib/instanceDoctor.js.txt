import { resolve } from 'node:path';
import { readManifest } from './manifest.js';
import { runFinalValidation } from './finalCheck.js';

export async function diagnoseInstance(targetDir) {
  const target = resolve(targetDir);
  let manifest;
  try { manifest = await readManifest(target); } catch (error) {
    return { ok: false, target, issues: [`manifesto inválido: ${error.message}`] };
  }
  if (!manifest) return { ok: false, target, issues: ['manifesto .creatio-os.json ausente'] };
  const result = await runFinalValidation(target);
  const issues = [...result.issues];
  if (manifest.status !== 'ready') issues.unshift(`manifesto não está ready: ${manifest.status}`);
  return { ok: issues.length === 0, target, issues, version: manifest.installer.version };
}
