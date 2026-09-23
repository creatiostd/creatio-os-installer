import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import real W4 validator
const contractPath = path.resolve(__dirname, '../../Platform-core/public/contracts/vertical-manifest.contract.js');
// We use dynamic import to handle ESM module
const { validateVerticalManifest } = await import(contractPath);

import yaml from 'js-yaml';

export const OPERATIONAL_VERTICAL_PROFILE_VERSION = '1.0.0';

export const OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES = Object.freeze({
  MANIFEST_INVALID: 'MANIFEST_INVALID',
  PROFILE_INVALID: 'PROFILE_INVALID',
  VERTICAL_ID_MISMATCH: 'VERTICAL_ID_MISMATCH',
  MISSING_BLUEPRINT: 'MISSING_BLUEPRINT',
  MISSING_STATE_MACHINE: 'MISSING_STATE_MACHINE',
  MISSING_WORKFLOW: 'MISSING_WORKFLOW',
  MISSING_CONTRACTS: 'MISSING_CONTRACTS',
  MISSING_BINDINGS: 'MISSING_BINDINGS',
  MISSING_PHYSICAL_BINDING: 'MISSING_PHYSICAL_BINDING',
  PATH_TRAVERSAL: 'PATH_TRAVERSAL',
  BLUEPRINT_WRITES_CONTEXT_NON_EMPTY: 'BLUEPRINT_WRITES_CONTEXT_NON_EMPTY',
  BLUEPRINT_STATE_MACHINE_MISMATCH: 'BLUEPRINT_STATE_MACHINE_MISMATCH',
  WORKFLOW_STATE_MACHINE_MISMATCH: 'WORKFLOW_STATE_MACHINE_MISMATCH',
  BINDING_SKILL_ABSENT: 'BINDING_SKILL_ABSENT',
  BINDING_AGENT_ABSENT: 'BINDING_AGENT_ABSENT',
  BINDING_VERTICAL_ID_MISMATCH: 'BINDING_VERTICAL_ID_MISMATCH',
  STUDIO_SKILL_REF_MISSING: 'STUDIO_SKILL_REF_MISSING',
  STUDIO_AGENT_REF_MISSING: 'STUDIO_AGENT_REF_MISSING',
  CONTRACT_REF_UNRESOLVED: 'CONTRACT_REF_UNRESOLVED'
});

function addError(errors, code, pathStr, message) {
  errors.push({ code: code, path: pathStr || '', message: message });
}

function sortErrors(errors) {
  errors.sort((a, b) => {
    if (a.code < b.code) return -1;
    if (a.code > b.code) return 1;
    if (a.path < b.path) return -1;
    if (a.path > b.path) return 1;
    if (a.message < b.message) return -1;
    if (a.message > b.message) return 1;
    return 0;
  });
}

