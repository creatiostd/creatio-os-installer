import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC } from './creativeMarketingOsSpec.js';
import { listManagedResourceRootPaths } from './managedResources.js';
import {
  MANAGED_DIR,
  INSTANCE_FILENAME,
  TRANSITIONAL_BUNDLE_DIR,
  TRANSITIONAL_BUNDLE_RECORD_FILENAME,
} from './instanceMetadata.js';

export function listIntendedPaths(installedSkillIds) {
  const paths = [];

  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    paths.push({ path: entry.dir, kind: 'dir' });
    for (const sub of entry.subdirs ?? []) {
      paths.push({ path: join(entry.dir, sub), kind: 'dir' });
    }
    for (const file of entry.files ?? []) {
      const name = typeof file === 'string' ? file : file.name;
      paths.push({ path: join(entry.dir, name), kind: 'file' });
    }
  }

  for (const id of installedSkillIds.claude) {
    paths.push({ path: join('.claude', 'skills', id), kind: 'skill-root' });
  }
  for (const id of installedSkillIds.opensquad) {
    paths.push({ path: join('skills', id), kind: 'skill-root' });
  }

  // Managed resources (W2: managed/ surface + transitional bundle + legacy
  // compiled squad) are installed as a whole vendored tree, same overwrite
  // semantics as a skill root: any pre-existing content at these paths is
  // foreign and must block a fresh install rather than being silently merged
  // into.
  for (const rootPath of listManagedResourceRootPaths()) {
    paths.push({ path: rootPath, kind: 'skill-root' });
  }
  // The transitional bundle is also a vendored tree, with the same
  // "whole tree is foreign" semantics. Treat it as a managed root.
  paths.push({ path: join(MANAGED_DIR, TRANSITIONAL_BUNDLE_DIR), kind: 'skill-root' });

  // W2 CORRECTIVE: managed/manifests/ now contains a real install record
  // (creatio-core-legacy-mixed-bundle.json) — NOT a "whole tree". Treat
  // it as a single managed file for collision purposes: identical bytes
  // are idempotent; different bytes surface as CREATIO_OS_MANAGED_RESOURCE_DRIFT.
  paths.push({
    path: join(MANAGED_DIR, 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME),
    kind: 'file',
  });

  // W2 CORRECTIVE: instance.json (technical install/version metadata)
  // lives at the client instance ROOT, not under managed/. Treat it as
  // a managed artifact: any pre-existing file at this exact path is a
  // collision (idempotency handles matching bytes; mismatch surfaces as
  // CREATIO_OS_INSTANCE_DRIFT inside the writer).
  paths.push({ path: INSTANCE_FILENAME, kind: 'file' });

  return paths;
}

export async function listAvailableSkillIds(skillsSourceDir) {
  async function ids(groupDir) {
    try {
      const entries = await readdir(join(skillsSourceDir, groupDir), { withFileTypes: true });
      return entries.filter((e) => e.isDirectory()).map((e) => e.name);
    } catch {
      return [];
    }
  }
  return { claude: await ids('claude'), opensquad: await ids('opensquad') };
}

export async function findCollisions(targetDir, intendedPaths) {
  const collisions = [];

  for (const { path: p, kind } of intendedPaths) {
    let st;
    try {
      st = await stat(join(targetDir, p));
    } catch {
      continue; // doesn't exist — no collision
    }

    if (kind === 'file') {
      // We're about to write a file here — anything already there is a collision,
      // whether it's currently a file or a directory.
      collisions.push(p);
    } else if (kind === 'dir') {
      // A pre-existing directory here is fine (mkdir recursive no-ops).
      // A pre-existing FILE where we need a directory is a real conflict.
      if (!st.isDirectory()) collisions.push(p);
    } else if (kind === 'skill-root') {
      // Skills are installed as whole units (recursive force-copy). We cannot
      // safely know if pre-existing content there is client-customized, so
      // ANY existing path here — file or directory — is a collision. The
      // operator must resolve it manually (rename/remove) before retrying.
      collisions.push(p);
    }
  }

  return collisions;
}
