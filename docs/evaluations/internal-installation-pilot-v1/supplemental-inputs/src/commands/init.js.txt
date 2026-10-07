import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDirectoryState } from '../lib/directoryState.js';
import { runWizard } from '../lib/wizard.js';
import { createManifest, markReady, writeManifest } from '../lib/manifest.js';
import {
  runOpenSquadInit,
  validateOpenSquadInit,
  validateClaudeCodeIntegration,
  detectOpenSquadIdes,
  describeOpenSquadFailure,
  buildOpenSquadIdeNotice,
  sameIdeSet,
} from '../lib/opensquad.js';
import { scaffoldInstance, CREATIO_INSTANCE_SPEC } from '../lib/instanceSpec.js';
import { scaffoldOperationalWorkspace } from '../lib/operationalWorkspaceSpec.js';
import { installManagedResources, readCreatioCoreVersion } from '../lib/managedResources.js';
import {
  buildInstanceMetadata,
  writeInstanceMetadata,
  readInstanceMetadata,
  readTransitionalBundleVersion,
} from '../lib/instanceMetadata.js';
import { installSkills } from '../lib/skills.js';
import { runFinalValidation } from '../lib/finalCheck.js';
import { installManagedStudio } from '../lib/studioInstaller.js';
import { buildNextStepsMessage } from '../lib/nextSteps.js';
import {
  buildClientIdentity,
  writeClientIdentity,
} from '../lib/clientIdentity.js';
import { listIntendedPaths, listAvailableSkillIds, findCollisions } from '../lib/preflight.js';
import { installAiLoop } from '../lib/aiLoopInstaller.js';
import { inspectInitTarget } from '../lib/initTargetGuard.js';

// Runs `npx opensquad init` and validates both that OpenSquad itself succeeded
// and that the Claude Code integration it's responsible for creating (which
// Creatio OS requires) is actually present on disk afterwards. Shared by the
// normal fresh/resume flow and the legacy-repair flow below, since both need
// exactly this combination.
async function runAndValidateOpenSquad(targetDir, { openSquadRun, openSquadValidate }) {
  const opensquadResult = await openSquadRun(targetDir);
  if (!opensquadResult.success) {
    return opensquadResult.error
      ? { valid: false, reason: 'spawn-error', detail: opensquadResult.error }
      : { valid: false, reason: 'exit-code', detail: `exit code ${opensquadResult.exitCode}` };
  }

  const validation = await openSquadValidate(targetDir);
  if (!validation.valid) return validation;

  const claudeCodeCheck = await validateClaudeCodeIntegration(targetDir);
  if (!claudeCodeCheck.valid) return claudeCodeCheck;

  return validation;
}

