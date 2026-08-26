import { join } from 'node:path';
import { resolveDirectoryState } from '../lib/directoryState.js';
import { runWizard } from '../lib/wizard.js';
import { createManifest, markReady, writeManifest } from '../lib/manifest.js';
import { runOpenSquadInit, validateOpenSquadInit, describeOpenSquadFailure } from '../lib/opensquad.js';
import { scaffoldCreativeMarketingOS } from '../lib/creativeMarketingOsSpec.js';
import { installSkills } from '../lib/skills.js';
import { runFinalValidation, creativeMarketingOsExists } from '../lib/finalCheck.js';
import { buildNextStepsMessage } from '../lib/nextSteps.js';
import { listIntendedPaths, listAvailableSkillIds, findCollisions } from '../lib/preflight.js';
import { detectInstalledIdes, isRequiredIdePresent } from '../lib/ideDetectors.js';

// O checkbox de IDEs do OpenSquad vem com Antigravity marcado e Claude Code
// desmarcado, e o OpenSquad não expõe nenhuma flag de CLI para escolher a IDE.
// Não automatizamos a interação: avisamos o operador antes e conferimos o
// resultado real em disco depois.
function buildIdeSelectionWarning() {
  return [
    '',
    '⚠️  Atenção: o OpenSquad vai abrir uma seleção de IDEs/ferramentas.',
    '   Marque "Claude Code" — é o ambiente principal e obrigatório para o Creatio OS.',
    '   Você pode marcar outras IDEs também, se usar.',
    '   Sem Claude Code marcado, o comando /opensquad não vai funcionar no nosso fluxo principal.',
    '',
  ].join('\n');
}

function describeMissingClaudeCode(detectedIdes) {
  const found = detectedIdes.length ? detectedIdes.join(', ') : 'nenhuma';
  return (
    'o OpenSquad foi instalado, mas a integração com o Claude Code não foi detectada ' +
    `(IDEs detectadas: ${found}). Claude Code é obrigatório para o Creatio OS. ` +
    'Para corrigir: (1) rode "npx opensquad init" novamente; (2) marque "Claude Code" na ' +
    'seleção de IDEs (pode marcar outras também); (3) rode "creatio-os init" novamente.'
  );
}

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
    const detectedIdes = await detectInstalledIdes(targetDir);

    if (isRequiredIdePresent(detectedIdes)) {
      logger.log('Este diretório já foi inicializado (.creatio-os.json tem status "ready").');
      return { status: 'already-initialized' };
    }

    // Projeto marcado como pronto sem o adaptador do Claude Code (ex.: instalado
    // por uma versão anterior, antes desta checagem existir). Só o status é
    // rebaixado, para que a próxima execução caia no modo retomada e conserte o
    // OpenSquad — nada em disco é apagado, sobrescrito ou inventado: a versão
    // real do OpenSquad e as skills já registradas seguem no manifesto.
    const repaired = {
      ...state.manifest,
      status: 'incomplete',
      opensquad: { version: state.manifest.opensquad.version, ides: detectedIdes },
    };
    await writeManifest(targetDir, repaired);
    logger.error(
      `Este diretório está marcado como pronto, porém inconsistente: ${describeMissingClaudeCode(detectedIdes)} ` +
      'Nada foi apagado ou sobrescrito — o ambiente foi marcado como incompleto para permitir o reparo.'
    );
    return { status: 'incomplete', ides: detectedIdes };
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

  logger.log(buildIdeSelectionWarning());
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
    // Mesmo com o OpenSquad falhando, `ides` registra o que existe de verdade em
    // disco agora — nunca um valor herdado de uma tentativa anterior.
    const detectedIdesOnFailure = await detectInstalledIdes(targetDir);
    await writeManifest(targetDir, {
      ...manifest,
      opensquad: { version: manifest.opensquad.version, ides: detectedIdesOnFailure },
    });
    logger.error(
      `Falha ao inicializar o OpenSquad: ${describeOpenSquadFailure(validation)} ` +
      'O ambiente ficou marcado como incompleto. Rode "creatio-os init" novamente para tentar de novo.'
    );
    return { status: 'incomplete' };
  }

  // O OpenSquad concluiu, mas pode ter sido configurado para outra IDE. Isso é
  // conferido nos artefatos reais que ele deixou em disco, antes de qualquer
  // coisa nossa ser criada — sem Claude Code não há ambiente Creatio OS.
  const detectedIdes = await detectInstalledIdes(targetDir);
  if (!isRequiredIdePresent(detectedIdes)) {
    const incomplete = {
      ...manifest,
      opensquad: { version: validation.version, ides: detectedIdes },
    };
    await writeManifest(targetDir, incomplete);
    logger.error(`Falha ao configurar o Claude Code: ${describeMissingClaudeCode(detectedIdes)}`);
    return { status: 'incomplete', ides: detectedIdes };
  }

  // Numa retomada o Creative & Marketing OS pode já existir; recriá-lo
  // sobrescreveria o que o cliente escreveu em brand/context.md e afins.
  if (!(await creativeMarketingOsExists(targetDir))) {
    await scaffoldCreativeMarketingOS(targetDir, {
      client: manifest.client,
      templatesDir,
      skillReferencesDir: join(skillsSourceDir, 'claude', 'creatio-studio', 'references'),
    });
  }

  const installedSkills = await installSkills(targetDir, skillsSourceDir);

  // The manifest is still `incomplete` on disk (or absent) at this point — the
  // ready manifest is only written once this validation passes, so the manifest
  // checks inside runFinalValidation are not applicable here.
  const check = await finalValidate(targetDir, { checkManifest: false });

  if (!check.ok) {
    const stillIncomplete = {
      ...manifest,
      opensquad: { version: validation.version, ides: detectedIdes },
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
    ides: detectedIdes,
    skills: installedSkills,
  });
  await writeManifest(targetDir, readyManifest);

  logger.log(buildNextStepsMessage({
    client: manifest.client,
    opensquadVersion: validation.version,
    installedSkills,
    ides: detectedIdes,
  }));

  return { status: 'ready' };
}
