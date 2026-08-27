import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC } from './creativeMarketingOsSpec.js';
import { readManifest } from './manifest.js';
import { validateClaudeCodeIntegration } from './opensquad.js';

// `checkManifest: false` is used by runInit, which calls this BEFORE the ready
// manifest is written — at that moment the manifest is legitimately absent
// (fresh) or still `incomplete` (resume), so asserting on it would be circular.
export async function runFinalValidation(targetDir, { checkManifest = true } = {}) {
  const issues = [];

  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    try {
      await access(join(targetDir, entry.dir));
    } catch {
      issues.push(`pasta ausente: ${entry.dir}/`);
    }
  }

  if (checkManifest) {
    const manifest = await readManifest(targetDir);
    if (!manifest) {
      issues.push('manifesto ausente');
    } else if (manifest.status !== 'ready') {
      issues.push(`manifesto com status inesperado: ${manifest.status}`);
    }
  }

  try {
    await access(join(targetDir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'));
  } catch {
    issues.push('.claude/skills/creatio-studio/SKILL.md ausente');
  }

  const claudeCodeCheck = await validateClaudeCodeIntegration(targetDir);
  if (!claudeCodeCheck.valid) {
    issues.push('.claude/skills/opensquad/SKILL.md ausente ou inválido (integração com Claude Code do OpenSquad)');
  }

  return { ok: issues.length === 0, issues };
}
