import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAgentInventory } from '../../src/agent-operations/catalog.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
test('source inventory keeps core declarations distinct from Studio instructions', async () => {
  const report = await buildAgentInventory({ root, mode: 'source' });
  const chief = report.entries.find(e => e.key === 'core:chief-orchestrator');
  assert.equal(chief.maturity, 'declared');
  const missing = report.entries.find(e => e.key === 'core:opportunity');
  assert.equal(missing.maturity, 'absent');
  assert.ok(missing.issues.includes('definition-missing'));
  const studio = report.entries.find(e => e.key === 'studio:brand-strategist');
  assert.equal(studio.maturity, 'instruction-ready');
  assert.equal(studio.evaluation, 'unverified');
  assert.equal(report.execution_authorized, false);
});

test('instance inventory cannot borrow source capabilities without installed records', async t => {
  const instance = await mkdtemp(join(tmpdir(), 'creatio-inventory-'));
  t.after(() => rm(instance, { recursive: true, force: true }));
  await assert.rejects(buildAgentInventory({ root: instance, mode: 'instance' }), /installed|instal|record|registro/i);
});

test('source inventory rejects symlink escapes before reading a registry', async t => {
  const fixture = await mkdtemp(join(tmpdir(), 'creatio-inventory-'));
  const outside = await mkdtemp(join(tmpdir(), 'creatio-outside-'));
  t.after(() => Promise.all([rm(fixture,{recursive:true,force:true}),rm(outside,{recursive:true,force:true})]));
  await mkdir(join(fixture, 'studio'));
  await writeFile(join(outside, 'MANIFEST.yaml'), 'manifest: {}');
  await symlink(join(outside, 'MANIFEST.yaml'), join(fixture, 'studio', 'MANIFEST.yaml'));
  await assert.rejects(buildAgentInventory({ root: fixture, mode:'source' }), /escape/i);
});

test('invalid inventory selection fails closed', async () => {
  await assert.rejects(buildAgentInventory({root, mode:'auto'}), /mode/);
});

async function minimalSource(t) {
  const dir=await mkdtemp(join(tmpdir(),'creatio-catalog-contract-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const files={
    'studio/MANIFEST.yaml':'manifest:\n  version: test\n  capability_families:\n    skills:\n      files: [sample/SKILL.md]\n    agents:\n      files: [sample.agent.yaml]\n',
    'studio/studio-intelligence/registry/agency-role-registry.yaml':'roles:\n  - {id: sample, class: production, maturity: agent-backed, agent_ref: studio/agents/sample.agent.yaml, required_capabilities: [sample]}\n',
    'studio/studio-intelligence/registry/agency-capability-registry.yaml':'capabilities:\n  - {id: sample, maturity: realized, skill_refs: [sample]}\n',
    'studio/agents/sample.agent.yaml':'agent:\n  id: sample\n  invokes_skills: [sample]\n',
    'studio/skills/sample/SKILL.md':'---\nid: sample\nrealizes_capability: sample\n---\n# Procedure\n',
    'resources/creatio-core/registries/agent-system-registry.yaml':'agent_entries: []\n',
  };
  for(const [path,value] of Object.entries(files)){await mkdir(join(dir,path,'..'),{recursive:true});await writeFile(join(dir,path),value);}
  return dir;
}
test('inventory detects duplicate role identities and mismatched skill realization',async t=>{
  const fixture=await minimalSource(t);
  assert.equal((await buildAgentInventory({root:fixture,mode:'source'})).entries[0].maturity,'instruction-ready');
  await writeFile(join(fixture,'studio/skills/sample/SKILL.md'),'---\nid: sample\nrealizes_capability: different\n---\nWrong capability\n');
  assert.equal((await buildAgentInventory({root:fixture,mode:'source'})).entries[0].maturity,'incomplete');
  await writeFile(join(fixture,'studio/studio-intelligence/registry/agency-role-registry.yaml'),'roles: [{id: duplicate}, {id: duplicate}]\n');
  await assert.rejects(buildAgentInventory({root:fixture,mode:'source'}),/duplicate/);
});

test('undeclared manifest agents and explicitly declared roles cannot appear ready',async t=>{
  const fixture=await minimalSource(t);
  await writeFile(join(fixture,'studio/MANIFEST.yaml'),'manifest:\n  version: test\n  capability_families:\n    skills:\n      files: [sample/SKILL.md]\n');
  assert.equal((await buildAgentInventory({root:fixture,mode:'source'})).entries[0].maturity,'incomplete');
  await writeFile(join(fixture,'studio/studio-intelligence/registry/agency-role-registry.yaml'),'roles:\n  - {id: sample, class: production, maturity: declared, agent_ref: studio/agents/sample.agent.yaml, required_capabilities: [sample]}\n');
  assert.equal((await buildAgentInventory({root:fixture,mode:'source'})).entries[0].maturity,'declared');
});

test('every invoked skill must exist and have a valid contract even outside required capabilities',async t=>{
  const fixture=await minimalSource(t);
  await writeFile(join(fixture,'studio/MANIFEST.yaml'),'manifest:\n  version: test\n  capability_families:\n    skills:\n      files: [sample/SKILL.md, extra/SKILL.md]\n    agents:\n      files: [sample.agent.yaml]\n');
  await writeFile(join(fixture,'studio/agents/sample.agent.yaml'),'agent:\n  id: sample\n  invokes_skills: [sample, extra]\n');
  assert.equal((await buildAgentInventory({root:fixture,mode:'source'})).entries[0].maturity,'incomplete');
  await mkdir(join(fixture,'studio/skills/extra'));
  await writeFile(join(fixture,'studio/skills/extra/SKILL.md'),'---\nid: extra\nrealizes_capability: wrong\n---\nInvalid realization\n');
  assert.equal((await buildAgentInventory({root:fixture,mode:'source'})).entries[0].maturity,'incomplete');
});
