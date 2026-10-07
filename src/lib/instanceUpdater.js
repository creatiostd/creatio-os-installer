import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import yaml from 'js-yaml';

import { diagnoseInstance } from './instanceDoctor.js';
import { readStudioInstallRecord } from './studioInstaller.js';
import { upgradeManagedStudio } from './studioUpgrader.js';
import { buildOperationalWorkspaceReadme } from './operationalWorkspaceSpec.js';

const LEGACY_WORKSPACE_INDEX_SHA256 = 'cd900421d23f82cab48d9afb631a852ddf8d1f6c24ead1b9a03b857e59c84d45';
const WORKSPACE_INDEX_DRIFT = 'workspace/README.md drift: índice operacional diverge da especificação canônica';

export async function planWorkspaceIndexRefresh(targetDir) {
  const current = await readFile(join(targetDir, 'workspace', 'README.md'), 'utf8');
  if (current === buildOperationalWorkspaceReadme()) return null;
  const hash = createHash('sha256').update(current).digest('hex');
  if (hash !== LEGACY_WORKSPACE_INDEX_SHA256) throw new Error('workspace/README.md tem conteúdo desconhecido; atualização recusada');
  return { kind: 'refresh-workspace-index', from: 'v1', to: 'v2' };
}

export async function applyWorkspaceIndexRefresh(targetDir) {
  const action = await planWorkspaceIndexRefresh(targetDir);
  if (!action) return null;
  await writeFile(join(targetDir, 'workspace', 'README.md'), buildOperationalWorkspaceReadme(), 'utf8');
  return action;
}

export async function planInstanceUpdate(targetDir, { sourceRoot } = {}) {
  const diagnosis = await diagnoseInstance(targetDir);
  const unrelatedIssues = diagnosis.issues.filter((issue) => issue !== WORKSPACE_INDEX_DRIFT);
  if (unrelatedIssues.length > 0) return { ready: false, target: diagnosis.target, issues: diagnosis.issues, actions: [] };
  let workspaceAction = null;
  try { workspaceAction = await planWorkspaceIndexRefresh(diagnosis.target); } catch (error) {
    return { ready: false, target: diagnosis.target, issues: [error.message], actions: [] };
  }
  const source = resolve(sourceRoot);
  const manifest = yaml.load(await readFile(join(source, 'studio', 'MANIFEST.yaml'), 'utf8'));
  const installed = await readStudioInstallRecord({ instanceRoot: diagnosis.target });
  if (!installed) return { ready: false, target: diagnosis.target, issues: ['Studio gerenciado sem registro de instalação'], actions: [] };
  const targetVersion = manifest?.manifest?.version;
  if (typeof targetVersion !== 'string' || targetVersion.length === 0) {
    return { ready: false, target: diagnosis.target, issues: ['versão do Studio fonte ausente'], actions: [] };
  }
  const actions = [
    ...(workspaceAction ? [workspaceAction] : []),
    ...(targetVersion === installed.version ? [] : [{ kind: 'upgrade-managed-studio', from: installed.version, to: targetVersion }]),
  ];
  return { ready: true, target: diagnosis.target, issues: [], actions, source };
}

export async function applyInstanceUpdate(targetDir, options) {
  const plan = await planInstanceUpdate(targetDir, options);
  if (!plan.ready || plan.actions.length === 0) return plan;
  let result = null;
  if (plan.actions.some((action) => action.kind === 'upgrade-managed-studio')) {
    result = await upgradeManagedStudio({ instanceRoot: plan.target, sourceRoot: join(plan.source, 'studio') });
  }
  if (plan.actions.some((action) => action.kind === 'refresh-workspace-index')) {
    try {
      await applyWorkspaceIndexRefresh(plan.target);
    } catch (error) {
      if (result) {
        // Preserve the already committed upgrade when a later action fails.
        // The instance update is incomplete, so retain the original error.
        error.partialUpdate = {
          studioApplied: true,
          failedAction: 'refresh-workspace-index',
          result,
          warnings: result.warnings,
        };
      }
      throw error;
    }
  }
  return { ...plan, applied: true, result, warnings: result?.warnings ?? [] };
}
