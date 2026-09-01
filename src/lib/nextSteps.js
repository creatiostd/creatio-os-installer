// W3: the next-steps message is no longer coupled to a count of legacy
// top-level folders. W3 lays out the Creatio-owned client instance
// surface (6 generic roots + 8 domain subroots + 15 canonical context
// templates), and the operator's first action is to fill in the
// canonical-context brand/strategy/design-system templates with real
// client data.

export function buildNextStepsMessage({ client, opensquadVersion, installedSkills }) {
  const claudeSkills = Object.keys(installedSkills?.claude ?? {});

  return [
    '',
    `✅ Ambiente pronto para ${client.name} (${client.brand}).`,
    '',
    'Criado:',
    '  - Client instance (scaffolding de client instance W3)',
    `  - OpenSquad v${opensquadVersion}`,
    claudeSkills.length
      ? `  - Skills Claude: ${claudeSkills.join(', ')}`
      : '  - Skills Claude: nenhuma',
    '',
    'Próximos passos:',
    '  1. Abra esta pasta no Claude Code.',
    '  2. Preencha domain/canonical-context/brand/context.md, domain/canonical-context/brand/positioning.md ' +
    'e domain/canonical-context/brand/voice.md com dados reais do cliente.',
    '  3. Rode /opensquad para conhecer os squads disponíveis.',
    '',
  ].join('\n');
}
