import { deepFreeze, finiteNumber, requireText, stringList } from './shared.js';

export function estimateServiceEconomics(input = {}) {
  requireText(input.currency,'currency');
  stringList(input.evidence_refs,'cost and capacity evidence',{empty:false});
  for(const field of ['available_hours','billable_fraction','committed_hours','labor_hourly_cost','period_overhead','tax_fraction','target_margin','revision_fraction','variable_costs']) finiteNumber(input[field],field);
  if(input.available_hours === 0 || input.billable_fraction <= 0 || input.billable_fraction > 1 || input.tax_fraction+input.target_margin >= 1 || input.revision_fraction > 1) throw new Error('invalid capacity or pricing fractions');
  if(!Array.isArray(input.scope) || !input.scope.length) throw new Error('non-empty service scope required');
  const baseHours=input.scope.reduce((n,item)=>{requireText(item.item,'scope item');return n+finiteNumber(item.hours,'scope hours',{positive:true});},0);
  const billableHours=input.available_hours*input.billable_fraction;
  const plannedHours=baseHours*(1+input.revision_fraction);
  const loadedHourlyCost=input.labor_hourly_cost+input.period_overhead/billableHours;
  const totalCost=plannedHours*loadedHourlyCost+input.variable_costs;
  return deepFreeze({schema_version:1,status:'draft',currency:input.currency,planned_hours:plannedHours,
    loaded_hourly_cost:loadedHourlyCost,total_cost:totalCost,
    minimum_price:totalCost/(1-input.tax_fraction-input.target_margin),
    remaining_billable_hours:billableHours-input.committed_hours,
    capacity_fit:plannedHours <= billableHours-input.committed_hours,
    evidence_refs:[...input.evidence_refs],price_committed:false,
    assumptions:['All inputs use the same period and currency.','Period overhead excludes the labor already included in hourly cost.','Tax and target margin are fractions of revenue supplied by the operator.'],
  });
}
