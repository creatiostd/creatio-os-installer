import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Detecção é sempre feita sobre artefatos reais em disco, deixados pelo próprio
// `opensquad init` — nunca sobre o que o wizard respondeu ou sobre um padrão
// assumido. Adicionar suporte a uma nova IDE é acrescentar uma entrada em
// IDE_DETECTORS; nada mais neste módulo ou no orquestrador precisa mudar.

async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function detectClaudeCode(targetDir) {
  const skillPath = join(targetDir, '.claude', 'skills', 'opensquad', 'SKILL.md');
  if (!(await pathExists(skillPath))) return false;

  let content;
  try {
    content = await readFile(skillPath, 'utf-8');
  } catch {
    return false;
  }

  // Tolera CRLF: um SKILL.md gravado no Windows continua sendo um adaptador
  // válido do Claude Code.
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return false;
  return /^name:\s*opensquad\s*$/m.test(fmMatch[1]);
}

async function detectAntigravity(targetDir) {
  const rulesPath = join(targetDir, '.agent', 'rules', 'opensquad.md');
  const workflowsPath = join(targetDir, '.agent', 'workflows', 'opensquad.md');
  return (await pathExists(rulesPath)) && (await pathExists(workflowsPath));
}

export const IDE_DETECTORS = [
  { id: 'claude-code', required: true, detect: detectClaudeCode },
  { id: 'antigravity', required: false, detect: detectAntigravity },
];

export async function detectInstalledIdes(targetDir) {
  const detected = [];
  for (const detector of IDE_DETECTORS) {
    if (await detector.detect(targetDir)) {
      detected.push(detector.id);
    }
  }
  return detected;
}

export function isRequiredIdePresent(detectedIdes) {
  return IDE_DETECTORS
    .filter((d) => d.required)
    .every((d) => detectedIdes.includes(d.id));
}
