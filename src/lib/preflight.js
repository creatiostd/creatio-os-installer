import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC } from './creativeMarketingOsSpec.js';
import { listManagedResourceRootPaths } from './managedResources.js';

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

  // Managed resources (Creatio Core kernel, squad source) are installed as
  // whole vendored trees, same overwrite semantics as a skill root: any
  // pre-existing content at these paths is foreign and must block a fresh
  // install rather than being silently merged into.
  for (const rootPath of listManagedResourceRootPaths()) {
    paths.push({ path: rootPath, kind: 'skill-root' });
  }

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
