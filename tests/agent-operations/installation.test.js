import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,readFile,cp,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runInit } from '../../src/commands/init.js';
import { buildAgentInventory } from '../../src/agent-operations/catalog.js';
import { buildOperationalPreflight } from '../../src/agent-operations/preflight.js';
import { upgradeManagedStudio } from '../../src/lib/studioUpgrader.js';
import { compileWorkPlan } from '../../src/agent-operations/planner.js';

const sourceRoot=fileURLToPath(new URL('../../',import.meta.url));
async function temporary(t,prefix){const dir=await mkdtemp(join(tmpdir(),prefix));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
async function init(instance,studioSource=join(sourceRoot,'studio')) {
  return runInit(instance,{
    installerVersion:'0.2.0',templatesDir:join(sourceRoot,'studio','context-templates'),
    skillsSourceDir:join(sourceRoot,'resources','skills'),managedResourcesDir:join(sourceRoot,'resources'),studioSourceDir:studioSource,
    wizard:async()=>({name:'Fixture',brand:'Fixture',industry:'Services',website:'',social:{}}),
    openSquadRun:async()=>{await mkdir(join(instance,'.claude','skills','opensquad'),{recursive:true});await writeFile(join(instance,'.claude','skills','opensquad','SKILL.md'),'---\nname: opensquad\n---\n# OpenSquad\n');return {success:true,exitCode:0};},
    openSquadValidate:async()=>({valid:true,version:'0.1.15'}),logger:{log(){},error(){}},
  });
}

test('fresh installation distributes specialists and compiles a bounded plan from the installed snapshot',async t=>{
  const instance=await temporary(t,'creatio-agents-fresh-');
  assert.equal((await init(instance)).status,'ready');
  const catalog=await buildAgentInventory({root:instance,mode:'instance'});
  const agent=catalog.entries.find(e=>e.id === 'systems-architect');
  assert.equal(agent?.maturity,'instruction-ready');
  assert.equal(catalog.entries.some(e=>e.layer === 'core'),false);
  const plan=compileWorkPlan({inventory:catalog,request:{client_id:'fixture',work_id:'trial',objective:'Design a bounded workflow',
    limits:{max_parallel:1,max_tasks:1,max_context_bytes:1000,max_output_tokens:500},tasks:[{
      id:'design',objective:'Specify dependencies',capabilities:['system-design'],kind:'analysis',depends_on:[],acceptance:['Dependencies explicit'],context_refs:[],writes:[],
    }]}});
  assert.ok(plan.tasks[0].agents.every(key=>catalog.entries.find(e=>e.key === key).capabilities.includes('system-design')));
  assert.equal((await buildOperationalPreflight({instanceRoot:instance,sourceRoot})).status,'local-installation-verified');
});

test('upgrade changes managed version and preserves client content; installed drift is rejected',async t=>{
  const instance=await temporary(t,'creatio-agents-upgrade-');
  const oldSource=await temporary(t,'creatio-agents-old-source-');
  await cp(join(sourceRoot,'studio'),oldSource,{recursive:true});
  const manifest=await readFile(join(oldSource,'MANIFEST.yaml'),'utf8');
  await writeFile(join(oldSource,'MANIFEST.yaml'),manifest.replace(/version: "[^"]+"/,'version: "0.0.1-evolution-fixture"'));
  // An explicitly incomplete older fixture proves no borrowing from new source.
  await rm(join(oldSource,'agents','systems-architect.agent.yaml'),{force:true});
  assert.equal((await init(instance,oldSource)).status,'ready');
  const before=await buildAgentInventory({root:instance,mode:'instance'});
  assert.equal(before.entries.find(e=>e.id === 'systems-architect')?.maturity,'absent');
  const owned=join(instance,'domain','assets','owned.txt');await writeFile(owned,'preserve');
  await upgradeManagedStudio({instanceRoot:instance,sourceRoot:join(sourceRoot,'studio')});
  assert.equal(await readFile(owned,'utf8'),'preserve');
  const after=await buildAgentInventory({root:instance,mode:'instance'});
  assert.equal(after.entries.find(e=>e.id === 'systems-architect')?.maturity,'instruction-ready');
  await writeFile(join(instance,'managed','studio','studio','agents','systems-architect.agent.yaml'),'tampered');
  await assert.rejects(buildAgentInventory({root:instance,mode:'instance'}),/integrity/);
});
