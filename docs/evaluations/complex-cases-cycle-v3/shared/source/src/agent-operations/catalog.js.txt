// Read-only projection. Instruction presence is not execution or calibration.
import { basename, resolve } from 'node:path';
import yaml from 'js-yaml';
import { readStudioInstallRecord } from '../lib/studioInstaller.js';
import { buildStudioIntegrityReport } from '../lib/studioIntegrity.js';
import { deepFreeze, digest, readContained, uniqueBy } from './shared.js';

async function document(root, path, optional = false) {
  const bytes = await readContained(root, path, { optional });
  return bytes ? yaml.load(bytes.toString('utf8')) : null;
}

export async function buildAgentInventory({ root, mode = 'instance' } = {}) {
  if (!['source', 'instance'].includes(mode)) throw new Error('mode must be source or instance');
  if (typeof root !== 'string' || !root.trim()) throw new Error('selected root is required');
  const selectedRoot = resolve(root);
  const studioPrefix = mode === 'source' ? 'studio' : 'managed/studio/studio';
  // Resolve through the selected root before trusting any installed content.
  const manifest = await document(selectedRoot, `${studioPrefix}/MANIFEST.yaml`, true);
  if (!manifest?.manifest) throw new Error('Studio manifest/installed record is missing');
  if (mode === 'instance') {
    const record = await readStudioInstallRecord({ instanceRoot: selectedRoot });
    if (!record) throw new Error('installed Studio record missing');
    const integrity = await buildStudioIntegrityReport({ instanceRoot: selectedRoot });
    if (!integrity.ok) throw new Error('installed Studio integrity failed');
  }
  const registryPrefix = `${studioPrefix}/studio-intelligence/registry`;
  const roles = await document(selectedRoot, `${registryPrefix}/agency-role-registry.yaml`);
  const capabilities = await document(selectedRoot, `${registryPrefix}/agency-capability-registry.yaml`);
  if (!Array.isArray(roles?.roles) || !Array.isArray(capabilities?.capabilities)) throw new Error('invalid Studio registries');
  uniqueBy(roles.roles, 'id', 'role');
  uniqueBy(capabilities.capabilities, 'id', 'capability');
  const declaredSkills = new Set(manifest.manifest.capability_families?.skills?.files ?? []);
  const declaredAgents = new Set(manifest.manifest.capability_families?.agents?.files ?? []);
  const inspectSkill = async (id, capabilityId) => {
    const issues = [];
    if (!declaredSkills.has(`${id}/SKILL.md`)) issues.push(`skill-not-packaged:${id}`);
    const bytes = await readContained(selectedRoot, `${studioPrefix}/skills/${id}/SKILL.md`, { optional: true });
    if (!bytes) issues.push(`skill-missing:${id}`);
    else {
      const frontmatter = bytes.toString('utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
      const skill = frontmatter ? yaml.load(frontmatter[1]) : null;
      // Legacy procedure IDs may equal the directory; explicit newer contracts
      // name the capability independently of the procedure's own ID.
      const realized = skill?.realizes_capability ?? (skill?.id === id ? capabilityId : null);
      if (!skill?.id || realized !== capabilityId) issues.push(`skill-contract-mismatch:${id}`);
    }
    return issues;
  };
  const skillStates = new Map();
  for (const capability of capabilities.capabilities) {
    const issues = [];
    const refs = capability.skill_refs ?? [];
    if (!refs.length) issues.push('skill-missing');
    for (const id of refs) {
      issues.push(...await inspectSkill(id, capability.id));
    }
    skillStates.set(capability.id, { refs, issues, realized: capability.maturity === 'realized' });
  }
  const entries = [];
  for (const role of roles.roles) {
    const issues = [];
    const ref = role.agent_ref;
    let path = ref;
    if (ref?.startsWith('studio/agents/') && !declaredAgents.has(ref.slice('studio/agents/'.length))) issues.push('agent-not-packaged');
    // Installed Studio never resolves core/source paths against the installer.
    if (ref?.startsWith('studio/')) path = `${studioPrefix}/${ref.slice(7)}`;
    else if (mode === 'instance') path = null;
    const definition = path ? await document(selectedRoot, path, true) : null;
    if (!definition) issues.push(mode === 'instance' && ref && !ref.startsWith('studio/') ? 'core-definition-not-in-snapshot' : 'definition-missing');
    else {
      const id=definition.agent?.id ?? definition.agent_id;
      if (id !== basename(ref,'.agent.yaml')) issues.push('definition-identity-mismatch');
      for(const skill of definition.agent?.invokes_skills ?? []) {
        const mapped = capabilities.capabilities.filter(cap => cap.skill_refs?.includes(skill));
        for (const capabilityId of mapped.length ? mapped.map(cap => cap.id) : [skill]) {
          issues.push(...await inspectSkill(skill, capabilityId));
        }
      }
    }
    const skills = [...(definition?.agent?.invokes_skills ?? [])];
    for (const id of role.required_capabilities ?? []) {
      const state = skillStates.get(id);
      if (!state) issues.push(`unknown-capability:${id}`);
      else {
        skills.push(...state.refs);
        issues.push(...state.issues);
        if (!state.realized) issues.push(`capability-declared:${id}`);
      }
    }
    const declared = definition?.status === 'declared-not-implemented' || role.maturity !== 'agent-backed';
    entries.push({ key: `studio:${role.id}`, id: role.id, layer: 'studio', class: role.class,
      capabilities: role.required_capabilities ?? [], skills: [...new Set(skills)],
      definition_ref: ref, maturity: !definition ? 'absent' : declared ? 'declared' : issues.length ? 'incomplete' : 'instruction-ready',
      evaluation: 'unverified', issues: [...new Set(issues)], human_decisions: role.must_not_decide ?? [] });
  }
  if (mode === 'source') {
    const core = await document(selectedRoot, 'resources/creatio-core/registries/agent-system-registry.yaml');
    const agents = (core.agent_entries ?? []).filter(e => e.agent_id);
    uniqueBy(agents, 'agent_id', 'core agent');
    for (const agent of agents) {
      const definition = await document(selectedRoot, agent.registry_path, true);
      entries.push({ key: `core:${agent.agent_id}`, id: agent.agent_id, layer: 'core',
        capabilities: agent.capabilities ?? [], skills: [], definition_ref: agent.registry_path,
        maturity: definition ? 'declared' : 'absent', evaluation: 'unverified',
        issues: definition ? ['domain-execution-not-verified'] : ['definition-missing'], human_decisions: [] });
    }
  }
  entries.sort((a,b) => a.key.localeCompare(b.key));
  return deepFreeze({ schema_version: 1, mode, selected_root: selectedRoot,
    studio_version: manifest.manifest.version, entries,
    fingerprint: digest(JSON.stringify(entries)), execution_authorized: false,
    limitations: ['instruction-ready is not calibrated or production-active', 'source and installed catalogs are distinct'] });
}
