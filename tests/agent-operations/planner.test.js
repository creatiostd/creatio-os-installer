import test from 'node:test';
import assert from 'node:assert/strict';
import { compileWorkPlan, prepareWorkPlan } from '../../src/agent-operations/planner.js';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const inventory = { fingerprint:'source-hash', entries:[
  {key:'studio:author',id:'author',class:'production',maturity:'instruction-ready',capabilities:['write','research'],skills:['write']},
  {key:'studio:reviewer',id:'reviewer',class:'assurance',maturity:'instruction-ready',capabilities:['review'],skills:['review']},
  {key:'core:ghost',id:'ghost',maturity:'declared',capabilities:['unimplemented'],skills:[]},
]};
const task=(id, extra={})=>({id,objective:'Produce evidence',capabilities:['write'],depends_on:[],acceptance:['Evidence linked'],context_refs:[],writes:[],kind:'creation',...extra});
const request=(tasks)=>({client_id:'client-a',work_id:'work-a',objective:'Bounded delivery',limits:{max_parallel:2,max_tasks:8,max_context_bytes:100,max_output_tokens:1000},tasks});
test('planner composes only needed agents, preserving dependencies and independent assurance',()=>{
  const plan=compileWorkPlan({inventory,request:request([task('a'),task('b'),task('review',{kind:'assurance',capabilities:['review'],depends_on:['a','b'],reviews:['a','b']})])});
  assert.deepEqual(plan.waves,[['a','b'],['review']]);
  assert.deepEqual(plan.tasks[0].agents,['studio:author']);
  assert.equal(plan.execution_authorized,false);
  assert.equal(plan.tasks[2].delegation.client_id,'client-a');
  assert.ok(Object.isFrozen(plan.tasks));
});
test('planner serializes intersecting writes and observes parallel limit',()=>{
  const plan=compileWorkPlan({inventory,request:request([task('a',{writes:['draft']}),task('b',{writes:['draft/file.md']}),task('c')])});
  assert.deepEqual(plan.waves,[['a','c'],['b']]);
});
test('planner rejects cycles, unknown dependencies, unimplemented capability and empty objective',()=>{
  for(const tasks of [[task('a',{depends_on:['b']}),task('b',{depends_on:['a']})],[task('a',{depends_on:['missing']})],[task('a',{capabilities:['unimplemented']})],[task('a',{objective:''})]]){
    assert.throws(()=>compileWorkPlan({inventory,request:request(tasks)}));
  }
});
test('planner rejects cross-client context, traversal and excess context budget',()=>{
  const ref={path:'evidence/source.md',client_id:'client-a',work_id:'work-a',bytes:10};
  for(const context of [[{...ref,client_id:'other'}],[{...ref,path:'../secret'}],[{...ref,bytes:101}]]){
    assert.throws(()=>compileWorkPlan({inventory,request:request([task('a',{context_refs:context})])}));
  }
});
test('assurance cannot review its own output or omit the dependency on reviewed work',()=>{
  const self=task('a',{kind:'assurance',capabilities:['review'],reviews:['a']});
  assert.throws(()=>compileWorkPlan({inventory,request:request([self])}));
  assert.throws(()=>compileWorkPlan({inventory,request:request([task('a'),task('r',{kind:'assurance',capabilities:['review'],reviews:['a']})])}));
});
test('planner rejects impossible and non-finite limits',()=>{
  for(const limits of [{max_parallel:0},{max_tasks:0},{max_context_bytes:NaN},{max_output_tokens:Infinity}]){
    const req=request([task('a')]);Object.assign(req.limits,limits);
    assert.throws(()=>compileWorkPlan({inventory,request:req}));
  }
});

test('instance planning verifies actual client and Work before compiling',async t=>{
  const root=await mkdtemp(join(tmpdir(),'creatio-plan-scope-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'client-identity.json'),JSON.stringify({slug:'actual-client'}));
  await assert.rejects(prepareWorkPlan({root,mode:'instance',request:request([task('a')])}),/client identity mismatch/);
  const req=request([task('a')]);req.client_id='actual-client';
  await assert.rejects(prepareWorkPlan({root,mode:'instance',request:req}),/work|Work/);
});
