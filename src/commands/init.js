import { join } from 'node:path';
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
import { scaffoldCreativeMarketingOS } from '../lib/creativeMarketingOsSpec.js';
import { installManagedResources, readCreatioCoreVersion } from '../lib/managedResources.js';
import { installSkills } from '../lib/skills.js';
import { runFinalValidation } from '../lib/finalCheck.js';
import { buildNextStepsMessage } from '../lib/nextSteps.js';
import { listIntendedPaths, listAvailableSkillIds, findCollisions } from '../lib/preflight.js';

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
  wizard = runWizard,
  openSquadRun = runOpenSquadInit,
  openSquadValidate = validateOpenSquadInit,
  finalValidate = runFinalValidation,
  logger = console,
} = {}) {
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

  await scaffoldCreativeMarketingOS(targetDir, {
    client: manifest.client,
    templatesDir,
    skillReferencesDir: join(skillsSourceDir, 'claude', 'creatio-studio', 'references'),
  });

  await installManagedResources(targetDir, managedResourcesDir);
  const creatioCoreVersion = await readCreatioCoreVersion(targetDir);

  const installedSkills = await installSkills(targetDir, skillsSourceDir);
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
