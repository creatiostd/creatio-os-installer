import { join } from 'node:path';
import { resolveDirectoryState } from '../lib/directoryState.js';
import { runWizard } from '../lib/wizard.js';
import { createManifest, markReady, writeManifest } from '../lib/manifest.js';
import { runOpenSquadInit, validateOpenSquadInit } from '../lib/opensquad.js';
import { scaffoldCreativeMarketingOS } from '../lib/creativeMarketingOsSpec.js';
import { installSkills } from '../lib/skills.js';
import { runFinalValidation } from '../lib/finalCheck.js';
import { buildNextStepsMessage } from '../lib/nextSteps.js';

export async function runInit(targetDir, {
  installerVersion,
  templatesDir,
  skillsSourceDir,
  wizard = runWizard,
  openSquadRun = runOpenSquadInit,
  openSquadValidate = validateOpenSquadInit,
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
    const client = await wizard();
    manifest = createManifest({ installerVersion, client });
  }

  const opensquadResult = await openSquadRun(targetDir);
  const validation = opensquadResult.success
    ? await openSquadValidate(targetDir)
    : { valid: false, reason: 'exit-code' };

  if (!validation.valid) {
    await writeManifest(targetDir, manifest);
    logger.error(
      `Falha ao inicializar o OpenSquad (${validation.reason}). ` +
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

  const readyManifest = markReady(manifest, {
    opensquadVersion: validation.version,
    skills: installedSkills,
  });
  await writeManifest(targetDir, readyManifest);

  const check = await runFinalValidation(targetDir);
  if (!check.ok) {
    logger.error(`Validação final encontrou pendências: ${check.issues.join('; ')}`);
  }

  logger.log(buildNextStepsMessage({
    client: manifest.client,
    opensquadVersion: validation.version,
    installedSkills,
  }));

  return { status: 'ready', issues: check.issues };
}
