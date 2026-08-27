import { spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function runOpenSquadInit(targetDir, { spawnFn = spawn } = {}) {
  return new Promise((resolve) => {
    const child = spawnFn('npx', ['opensquad', 'init'], { cwd: targetDir, stdio: 'inherit' });

    child.on('error', (err) => {
      resolve({ success: false, error: err.message });
    });

    child.on('close', (code) => {
      resolve({ success: code === 0, exitCode: code });
    });
  });
}

export function describeOpenSquadFailure(validation) {
  switch (validation.reason) {
    case 'spawn-error':
      return `não foi possível executar "npx" (${validation.detail}). Verifique se o Node.js/npm está instalado e disponível no PATH.`;
    case 'exit-code':
      return `o OpenSquad encerrou com erro (${validation.detail}). Revise a saída acima para o motivo.`;
    case 'version-file-missing':
      return 'o OpenSquad parece ter concluído, mas _opensquad/.opensquad-version não foi encontrado — isso pode indicar uma versão diferente do OpenSquad. Verifique manualmente antes de tentar de novo.';
    case 'empty-version-file':
      return 'o OpenSquad parece ter concluído, mas _opensquad/.opensquad-version está vazio. Verifique manualmente antes de tentar de novo.';
    case 'claude-code-integration-missing':
      return 'a integração com Claude Code do OpenSquad (.claude/skills/opensquad/SKILL.md) não foi encontrada. ' +
        'Rode "creatio-os init" novamente e, quando o OpenSquad perguntar quais IDEs configurar, selecione ' +
        '"Claude Code" (você pode selecionar outras IDEs também, mas Claude Code é obrigatório).';
    default:
      return `motivo desconhecido (${validation.reason}).`;
  }
}

export function buildOpenSquadIdeNotice() {
  return [
    '',
    'O OpenSquad vai perguntar quais IDEs configurar.',
    '  - Marque "Claude Code" — é obrigatório para o fluxo principal do Creatio OS.',
    '  - Você pode marcar outras IDEs também, se quiser.',
    '',
  ].join('\n');
}

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function hasClaudeCodeSkill(targetDir) {
  const skillPath = join(targetDir, '.claude', 'skills', 'opensquad', 'SKILL.md');
  let content;
  try {
    content = await readFile(skillPath, 'utf-8');
  } catch {
    return false;
  }
  const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
  if (!fmMatch) return false;
  return /^name:\s*opensquad\s*$/m.test(fmMatch[1]);
}

async function hasAntigravityFiles(targetDir) {
  const [rules, workflows] = await Promise.all([
    fileExists(join(targetDir, '.agent', 'rules', 'opensquad.md')),
    fileExists(join(targetDir, '.agent', 'workflows', 'opensquad.md')),
  ]);
  return rules && workflows;
}

export async function detectOpenSquadIdes(targetDir) {
  const ides = [];
  if (await hasClaudeCodeSkill(targetDir)) ides.push('claude-code');
  if (await hasAntigravityFiles(targetDir)) ides.push('antigravity');
  return ides;
}

export async function validateClaudeCodeIntegration(targetDir) {
  const ides = await detectOpenSquadIdes(targetDir);
  if (!ides.includes('claude-code')) return { valid: false, reason: 'claude-code-integration-missing' };
  return { valid: true };
}

// Order-independent set comparison, used to decide whether a manifest's
// `opensquad.ides` needs to be resynced with a fresh detection. Neither
// input array is mutated.
export function sameIdeSet(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, index) => value === sortedB[index]);
}

export async function validateOpenSquadInit(targetDir) {
  const versionPath = join(targetDir, '_opensquad', '.opensquad-version');
  try {
    const content = await readFile(versionPath, 'utf-8');
    const version = content.trim();
    if (!version) return { valid: false, reason: 'empty-version-file' };
    return { valid: true, version };
  } catch (err) {
    if (err.code === 'ENOENT') return { valid: false, reason: 'version-file-missing' };
    throw err;
  }
}
