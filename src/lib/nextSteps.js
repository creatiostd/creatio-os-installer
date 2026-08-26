export function buildNextStepsMessage({ client, opensquadVersion, installedSkills, ides }) {
  const claudeSkills = Object.keys(installedSkills?.claude ?? {});
  const idesLine = (ides ?? []).length ? ides.join(', ') : 'nenhuma detectada';

  return [
    '',
    `✅ Ambiente pronto para ${client.name} (${client.brand}).`,
    '',
    'Criado:',
    '  - Creative & Marketing OS (17 pastas)',
    `  - OpenSquad v${opensquadVersion} (IDEs: ${idesLine})`,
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
