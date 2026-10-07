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
    '  - workspace/ como entrada operacional humana (não autoritativa)',
    `  - OpenSquad v${opensquadVersion}`,
    claudeSkills.length
      ? `  - Skills Claude: ${claudeSkills.join(', ')}`
      : '  - Skills Claude: nenhuma',
    '',
    'Próximos passos:',
    '  1. Abra workspace/README.md como entrada operacional e rode creatio-os doctor.',
    '  2. Rode creatio-os first-use para ver a jornada inicial e os pontos de aprovação.',
    '  3. Preserve a única autoridade gravável nas estruturas canônicas; workspace/ é apenas navegação/materialização.',
    '  4. Preencha domain/canonical-context/brand/context.md, domain/canonical-context/brand/positioning.md ' +
    'e domain/canonical-context/brand/voice.md com dados reais do cliente.',
    '  5. Rode /opensquad para conhecer os squads disponíveis.',
    '',
  ].join('\n');
}
