import { CREATIVE_MARKETING_OS_SPEC } from './creativeMarketingOsSpec.js';

export function buildNextStepsMessage({ client, opensquadVersion, installedSkills }) {
  const claudeSkills = Object.keys(installedSkills?.claude ?? {});

  return [
    '',
    `✅ Ambiente pronto para ${client.name} (${client.brand}).`,
    '',
    'Criado:',
    `  - Creative & Marketing OS (${CREATIVE_MARKETING_OS_SPEC.length} pastas)`,
    `  - OpenSquad v${opensquadVersion}`,
    claudeSkills.length
      ? `  - Skills Claude: ${claudeSkills.join(', ')}`
      : '  - Skills Claude: nenhuma',
    '',
    'Próximos passos:',
    '  1. Abra esta pasta no Claude Code.',
    '  2. Preencha brand/context.md, brand/positioning.md e brand/voice.md com dados reais do cliente.',
    '  3. Rode /opensquad para conhecer os squads disponíveis.',
    '',
  ].join('\n');
}
