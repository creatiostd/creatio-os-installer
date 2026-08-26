import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC } from './creativeMarketingOsSpec.js';
import { readManifest } from './manifest.js';

// Guard used by runInit before scaffolding: if every top-level folder of the
// Creative & Marketing OS is already there, the scaffold has already run in a
// previous execution and re-running it would silently overwrite real client
// edits (brand/context.md and friends). Checking presence is the smallest
// correct guard — it is false on a first run and on any retry that failed
// before the scaffold ever ran.
export async function creativeMarketingOsExists(targetDir) {
  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    try {
      await access(join(targetDir, entry.dir));
    } catch {
      return false;
    }
  }
  return true;
}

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

  return { ok: issues.length === 0, issues };
}