export async function runInit(targetDir, {
  installerVersion,
  templatesDir,
  skillsSourceDir,
  managedResourcesDir,
  // V1-C1: the canonical Studio source lives at the installer root
  // under `studio/`. The CLI passes the path; tests pass a fixture.
  // If null, the V1-C1 install step is skipped (legacy/short-circuit
  // paths; no auto-upgrade of existing Client instances).
  studioSourceDir = null,
  wizard = runWizard,
  openSquadRun = runOpenSquadInit,
  openSquadValidate = validateOpenSquadInit,
  finalValidate = runFinalValidation,
  logger = console,
} = {}) {
  const target = await inspectInitTarget(targetDir);
  logger.log(`Destino da instalação: ${target.target}`);
  if (!target.safe) {
    logger.error('Não é possível inicializar dentro do código-fonte do instalador. Abra a pasta do novo projeto e execute "creatio-os init" nela.');
    return { status: 'invalid-target', reason: target.reason };
  }
  const state = await resolveDirectoryState(targetDir);

  if (state.mode === 'already-initialized') {
    // The environment is valid (Claude Code integration confirmed by
    // resolveDirectoryState), but the manifest itself may predate the
    // `opensquad.ides` field or be out of sync with what's actually on disk
    // (e.g. fixed by hand, or by a run from before this check existed).
    // Never rerun OpenSquad here — just resync the manifest field, a cheap
    // local rewrite that touches nothing client-owned.
    const currentIdes = await detectOpenSquadIdes(targetDir);
    if (!sameIdeSet(state.manifest.opensquad?.ides, currentIdes)) {
      await writeManifest(targetDir, {
        ...state.manifest,
        installer: { ...state.manifest.installer, version: installerVersion },
        opensquad: { version: state.manifest.opensquad?.version ?? '', ides: currentIdes },
      });
    }
    // W2: if a pre-W2 ready project is being resynced and lacks
    // managed/instance.json, backfill it minimally. Idempotent: if it
    // already exists with the same content, no-op. If it exists with
    // different content, the writer surfaces CREATIO_OS_INSTANCE_DRIFT.
    const existingInstance = await readInstanceMetadata(targetDir);
    if (!existingInstance) {
      const transitionalBundleVersion = await readTransitionalBundleVersion(managedResourcesDir);
      await writeInstanceMetadata(targetDir, buildInstanceMetadata({
        productVersion: installerVersion,
        opensquadVersion: state.manifest.opensquad?.version ?? '',
        transitionalBundleVersion,
      }));
    }
    logger.log('Este diretório já foi inicializado (.creatio-os.json tem status "ready").');
    return { status: 'already-initialized' };
  }

  if (state.mode === 'ready-needs-repair') {
    // Manifest says "ready", but the Claude Code integration OpenSquad is
    // responsible for isn't actually on disk (e.g. a project where only
    // Antigravity was selected). Re-enter just the OpenSquad step — nothing
    // client-owned (Creative & Marketing OS content, vendored skills) is
    // touched, since it was already created successfully the first time.
    const manifest = state.manifest;
    logger.log(
      'Este diretório já foi inicializado, mas a integração com Claude Code do OpenSquad não foi ' +
      'encontrada. Vamos reexecutar a configuração do OpenSquad para corrigir isso — nada do que já ' +
      'existe no projeto será alterado.'
    );
    logger.log(buildOpenSquadIdeNotice());

    const validation = await runAndValidateOpenSquad(targetDir, { openSquadRun, openSquadValidate });

    if (!validation.valid) {
      logger.error(
        `Reparo não concluído: ${describeOpenSquadFailure(validation)} ` +
        'O diretório continua marcado como "ready", mas a integração com Claude Code ainda está ' +
        'pendente. Nenhum conteúdo existente foi alterado.'
      );
      return { status: 'ready-repair-failed' };
    }

    const ides = await detectOpenSquadIdes(targetDir);
    const repairedManifest = markReady(manifest, {
      installerVersion,
      opensquadVersion: validation.version,
      ides,
      skills: manifest.skills,
    });
    await writeManifest(targetDir, repairedManifest);

    // W2: if a pre-W2 ready project is being repaired and does not yet have
    // managed/instance.json, backfill it minimally so final validation can
    // find the technical install/version pin. This never overwrites a
    // pre-existing instance.json (writeInstanceMetadata is idempotent and
    // would surface any drift as CREATIO_OS_INSTANCE_DRIFT).
    const existingInstance = await readInstanceMetadata(targetDir);
    if (!existingInstance) {
      const transitionalBundleVersion = await readTransitionalBundleVersion(managedResourcesDir);
      await writeInstanceMetadata(targetDir, buildInstanceMetadata({
        productVersion: installerVersion,
        opensquadVersion: validation.version,
        transitionalBundleVersion,
      }));
    }

    logger.log('Integração com Claude Code confirmada. O diretório permanece "ready".');
    return { status: 'ready' };
  }

  let manifest;
  if (state.mode === 'resume') {
    manifest = state.manifest;
    logger.log(`Retomando inicialização incompleta para ${manifest.client.name}.`);
  } else {
    // Fresh install: refuse to overwrite anything creatio-os itself would write.
    // Unrelated pre-existing content never blocks. Runs before the wizard so the
    // operator doesn't answer questions just to be told the directory is unusable.
    const skillIds = await listAvailableSkillIds(skillsSourceDir);
    const collisions = await findCollisions(targetDir, listIntendedPaths(skillIds));
    if (collisions.length > 0) {
      logger.error(
        'Não é possível inicializar: os seguintes caminhos já existem e seriam ' +
        'sobrescritos:\n' + collisions.map((c) => `  - ${c}`).join('\n') +
        '\n\nNenhuma alteração foi feita. Resolva os conflitos (remova, renomeie, ' +
        'ou mova esses itens) e rode "creatio-os init" novamente.'
      );
      return { status: 'collision', collisions };
    }

    const client = await wizard();
    manifest = createManifest({ installerVersion, client });
  }

  logger.log(buildOpenSquadIdeNotice());
  const validation = await runAndValidateOpenSquad(targetDir, { openSquadRun, openSquadValidate });

  if (!validation.valid) {
    await writeManifest(targetDir, manifest);
    logger.error(
      `Falha ao inicializar o OpenSquad: ${describeOpenSquadFailure(validation)} ` +
      'O ambiente ficou marcado como incompleto. Rode "creatio-os init" novamente para tentar de novo.'
    );
    return { status: 'incomplete' };
  }

  // W3: fresh installs are laid out against the Creatio-owned client
  // instance surface (CREATIO_INSTANCE_SPEC). The legacy 17-row spec is
  // reserved for historical/characterization use only.
  await scaffoldInstance(targetDir, CREATIO_INSTANCE_SPEC, {
    client: manifest.client,
    templatesDir,
    skillReferencesDir: join(skillsSourceDir, 'claude', 'creatio-studio', 'references'),
  });

  await scaffoldOperationalWorkspace(targetDir);

  // W3: stamp the client-owned business identity authority file. The
  // slug is derived (deterministic) from the wizard output; the writer
  // is drift-safe. Failures here surface as CREATIO_OS_CLIENT_IDENTITY_CONFLICT.
  const identity = buildClientIdentity({ client: manifest.client });
  try {
    await writeClientIdentity(targetDir, identity);
  } catch (err) {
    if (err && err.code === 'CREATIO_OS_CLIENT_IDENTITY_CONFLICT') {
      logger.error(
        `client-identity.json já existe com conteúdo divergente (slug=${err.detail?.existingSlug ?? 'desconhecido'}). ` +
        'Nenhuma alteração foi feita. Resolva manualmente antes de rodar "creatio-os init" novamente.'
      );
      return { status: 'collision', collisions: ['client-identity.json'] };
    }
    throw err;
  }

  await installManagedResources(targetDir, managedResourcesDir);

  // V1-C1: install the closed managed Studio snapshot. Fresh
  // installs and resume flows do this exactly once; legacy
  // short-circuits (already-initialized, ready-needs-repair) do
  // NOT — they keep their existing managed/ tree untouched and
  // no auto-upgrade is performed.
  if (studioSourceDir) {
    try {
      await installManagedStudio({
        instanceRoot: targetDir,
        sourceRoot: studioSourceDir,
      });
    } catch (err) {
      // Surface the closed V1-C1 error code and stop the flow.
      // A V1-C1 install failure is a hard error: the closed
      // contract requires the Studio snapshot to be present for
      // the closed PO3 capability realization model to work.
      logger.error(
        `Falha ao instalar o pacote de Studio gerenciado: ${err.message} ` +
        `(code=${err.code ?? 'unknown'}). ` +
        'Nenhuma alteração foi feita no estado gerenciado já presente.',
      );
      return { status: 'incomplete', issues: [`studio-install-failed:${err.code ?? 'unknown'}`] };
    }
  }

  const creatioCoreVersion = await readCreatioCoreVersion(targetDir);

  // W2: stamp technical install/version metadata (managed/instance.json).
  // This is the truthful pin of what was just installed, separate from
  // client identity (.creatio-os.json). Idempotent; identical bytes no-op,
  // mismatch surfaces as CREATIO_OS_INSTANCE_DRIFT (operator must resolve).
  // W3: buildInstanceMetadata also stamps the W3 layout marker by default.
  const transitionalBundleVersion = await readTransitionalBundleVersion(managedResourcesDir);
  const instanceMetadata = buildInstanceMetadata({
    productVersion: installerVersion,
    opensquadVersion: validation.version,
    transitionalBundleVersion,
  });
  await writeInstanceMetadata(targetDir, instanceMetadata);

  const installedSkills = await installSkills(targetDir, skillsSourceDir);

  // AI-LOOP-0R: install permanent AI Loop code and initialize runtime state.
  // Idempotent: code is overwritten with canonical source, state is preserved.
  const __installerDir = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
  await installAiLoop({ targetDir, sourceDir: __installerDir });
  const ides = await detectOpenSquadIdes(targetDir);

  // The manifest is still `incomplete` on disk (or absent) at this point — the
  // ready manifest is only written once this validation passes, so the manifest
  // checks inside runFinalValidation are not applicable here.
  const check = await finalValidate(targetDir, { checkManifest: false });

  if (!check.ok) {
    const stillIncomplete = {
      ...manifest,
      opensquad: { version: validation.version, ides },
      creatioCore: { version: creatioCoreVersion },
      skills: installedSkills,
    };
    await writeManifest(targetDir, stillIncomplete);
    logger.error(
      `Validação final encontrou pendências: ${check.issues.join('; ')}. ` +
      'O ambiente ficou marcado como incompleto. Corrija o problema e rode "creatio-os init" novamente.'
    );
    return { status: 'incomplete', issues: check.issues };
  }

  const readyManifest = markReady(manifest, {
  installerVersion,
    opensquadVersion: validation.version,
    ides,
    creatioCoreVersion,
    skills: installedSkills,
  });
  await writeManifest(targetDir, readyManifest);

  logger.log(buildNextStepsMessage({
    client: manifest.client,
    opensquadVersion: validation.version,
    installedSkills,
  }));

  return { status: 'ready' };
}
