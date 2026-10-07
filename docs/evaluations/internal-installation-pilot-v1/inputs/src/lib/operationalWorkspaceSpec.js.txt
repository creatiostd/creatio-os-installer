import { lstat, mkdir, readFile, readdir, readlink, realpath, symlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { OPERATIONAL_WORKSPACE_GUIDANCE } from './operationalWorkspaceGuidance.js';
import {
  AGENCY_STATUS_SURFACE,
  OPERATIONAL_WORKSPACE_MATERIALIZATION_TYPES,
  OPERATIONAL_WORKSPACE_ROOT,
  OPERATIONAL_WORKSPACE_SURFACES,
} from './operationalWorkspaceSurfaces.js';

export {
  AGENCY_STATUS_SURFACE,
  OPERATIONAL_WORKSPACE_MATERIALIZATION_TYPES,
  OPERATIONAL_WORKSPACE_ROOT,
  OPERATIONAL_WORKSPACE_SURFACES,
};

export function listOperationalWorkspaceIntendedPaths() {
  return [
    { path: OPERATIONAL_WORKSPACE_ROOT, kind: 'workspace-root' },
    { path: join(OPERATIONAL_WORKSPACE_ROOT, 'README.md'), kind: 'file' },
    ...OPERATIONAL_WORKSPACE_SURFACES.map((entry) => ({
      path: entry.directory,
      kind: entry.materialization === 'physical' ? 'workspace-link' : 'workspace-projection',
    })),
  ];
}

export function buildOperationalWorkspaceReadme() {
  const rows = OPERATIONAL_WORKSPACE_SURFACES.map((entry) => (
    `| \`${entry.id}\` | ${entry.materialization} | ${entry.canonicalBackings.map((path) => `\`${path}\``).join(', ')} |`
  )).join('\n');

  return `# Workspace operacional do Creatio OS

Esta pasta organiza o trabalho diário. A autoridade gravável permanece nas estruturas canônicas: domain/, records/, managed/, intake/, derived/ e runtime/. Há apenas one writable authority; o workspace é navegação, não outra base de dados.

${OPERATIONAL_WORKSPACE_GUIDANCE}

| Área | Materialização | Fonte canônica |
| --- | --- | --- |
${rows}

Agency Status é uma visão virtual apoiada por \`records/agency\` e \`derived\`; não é uma pasta.
`;
}

export function buildOperationalSurfaceReadme(entry) {
  return `# ${entry.id}\n\n` +
    'This is a non-authoritative operational projection. Do not store independent truth here.\n\n' +
    `Materialization: ${entry.materialization}\n\n` +
    'Canonical backing:\n' +
    entry.canonicalBackings.map((path) => `- \`${path}\``).join('\n') +
    '\n';
}

function physicalLinkTarget(entry) {
  return join('..', entry.canonicalBackings[0]);
}

async function inspectPath(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

async function isLocalCanonicalDirectory(targetDir, backingPath) {
  const canonicalRoot = await realpath(targetDir);
  let current = targetDir;
  for (const segment of backingPath.split('/')) {
    current = join(current, segment);
    const state = await inspectPath(current);
    if (!state || !state.isDirectory() || state.isSymbolicLink()) return false;
  }
  const canonicalBacking = await realpath(current);
  const rel = relative(canonicalRoot, canonicalBacking);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export async function validateOperationalWorkspace(targetDir) {
  const issues = [];
  const workspaceDir = join(targetDir, OPERATIONAL_WORKSPACE_ROOT);
  const workspaceState = await inspectPath(workspaceDir);
  if (!workspaceState) return [`workspace operacional ausente: ${OPERATIONAL_WORKSPACE_ROOT}`];
  if (!workspaceState.isDirectory() || workspaceState.isSymbolicLink()) {
    return [`workspace operacional com tipo inválido: ${OPERATIONAL_WORKSPACE_ROOT}`];
  }

  const expectedRootEntries = new Set(['README.md', ...OPERATIONAL_WORKSPACE_SURFACES.map((entry) => entry.id)]);
  for (const name of await readdir(workspaceDir)) {
    if (!expectedRootEntries.has(name)) {
      issues.push(`workspace operacional contém conteúdo independente: ${join(OPERATIONAL_WORKSPACE_ROOT, name)}`);
    }
  }

  const workspaceReadme = join(workspaceDir, 'README.md');
  const readmeState = await inspectPath(workspaceReadme);
  if (!readmeState || !readmeState.isFile()) {
    issues.push(`workspace operacional com tipo inválido: ${join(OPERATIONAL_WORKSPACE_ROOT, 'README.md')}`);
  } else if (await readFile(workspaceReadme, 'utf-8') !== buildOperationalWorkspaceReadme()) {
    issues.push('workspace/README.md drift: índice operacional diverge da especificação canônica');
  }

  for (const entry of OPERATIONAL_WORKSPACE_SURFACES) {
    const surfacePath = join(targetDir, entry.directory);
    const state = await inspectPath(surfacePath);
    if (!state) {
      issues.push(`workspace operacional ausente: ${entry.directory}`);
      continue;
    }

    if (entry.materialization === 'physical') {
      if (!state.isSymbolicLink()) {
        issues.push(`workspace operacional requer link canônico: ${entry.directory}`);
      } else if (await readlink(surfacePath) !== physicalLinkTarget(entry)) {
        issues.push(`workspace operacional com link canônico divergente: ${entry.directory}`);
      }
      if (!await isLocalCanonicalDirectory(targetDir, entry.canonicalBackings[0])) {
        issues.push(`workspace operacional requer autoridade canônica local: ${entry.canonicalBackings[0]}`);
      }
      continue;
    }

    if (!state.isDirectory() || state.isSymbolicLink()) {
      issues.push(`workspace operacional com tipo inválido: ${entry.directory}`);
      continue;
    }
    for (const name of await readdir(surfacePath)) {
      if (name !== 'README.md') {
        issues.push(`workspace operacional contém conteúdo independente: ${join(entry.directory, name)}`);
      }
    }
    const surfaceReadme = join(surfacePath, 'README.md');
    const surfaceReadmeState = await inspectPath(surfaceReadme);
    if (!surfaceReadmeState || !surfaceReadmeState.isFile()) {
      issues.push(`workspace operacional com tipo inválido: ${join(entry.directory, 'README.md')}`);
    } else if (await readFile(surfaceReadme, 'utf-8') !== buildOperationalSurfaceReadme(entry)) {
      issues.push(`workspace operacional com projeção divergente: ${join(entry.directory, 'README.md')}`);
    }
  }

  return issues;
}

function workspaceDrift(issues) {
  const error = new Error(`operational workspace projection drift detected: ${issues.join('; ')}`);
  error.code = 'CREATIO_OS_WORKSPACE_PROJECTION_DRIFT';
  return error;
}

export async function scaffoldOperationalWorkspace(targetDir) {
  const workspaceDir = join(targetDir, OPERATIONAL_WORKSPACE_ROOT);
  await mkdir(workspaceDir, { recursive: true });

  for (const entry of OPERATIONAL_WORKSPACE_SURFACES) {
    const surfacePath = join(targetDir, entry.directory);
    const state = await inspectPath(surfacePath);
    if (entry.materialization === 'physical') {
      if (!state) await symlink(physicalLinkTarget(entry), surfacePath);
      continue;
    }
    if (!state) {
      await mkdir(surfacePath);
    } else if (!state.isDirectory() || state.isSymbolicLink()) {
      continue;
    }
    const readmePath = join(surfacePath, 'README.md');
    if (!(await inspectPath(readmePath))) {
      await writeFile(readmePath, buildOperationalSurfaceReadme(entry), 'utf-8');
    }
  }

  const readmePath = join(workspaceDir, 'README.md');
  const expected = buildOperationalWorkspaceReadme();
  const readmeState = await inspectPath(readmePath);
  if (!readmeState) {
    await writeFile(readmePath, expected, 'utf-8');
  } else if (!readmeState.isFile() || await readFile(readmePath, 'utf-8') !== expected) {
    const error = new Error('operational workspace index drift detected');
    error.code = 'CREATIO_OS_WORKSPACE_INDEX_DRIFT';
    throw error;
  }

  const issues = await validateOperationalWorkspace(targetDir);
  if (issues.length > 0) throw workspaceDrift(issues);
}
