import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTrials } from '../../src/agent-operations/evaluation.js';
const trial=(id,variant,extra={})=>({id,case_id:'case-1',case_version:'1',rubric_version:'1',conditions_ref:'fixture-conditions-v1',variant,environment:'controlled',accepted:true,acceptance_evidence_ref:'review:1',evidence_refs:['review:1'],duration_ms:100,tokens:20,cost:{amount:1,currency:'BRL',pricing_ref:'price:1'},rework_count:0,...extra});
test('comparison reports quality regression even if candidate costs less',()=>{
  const result=analyzeTrials({dataset_id:'v1',trials:[trial('a','baseline'),trial('b','candidate',{accepted:false,cost:{amount:0.5,currency:'BRL',pricing_ref:'price:1'}})]});
  assert.equal(result.comparison.status,'quality-regression');
  assert.equal(result.groups.candidate.cost_per_accepted_delivery,null);
});
test('missing cost is unknown, never zero or savings',()=>{
  const result=analyzeTrials({dataset_id:'v1',trials:[trial('a','baseline'),trial('b','candidate',{cost:null})]});
  assert.equal(result.groups.candidate.total_cost,null);
  assert.equal(result.groups.candidate.cost_coverage,0);
  assert.equal(result.comparison.status,'inconclusive');
});
test('different cases, currencies and environments cannot claim comparative improvement',()=>{
  for(const change of [{case_id:'different'},{environment:'field'},{cost:{amount:1,currency:'USD',pricing_ref:'p'}}]){
    const result=analyzeTrials({dataset_id:'v1',trials:[trial('a','baseline'),trial('b','candidate',change)]});
    assert.equal(result.comparison.status,'not-comparable');
  }
});
test('acceptance without evidence and invalid usage are rejected',()=>{
  for(const change of [{evidence_refs:[]},{duration_ms:-1},{tokens:NaN},{cost:{amount:1,currency:'BRL'}}]){
    assert.throws(()=>analyzeTrials({dataset_id:'v1',trials:[trial('a','baseline',change)]}));
  }
});
test('controlled candidate improvement is explicitly a local result',()=>{
  const r=analyzeTrials({dataset_id:'v1',trials:[trial('a','baseline'),trial('b','candidate',{duration_ms:80,cost:{amount:0.8,currency:'BRL',pricing_ref:'p'}})]});
  assert.equal(r.comparison.status,'observed-improvement');
  assert.equal(r.field_effectiveness_proven,false);
});

test('unresolved acceptance keeps acceptance-dependent group metrics unknown',()=>{
  const r=analyzeTrials({dataset_id:'v1',trials:[trial('a','baseline'),trial('b','baseline',{accepted:null})]});
  assert.equal(r.groups.baseline.accepted_rate,null);
  assert.equal(r.groups.baseline.cost_per_accepted_delivery,null);
  assert.equal(r.groups.baseline.accepted,1);
});

test('cohort comparison requires matching case, rubric and execution conditions',()=>{
  for(const change of [{case_version:'2'},{rubric_version:'2'},{conditions_ref:'different-hardware'}]){
    const r=analyzeTrials({dataset_id:'v1',trials:[trial('a','baseline'),trial('b','candidate',{duration_ms:50,...change})]});
    assert.equal(r.comparison.status,'not-comparable');
  }
  for(const field of ['case_version','rubric_version','conditions_ref']) {
    assert.throws(()=>analyzeTrials({dataset_id:'v1',trials:[trial('a','baseline',{[field]:undefined})]}));
  }
});
