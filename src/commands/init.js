import { join } from 'node:path';
import { resolveDirectoryState } from '../lib/directoryState.js';
import { runWizard } from '../lib/wizard.js';
import { createManifest, markReady, writeManifest } from '../lib/manifest.js';
import { runOpenSquadInit, validateOpenSquadInit, describeOpenSquadFailure } from '../lib/opensquad.js';
import { scaffoldCreativeMarketingOS } from '../lib/creativeMarketingOsSpec.js';
import { installSkills } from '../lib/skills.js';
import { runFinalValidation } from '../lib/finalCheck.js';
import { buildNextStepsMessage } from '../lib/nextSteps.js';
import { listIntendedPaths, listAvailableSkillIds, findCollisions } from '../lib/preflight.js';

export async function runInit(targetDir, {
  installerVersion,
  templatesDir,
  skillsSourceDir,
  wizard = runWizard,
  openSquadRun = runOpenSquadInit,
  openSquadValidate = validateOpenSquadInit,
  finalValidate = runFinalValidation,
  logger = console,
} = {}) {
  const state = await resolveDirectoryState(targetDir);

  if (state.mode === 'already-initialized') {
    logger.log('Este diretório já foi inicializado (.creatio-os.json tem status "ready").');
    return { status: 'already-initialized' };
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

  const opensquadResult = await openSquadRun(targetDir);
  let validation;
  if (!opensquadResult.success) {
    validation = opensquadResult.error
      ? { valid: false, reason: 'spawn-error', detail: opensquadResult.error }
      : { valid: false, reason: 'exit-code', detail: `exit code ${opensquadResult.exitCode}` };
  } else {
    validation = await openSquadValidate(targetDir);
  }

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

  const installedSkills = await installSkills(targetDir, skillsSourceDir);

  // The manifest is still `incomplete` on disk (or absent) at this point — the
  // ready manifest is only written once this validation passes, so the manifest
  // checks inside runFinalValidation are not applicable here.
  const check = await finalValidate(targetDir, { checkManifest: false });

  if (!check.ok) {
    const stillIncomplete = {
      ...manifest,
      opensquad: { version: validation.version },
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
    opensquadVersion: validation.version,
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
