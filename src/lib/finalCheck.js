import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC } from './creativeMarketingOsSpec.js';
import { readManifest } from './manifest.js';
import { validateClaudeCodeIntegration } from './opensquad.js';
import { listManagedResourceRequiredPaths, listManagedResourceForbiddenPaths, LEGACY_COMPILED_SQUAD_PATH } from './managedResources.js';
import { readInstanceMetadata, INSTANCE_FILENAME } from './instanceMetadata.js';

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

  for (const requiredPath of listManagedResourceRequiredPaths()) {
    try {
      await access(join(targetDir, requiredPath));
    } catch {
      issues.push(`recurso gerenciado ausente: ${requiredPath}`);
    }
  }

  for (const forbiddenPath of listManagedResourceForbiddenPaths()) {
    try {
      await access(join(targetDir, forbiddenPath));
      issues.push(`artefato runtime não deveria existir em uma instalação fresh: ${forbiddenPath}`);
    } catch {
      // absent, as expected — the installer ships source only
    }
  }

  // W2 CORRECTIVE: instance.json (technical install/version metadata)
  // must be present and parseable on a fresh ready install. It lives at
  // the client instance ROOT (not under managed/). Identity still lives
  // in .creatio-os.json (manifest) — this is purely technical pins.
  const instanceMeta = await readInstanceMetadata(targetDir);
  if (!instanceMeta) {
    issues.push(`${INSTANCE_FILENAME} ausente`);
  } else if (instanceMeta.schemaVersion !== 1) {
    issues.push(`${INSTANCE_FILENAME} com schemaVersion inesperado: ${instanceMeta.schemaVersion}`);
  } else if (!instanceMeta.domains || !instanceMeta.domains.core) {
    issues.push(`${INSTANCE_FILENAME} sem bloco "domains.core"`);
  } else if (
    instanceMeta.domains.core.state !== 'installed-legacy' &&
    instanceMeta.domains.core.state !== 'not-installed'
  ) {
    issues.push(`${INSTANCE_FILENAME} domains.core.state inesperado: ${instanceMeta.domains.core.state}`);
  }

  // W2 CORRECTIVE: legacy compiled squad required as a SEPARATE check
  // (not conflated with instance.json). Until canonical Vertical +
  // OpenSquad adapter/runtime reproduction is proven in later waves, the
  // install contract still requires squads/monthly-content-planning/ to
  // exist as a LEGACY COMPILED ENGINE REPRESENTATION. This is its own
  // validation pass with its own error message so a missing squad is
  // never silently conflated with a metadata drift.
  try {
    await access(join(targetDir, LEGACY_COMPILED_SQUAD_PATH, 'squad.yaml'));
    await access(join(targetDir, LEGACY_COMPILED_SQUAD_PATH, 'squad-party.csv'));
  } catch {
    issues.push(
      `squad legado (LEGACY COMPILED ENGINE REPRESENTATION) ausente em ${LEGACY_COMPILED_SQUAD_PATH}/ ` +
      '(squad.yaml + squad-party.csv obrigatorios ate reproducao canonica Vertical + OpenSquad adapter/runtime)'
    );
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