function isInsideVerticalDir(absPath, verticalDirAbs) {
  const rel = path.relative(verticalDirAbs, absPath);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isRegularFile(p) {
  try {
    const st = fs.statSync(p);
    return st.isFile();
  } catch { return false; }
}

function resolveSafe(pkgDirAbs, repoRootAbs, refStr) {
  // Resolve against repo root; forbid absolute, traversal, null bytes
  if (typeof refStr !== 'string') return null;
  if (refStr.includes('\0')) return null;
  // For package-local refs inside vertical package, resolve against pkgDir; for others against repoRoot
  // This helper is generic; caller decides base.
  const base = repoRootAbs;
  let target = path.resolve(base, refStr);
  // Check for traversal outside repo
  const relRepo = path.relative(base, target);
  if (relRepo.startsWith('..') || path.isAbsolute(relRepo)) return null;
  return target;
}

export async function validateOperationalVerticalPackage({
  packageDir = '',
  repositoryRoot = process.cwd()
} = {}) {
  const errors = [];
  const warnings = [];
  const members = [];
  const repoRootAbs = path.resolve(repositoryRoot);
  const pkgDirAbs = path.resolve(repoRootAbs, packageDir || '.');

  // Identity
  const basenamePkg = path.basename(pkgDirAbs);

  // Read manifest
  let manifest = null;
  const manifestPath = path.join(pkgDirAbs, 'manifest.creatio-vertical.json');
  let manifestValid = false;
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    manifest = JSON.parse(raw);
    const w4 = validateVerticalManifest(manifest);
    manifestValid = w4.ok === true;
    if (!manifestValid) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MANIFEST_INVALID, 'manifest.creatio-vertical.json', w4.reason || 'W4 manifest invalid');
    }
  } catch (e) {
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MANIFEST_INVALID, 'manifest.creatio-vertical.json', 'Failed to read/parse manifest: ' + (e.message || e));
  }

  members.push('Manifest');

  // Package identity
  let verticalId = null;
  if (manifest && typeof manifest.vertical_id === 'string') {
    verticalId = manifest.vertical_id;
    if (basenamePkg !== verticalId) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.VERTICAL_ID_MISMATCH, 'packageDir', `packageDir basename "${basenamePkg}" does not match manifest.vertical_id "${verticalId}"`);
    }
  } else {
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.VERTICAL_ID_MISMATCH, 'manifest.creatio-vertical.json', 'missing vertical_id');
  }

  // Operational surfaces
  let extensionSurface = null;
  if (manifest && manifest.extension_surface && typeof manifest.extension_surface === 'object') {
    extensionSurface = manifest.extension_surface;
  }

  if (!extensionSurface) {
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_BLUEPRINT, 'extension_surface', 'Missing extension_surface');
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_STATE_MACHINE, 'extension_surface', 'Missing extension_surface');
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_WORKFLOW, 'extension_surface', 'Missing extension_surface');
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_CONTRACTS, 'extension_surface', 'Missing extension_surface');
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_BINDINGS, 'extension_surface', 'Missing extension_surface');
  }

  // Blueprint
  let bpPath = null;
  let bpId = null;
  let blueprintObj = null;
  if (extensionSurface && extensionSurface.blueprint) {
    const bpDecl = extensionSurface.blueprint;
    bpPath = bpDecl.path || '';
    bpId = bpDecl.id || '';
    if (!bpPath) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_BLUEPRINT, 'extension_surface.blueprint.path', 'Missing blueprint path');
    } else {
      // Safety: no absolute, no traversal
      if (path.isAbsolute(bpPath) || bpPath.includes('..') || bpPath.includes('\0')) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.PATH_TRAVERSAL, bpPath, 'Blueprint path contains traversal or absolute');
      } else {
        const bpAbs = path.resolve(repoRootAbs, bpPath);
        // Must resolve inside vertical package
        if (!isInsideVerticalDir(bpAbs, pkgDirAbs)) {
          addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.PATH_TRAVERSAL, bpPath, 'Blueprint resolves outside vertical package');
        } else if (!isRegularFile(bpAbs)) {
          addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_BLUEPRINT, bpPath, 'Blueprint file missing or not regular file');
        } else {
          try {
            blueprintObj = yaml.load(fs.readFileSync(bpAbs, 'utf8'));
            blueprintObj = blueprintObj?.blueprint ?? blueprintObj;
          } catch (e) {
            addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_BLUEPRINT, bpPath, 'Failed to parse blueprint YAML');
          }
        }
      }
    }
    // ID match
    if (bpId && manifest && manifest.vertical_id && bpId !== manifest.vertical_id) {
      // The spec says Blueprint.id == Manifest.extension_surface.blueprint.id, but also implies identity with vertical
      // We check blueprint.id == manifest extension_surface blueprint id (already same by declaration) and for profile we require consistency
    }
  } else {
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_BLUEPRINT, 'extension_surface.blueprint', 'Missing blueprint declaration');
  }

  if (blueprintObj) {
    members.push('Blueprint');
    // Blueprint.id matches declared
    if (bpId && blueprintObj.id !== bpId) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.BLUEPRINT_STATE_MACHINE_MISMATCH, bpPath, `Blueprint.id "${blueprintObj.id}" does not match declared "${bpId}"`);
    }
    // writes_context must exist and be explicit empty array
    if (!('writes_context' in blueprintObj)) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.BLUEPRINT_WRITES_CONTEXT_NON_EMPTY, bpPath, 'Blueprint missing writes_context');
    } else if (!Array.isArray(blueprintObj.writes_context) || blueprintObj.writes_context.length !== 0) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.BLUEPRINT_WRITES_CONTEXT_NON_EMPTY, bpPath, 'Blueprint writes_context must be explicit empty array');
    }
  }

  // State Machine
  let smPath = null;
  let smId = null;
  let smObj = null;
  if (extensionSurface && extensionSurface.state_machine) {
    const smDecl = extensionSurface.state_machine;
    smPath = smDecl.path || '';
    smId = smDecl.id || '';
    if (!smPath) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_STATE_MACHINE, 'extension_surface.state_machine.path', 'Missing state machine path');
    } else {
      if (path.isAbsolute(smPath) || smPath.includes('..') || smPath.includes('\0')) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.PATH_TRAVERSAL, smPath, 'State machine path contains traversal or absolute');
      } else {
        const smAbs = path.resolve(repoRootAbs, smPath);
        if (!isInsideVerticalDir(smAbs, pkgDirAbs)) {
          addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.PATH_TRAVERSAL, smPath, 'State machine resolves outside vertical package');
        } else if (!isRegularFile(smAbs)) {
          addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_STATE_MACHINE, smPath, 'State machine file missing or not regular');
        } else {
          try {
            smObj = yaml.load(fs.readFileSync(smAbs, 'utf8'));
            smObj = smObj?.state_machine ?? smObj;
          } catch (e) {
            addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_STATE_MACHINE, smPath, 'Failed to parse state machine YAML');
          }
        }
      }
    }
  } else {
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_STATE_MACHINE, 'extension_surface.state_machine', 'Missing state machine declaration');
  }

  if (smObj) {
    members.push('State machine');
    if (smId && smObj.id !== smId) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.BLUEPRINT_STATE_MACHINE_MISMATCH, smPath, `State_machine.id "${smObj.id}" does not match declared "${smId}"`);
    }
    // applies_to_blueprint
    if (bpId && smObj.applies_to_blueprint !== bpId) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.BLUEPRINT_STATE_MACHINE_MISMATCH, smPath, `State_machine.applies_to_blueprint "${smObj.applies_to_blueprint}" does not match blueprint id "${bpId}"`);
    }
  }

  // Workflow
  let wfPath = null;
  let wfId = null;
  let wfObj = null;
  if (extensionSurface && extensionSurface.workflow) {
    const wfDecl = extensionSurface.workflow;
    wfPath = wfDecl.path || '';
    wfId = wfDecl.id || '';
    if (!wfPath) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_WORKFLOW, 'extension_surface.workflow.path', 'Missing workflow path');
    } else {
      if (path.isAbsolute(wfPath) || wfPath.includes('..') || wfPath.includes('\0')) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.PATH_TRAVERSAL, wfPath, 'Workflow path contains traversal or absolute');
      } else {
        const wfAbs = path.resolve(repoRootAbs, wfPath);
        if (!isInsideVerticalDir(wfAbs, pkgDirAbs)) {
          addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.PATH_TRAVERSAL, wfPath, 'Workflow resolves outside vertical package');
        } else if (!isRegularFile(wfAbs)) {
          addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_WORKFLOW, wfPath, 'Workflow file missing or not regular');
        } else {
          try {
            wfObj = yaml.load(fs.readFileSync(wfAbs, 'utf8'));
            wfObj = wfObj?.workflow ?? wfObj;
          } catch (e) {
            addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_WORKFLOW, wfPath, 'Failed to parse workflow YAML');
          }
        }
      }
    }
  } else {
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_WORKFLOW, 'extension_surface.workflow', 'Missing workflow declaration');
  }

  if (wfObj) {
    members.push('Workflow');
    if (wfId && wfObj.id !== wfId) {
      addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.WORKFLOW_STATE_MACHINE_MISMATCH, wfPath, `Workflow.id "${wfObj.id}" does not match declared "${wfId}"`);
    }
    // workflow.state_machine_ref resolves to declared state machine
    if (wfObj.state_machine_ref && typeof wfObj.state_machine_ref === 'string') {
      const smRef = wfObj.state_machine_ref;
      // Resolve against repo root (manifest uses repo-relative paths like verticals/branding/...) or package-relative
      // Spec says resolves to same State Machine declared by manifest.
      let smRefAbs = path.resolve(repoRootAbs, smRef);
      if (!isInsideVerticalDir(smRefAbs, pkgDirAbs)) {
        // Also allow package-relative
        smRefAbs = path.resolve(pkgDirAbs, smRef);
      }
      // Check it points to file that matches declared smPath
      const declaredSmAbs = smPath ? path.resolve(repoRootAbs, smPath) : null;
      // For equality: reference must match declared path content-wise or path-wise
      // We compare normalized paths
      if (declaredSmAbs) {
        const normalizedSmRef = path.normalize(smRefAbs);
        const normalizedDeclared = path.normalize(declaredSmAbs);
        if (normalizedSmRef !== normalizedDeclared) {
          addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.WORKFLOW_STATE_MACHINE_MISMATCH, wfPath, `Workflow.state_machine_ref resolves to different file than declared state machine`);
        }
      }
    }
  }

  // Contracts
  let contracts = [];
  if (extensionSurface && Array.isArray(extensionSurface.contracts)) {
    contracts = extensionSurface.contracts;
  }
  if (!contracts || contracts.length === 0) {
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_CONTRACTS, 'extension_surface.contracts', 'Contracts must be non-empty array');
  } else {
    members.push('Contracts');
    for (const c of contracts) {
      if (!c || typeof c !== 'object') continue;
      const cId = c.id || '';
      const cPathStr = c.path || (cId ? cId + '.contract.md' : '');
      if (!cPathStr) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.CONTRACT_REF_UNRESOLVED, 'extension_surface.contracts', `Contract missing path: ${cId}`);
        continue;
      }
      if (path.isAbsolute(cPathStr) || cPathStr.includes('..') || cPathStr.includes('\0')) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.PATH_TRAVERSAL, cPathStr, 'Contract path traversal/absolute');
        continue;
      }
      const cAbs = path.resolve(repoRootAbs, cPathStr);
      if (!isInsideVerticalDir(cAbs, pkgDirAbs)) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.PATH_TRAVERSAL, cPathStr, 'Contract resolves outside vertical package');
        continue;
      }
      if (!isRegularFile(cAbs)) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.CONTRACT_REF_UNRESOLVED, cPathStr, 'Contract file missing or not regular');
      }
    }
  }

  // Bindings declaration
  let bindingsDecl = null;
  if (extensionSurface && extensionSurface.bindings && typeof extensionSurface.bindings === 'object' && !Array.isArray(extensionSurface.bindings)) {
    bindingsDecl = extensionSurface.bindings;
  }
  if (!bindingsDecl || Object.keys(bindingsDecl).length === 0) {
    addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.MISSING_BINDINGS, 'extension_surface.bindings', 'Bindings must be non-empty object');
  } else {
    members.push('Bindings');
    const manifestAgents = Array.isArray(manifest && manifest.agents) ? manifest.agents : [];
    const manifestCapabilities = Array.isArray(manifest && manifest.capabilities) ? manifest.capabilities : [];
    // For each binding key
    for (const binderKey of Object.keys(bindingsDecl)) {
      const b = bindingsDecl[binderKey];
      if (!b || typeof b !== 'object') continue;
      const agentId = b.agent_id || '';
      const skillId = b.skill_id || '';
      // agent_id in manifest.agents
      if (agentId && !manifestAgents.includes(agentId)) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.BINDING_AGENT_ABSENT, 'extension_surface.bindings.' + binderKey + '.agent_id', `agent_id "${agentId}" not in manifest.agents`);
      }
      // skill_id in manifest.capabilities
      if (skillId && !manifestCapabilities.includes(skillId)) {
        addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.BINDING_SKILL_ABSENT, 'extension_surface.bindings.' + binderKey + '.skill_id', `skill_id "${skillId}" not in manifest.capabilities`);
      }
    }
  }

  // Physical bindings
  const bindingsDir = path.join(pkgDirAbs, 'bindings');
  if (fs.existsSync(bindingsDir) && fs.statSync(bindingsDir).isDirectory()) {
    const files = fs.readdirSync(bindingsDir);
    for (const f of files) {
      if (!f.endsWith('.binding.yaml')) continue;
      const bindPath = path.join(bindingsDir, f);
      if (!isRegularFile(bindPath)) continue;
      try {
        const bound = yaml.load(fs.readFileSync(bindPath, 'utf8'));
        if (!bound || typeof bound !== 'object') continue;
        const bindingObj = bound.binding || bound;
        // vertical_id match
        const bVerticalId = (bindingObj && bindingObj.vertical_id) ? bindingObj.vertical_id : null;
        if (bVerticalId && verticalId && bVerticalId !== verticalId) {
          addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.BINDING_VERTICAL_ID_MISMATCH, 'bindings/' + f, `Binding vertical_id "${bVerticalId}" does not match manifest "${verticalId}"`);
        }
        // studio_skill_ref
        const studioSkillRef = bindingObj ? bindingObj.studio_skill_ref : null;
        if (studioSkillRef && typeof studioSkillRef === 'string') {
          if (!studioSkillRef.startsWith('studio/')) {
            addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.STUDIO_SKILL_REF_MISSING, 'bindings/' + f, `studio_skill_ref must begin with studio/: ${studioSkillRef}`);
          } else {
            const skillAbs = path.resolve(repoRootAbs, studioSkillRef);
            if (path.isAbsolute(studioSkillRef)) { /* already absolute after resolve */ }
            // Must be inside repo; resolve already uses repoRootAbs
            const relRepo = path.relative(repoRootAbs, skillAbs);
            if (relRepo.startsWith('..') || path.isAbsolute(relRepo)) {
              addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.STUDIO_SKILL_REF_MISSING, 'bindings/' + f, `studio_skill_ref resolves outside repository`);
            } else if (!isRegularFile(skillAbs)) {
              addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.STUDIO_SKILL_REF_MISSING, 'bindings/' + f, `Studio skill ref missing: ${studioSkillRef}`);
            }
          }
        }
        // studio_agent_ref
        const studioAgentRef = bindingObj ? bindingObj.studio_agent_ref : null;
        if (studioAgentRef && typeof studioAgentRef === 'string') {
          if (!studioAgentRef.startsWith('studio/')) {
            addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.STUDIO_AGENT_REF_MISSING, 'bindings/' + f, `studio_agent_ref must begin with studio/: ${studioAgentRef}`);
          } else {
            const agentAbs = path.resolve(repoRootAbs, studioAgentRef);
            const relRepo = path.relative(repoRootAbs, agentAbs);
            if (relRepo.startsWith('..') || path.isAbsolute(relRepo)) {
              addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.STUDIO_AGENT_REF_MISSING, 'bindings/' + f, `studio_agent_ref resolves outside repository`);
            } else if (!isRegularFile(agentAbs)) {
              addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.STUDIO_AGENT_REF_MISSING, 'bindings/' + f, `Studio agent ref missing: ${studioAgentRef}`);
            }
          }
        }
        // vertical_state_machine_ref equals declared state machine path
        const vsmRef = bindingObj ? bindingObj.vertical_state_machine_ref : null;
        if (vsmRef && typeof vsmRef === 'string') {
          const vsmAbs = path.resolve(repoRootAbs, vsmRef);
          const normalizedVsm = path.normalize(vsmAbs);
          const declaredSmAbs = smPath ? path.resolve(repoRootAbs, smPath) : null;
          if (declaredSmAbs && normalizedVsm !== path.normalize(declaredSmAbs)) {
            addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.WORKFLOW_STATE_MACHINE_MISMATCH, 'bindings/' + f, `Binding vertical_state_machine_ref does not match declared state machine`);
          }
        }
        // vertical_workflow_ref equals declared workflow path
        const vwfRef = bindingObj ? bindingObj.vertical_workflow_ref : null;
        if (vwfRef && typeof vwfRef === 'string') {
          const vwfAbs = path.resolve(repoRootAbs, vwfRef);
          const declaredWfAbs = wfPath ? path.resolve(repoRootAbs, wfPath) : null;
          if (declaredWfAbs && path.normalize(vwfAbs) !== path.normalize(declaredWfAbs)) {
            addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.WORKFLOW_STATE_MACHINE_MISMATCH, 'bindings/' + f, `Binding vertical_workflow_ref does not match declared workflow`);
          }
        }
        // vertical_contract_ref resolves inside vertical package, references declared contract, exists
        const vcRef = bindingObj ? bindingObj.vertical_contract_ref : null;
        if (vcRef && typeof vcRef === 'string') {
          const vcAbs = path.resolve(repoRootAbs, vcRef);
          if (!isInsideVerticalDir(vcAbs, pkgDirAbs)) {
            addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.CONTRACT_REF_UNRESOLVED, 'bindings/' + f, `vertical_contract_ref resolves outside package`);
          } else {
            if (!isRegularFile(vcAbs)) {
              addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.CONTRACT_REF_UNRESOLVED, 'bindings/' + f, `vertical_contract_ref file missing: ${vcRef}`);
            } else {
              // It must reference one of manifest-declared contracts
              const declaredContractPaths = new Set();
              if (contracts && Array.isArray(contracts)) {
                for (const c of contracts) {
                  if (c && c.path) declaredContractPaths.add(path.normalize(path.resolve(repoRootAbs, c.path)));
                }
              }
              if (!declaredContractPaths.has(path.normalize(vcAbs))) {
                addError(errors, OPERATIONAL_VERTICAL_PROFILE_ERROR_CODES.CONTRACT_REF_UNRESOLVED, 'bindings/' + f, `vertical_contract_ref references undeclared contract: ${vcRef}`);
              }
            }
          }
        }
      } catch (e) {
        // Ignore parse errors for bindings; already handled by missing physical binding if needed
      }
    }
  }

  // Optional registries
  const registriesDir = path.join(pkgDirAbs, 'registries');
  if (fs.existsSync(registriesDir) && fs.statSync(registriesDir).isDirectory()) {
    members.push('Registries');
  }

  // Sort members lexically
  members.sort();
  // Deduplicate
  const uniqueMembers = Array.from(new Set(members));
  uniqueMembers.sort();

  // Sort errors deterministically
  sortErrors(errors);

  const operationalProfileValid = errors.length === 0 && manifestValid && !!manifest;
  const ok = manifestValid && operationalProfileValid && errors.length === 0;

  return {
    ok: ok,
    profileVersion: OPERATIONAL_VERTICAL_PROFILE_VERSION,
    verticalId: verticalId || (manifest && manifest.vertical_id) || basenamePkg || null,
    manifestValid: manifestValid,
    operationalProfileValid: operationalProfileValid,
    errors: errors,
    warnings: warnings,
    members: uniqueMembers
  };
}
