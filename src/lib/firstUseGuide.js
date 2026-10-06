import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const CONTEXT_FILES = [
  'brand/context.md',
  'brand/positioning.md',
  'brand/voice.md',
  'strategy/objectives.md',
];

async function contextState(root, relativePath) {
  try {
    const content = await readFile(join(root, 'domain', 'canonical-context', relativePath), 'utf8');
    return content.match(/^state:\s*([^\n]+)$/m)?.[1]?.trim() ?? 'sem estado';
  } catch (error) {
    if (error?.code === 'ENOENT') return 'ausente';
    throw error;
  }
}

export async function buildFirstUseGuide(instanceRoot) {
  const stateRows = await Promise.all(CONTEXT_FILES.map(async (path) =>
    `  - domain/canonical-context/${path}: ${await contextState(instanceRoot, path)}`));
  return [
    'Primeiro uso — Creatio OS',
    '',
    'Estado do contexto:',
    ...stateRows,
    '',
    'Jornada: Intake → Work → Job → execução governada → Deliverable → revisão.',
    '1. Complete o contexto de marca e estratégia. Mudanças canônicas exigem evidência e aprovação humana.',
    '2. Registre um briefing em intake/ e vincule cliente, objetivo e escopo ao Work.',
    '3. Crie/autorize o Job na camada de Product Operations. Verifique o limite de recursos e a autoridade humana antes da execução.',
    '4. Execute somente por admissão → continuação governada + auditoria persistida → Runtime.',
    '5. Revise o Deliverable em records/deliverables/; rascunho não equivale a aprovação ou publicação.',
    '6. Registre revisão/QA e decisão humana antes de promover ou publicar.',
    '',
    'Nenhuma execução foi iniciada. Este comando apenas orienta e lê estados locais.',
  ].join('\n');
}
