import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { CREATIO_INSTANCE_SPEC, CANONICAL_CONTEXT_GROUPS } from './instanceSpec.js';
import { readManifest } from './manifest.js';
import { validateClaudeCodeIntegration } from './opensquad.js';
import { listManagedResourceRequiredPaths, listManagedResourceForbiddenPaths, LEGACY_COMPILED_SQUAD_PATH } from './managedResources.js';
import {
  readInstanceMetadata,
  INSTANCE_FILENAME,
  LAYOUT,
} from './instanceMetadata.js';
import {
  readClientIdentity,
  CLIENT_IDENTITY_FILENAME,
  deriveStableClientSlug,
} from './clientIdentity.js';
import { validateAiLoop } from './aiLoopInstaller.js';
import {
  validateOperationalWorkspace,
} from './operationalWorkspaceSpec.js';

// W3: runFinalValidation uses the W3 spec as the source-of-truth for
// which folders must exist on a fresh install. Two new checks join the
// W2 checks:
//   1. client-identity.json (self-consistent: schema, slug matches its
//      own name/brand).
//   2. instance.json layout marker (id === LAYOUT.ID) — only when
//      requireLayout !== false. The legacy repair path passes
//      requireLayout: false because legacy ready projects are not
//      destructively backfilled.
//
// W13: a fourth check joins when `checkManagedVerticals !== false`.
// For every installed vertical (a managed/manifests/<id>.json record),
// the on-disk snapshot under managed/verticals/<id>/ must:
//   - exist;
//   - have every recorded package file present with the recorded
//     sha256;
//   - contain no extra files that are not in the recorded set.
// Drift is reported as an issue, never auto-repaired.
//
// `checkManifest: false` is used by runInit, which calls this BEFORE the
// ready manifest is written — at that moment the manifest is legitimately
// absent (fresh) or still `incomplete` (resume), so asserting on it would
// be circular.
export async function runFinalValidation(targetDir, {
  checkManifest = true,
  requireLayout = true,
  checkManagedVerticals = false,
} = {}) {
  const issues = [];

  // W3 fresh-install surface: every spec'd root must be present.
  for (const entry of CREATIO_INSTANCE_SPEC) {
    try {
      await access(join(targetDir, entry.dir));
    } catch {
      issues.push(`pasta ausente: ${entry.dir}/`);
    }
    if (entry.kind === 'canonical-context') {
      // The 15 templated files must also be present (rendition was
      // performed during init).
      for (const { group, files } of CANONICAL_CONTEXT_GROUPS) {
        for (const file of files) {
          try {
            await access(join(targetDir, entry.dir, group, file));
          } catch {
            issues.push(`arquivo canonical-context ausente: ${entry.dir}/${group}/${file}`);
          }
        }
      }
    }
  }

  issues.push(...await validateOperationalWorkspace(targetDir));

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
  // in client-identity.json (W3) — this is purely technical pins.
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
  } else if (requireLayout) {
    // W3: layout marker check. Only enforced for fresh/resume flows; the
    // legacy repair path opts out (requireLayout: false) because legacy
    // ready projects are not destructively backfilled.
    if (!instanceMeta.layout || instanceMeta.layout.id !== LAYOUT.ID) {
      issues.push(`${INSTANCE_FILENAME} sem layout marker W3 (layout.id esperado: ${LAYOUT.ID})`);
    }
  }

  // W3: client-identity.json must be present, parseable, and self-
  // consistent. The slug must be reproducible from its own name/brand.
  const identity = await readClientIdentity(targetDir);
  if (!identity) {
    issues.push(`${CLIENT_IDENTITY_FILENAME} ausente`);
  } else if (identity.schemaVersion !== 1) {
    issues.push(`${CLIENT_IDENTITY_FILENAME} com schemaVersion inesperado: ${identity.schemaVersion}`);
  } else if (!identity.slug) {
    issues.push(`${CLIENT_IDENTITY_FILENAME} sem slug`);
  } else {
    const derived = deriveStableClientSlug({ name: identity.name, brand: identity.brand });
    if (derived !== identity.slug) {
      issues.push(
        `${CLIENT_IDENTITY_FILENAME} slug nao confere com name/brand (slug=${identity.slug}, derivado=${derived})`
      );
    }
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

  // W13: managed vertical integrity. Off by default so fresh
  // installs (no verticals yet) and legacy ready projects pass.
  // Operators who install verticals can opt in to verify them
  // every run.
  if (checkManagedVerticals) {
    const verticalIssues = await checkManagedVerticalIntegrity(targetDir);
    for (const msg of verticalIssues) issues.push(msg);
  }

  return { ok: issues.length === 0, issues };
}

// W13: verify every managed vertical snapshot in this instance
// root. Returns a list of human-readable issue strings. Empty list
// means every installed vertical is byte-identical to its
// recorded digest set and has no unrecorded files.
async function checkManagedVerticalIntegrity(targetDir) {
  // Dynamic import keeps the dep on verticalInstaller lazy; finalCheck
  // is on the hot path for init, and the W13 modules are only
  // required when an operator installs a vertical.
  const { listInstalledVerticals } = await import('./verticalInstaller.js');
  const { verifyInstalledVerticalIntegrity, verifySnapshotHasNoExtraFiles } = await import('./verticalIntegrity.js');
  const issues = [];
  let installed;
  try {
    installed = await listInstalledVerticals({ instanceRoot: targetDir });
  } catch (err) {
    issues.push(`falha ao listar verticais gerenciados: ${err.message}`);
    return issues;
  }
  for (const v of installed) {
    const id = v.id;
    const r = await verifyInstalledVerticalIntegrity({ instanceRoot: targetDir, verticalId: id });
    if (!r.ok) {
      for (const m of r.mismatches) {
        if (m.reason === 'missing') {
          issues.push(`vertical gerenciado ${id}: arquivo gerenciado ausente: ${m.path}`);
        } else {
          issues.push(`vertical gerenciado ${id}: drift em ${m.path} (esperado ${m.expected}, atual ${m.actual})`);
        }
      }
    }
    const x = await verifySnapshotHasNoExtraFiles({ instanceRoot: targetDir, verticalId: id });
    if (!x.ok) {
      for (const f of x.extraFiles) {
        issues.push(`vertical gerenciado ${id}: arquivo nao registrado presente: ${f}`);
      }
    }
  }
    // AI-LOOP-0R: validate AI Loop installation and state
    const loopValidation = await validateAiLoop({ targetDir });
    if (!loopValidation.ok) {
        issues.push(`AI Loop: ${loopValidation.issue}`);
    }
  return issues;
}
