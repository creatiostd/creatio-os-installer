import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC } from './creativeMarketingOsSpec.js';
import { readManifest } from './manifest.js';

export async function runFinalValidation(targetDir) {
  const issues = [];

  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    try {
      await access(join(targetDir, entry.dir));
    } catch {
      issues.push(`pasta ausente: ${entry.dir}/`);
    }
  }

  const manifest = await readManifest(targetDir);
  if (!manifest) {
    issues.push('manifesto ausente');
  } else if (manifest.status !== 'ready') {
    issues.push(`manifesto com status inesperado: ${manifest.status}`);
  }

  try {
    await access(join(targetDir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'));
  } catch {
    issues.push('.claude/skills/creatio-studio/SKILL.md ausente');
  }

  return { ok: issues.length === 0, issues };
}
