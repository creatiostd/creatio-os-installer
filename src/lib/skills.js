import { cp, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function parseSkillVersion(skillMdContent) {
  const fmMatch = skillMdContent.match(/^---\n([\s\S]*?)\n---/);
  if (!fmMatch) return null;
  const versionMatch = fmMatch[1].match(/^version:\s*(.+)$/m);
  return versionMatch ? versionMatch[1].trim() : null;
}

export async function copySkillGroup(srcDir, destDir) {
  const versions = {};
  let entries;
  try {
    entries = await readdir(srcDir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return versions;
    throw err;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const id = entry.name;
    await cp(join(srcDir, id), join(destDir, id), { recursive: true });

    let version = null;
    try {
      const skillMd = await readFile(join(srcDir, id, 'SKILL.md'), 'utf-8');
      version = parseSkillVersion(skillMd);
    } catch {
      // no SKILL.md for this entry — leave version as null
    }
    versions[id] = version;
  }

  return versions;
}

export async function installSkills(targetDir, skillsSourceDir) {
  const claude = await copySkillGroup(join(skillsSourceDir, 'claude'), join(targetDir, '.claude', 'skills'));
  const opensquad = await copySkillGroup(join(skillsSourceDir, 'opensquad'), join(targetDir, 'skills'));
  return { claude, opensquad };
}
