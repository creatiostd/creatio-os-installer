import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateServiceEconomics } from '../../src/agent-operations/economics.js';
const input=extra=>({currency:'BRL',available_hours:100,billable_fraction:0.8,committed_hours:40,labor_hourly_cost:50,period_overhead:800,tax_fraction:0.1,target_margin:0.2,revision_fraction:0.1,variable_costs:40,scope:[{item:'Diagnosis',hours:10}],evidence_refs:['cost-record:1','capacity-record:1'],...extra});
test('economics computes cost, revenue margin and capacity from explicit evidence',()=>{
  const r=estimateServiceEconomics(input());
  assert.equal(r.planned_hours,11);assert.equal(r.total_cost,700);assert.ok(Math.abs(r.minimum_price-1000)<0.00001);
  assert.equal(r.capacity_fit,true);assert.equal(r.price_committed,false);
});
test('economics exposes capacity shortage and rejects missing cost inputs',()=>{
  assert.equal(estimateServiceEconomics(input({committed_hours:75})).capacity_fit,false);
  for(const data of [{labor_hourly_cost:undefined},{billable_fraction:0},{tax_fraction:0.9},{evidence_refs:[]},{scope:[]}])assert.throws(()=>estimateServiceEconomics(input(data)));
});
