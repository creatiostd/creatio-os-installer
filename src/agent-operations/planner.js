import { deepFreeze, digest, finiteNumber, relativePath, requireText, stringList, uniqueBy } from './shared.js';
import { verifyInstanceWork } from './scope.js';
import { buildAgentInventory } from './catalog.js';

export async function prepareWorkPlan({root,mode='instance',request} = {}) {
  requireText(root,'root');
  if(mode === 'instance') {
    await verifyInstanceWork({root,clientId:request?.client_id,workId:request?.work_id});
  }
  return compileWorkPlan({inventory:await buildAgentInventory({root,mode}),request});
}

const intersects = (a,b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

function selectAgents(entries, task) {
  const pending = new Set(task.capabilities);
  const selected = [];
  const candidates = entries.filter(e => e.maturity === 'instruction-ready' &&
    (task.kind === 'assurance' ? e.class === 'assurance' : e.class !== 'assurance'));
  while (pending.size) {
    const ranked = candidates.filter(e => !selected.includes(e.key)).map(e => ({e,score:e.capabilities.filter(c=>pending.has(c)).length}))
      .filter(item=>item.score > 0).sort((a,b)=> b.score-a.score || a.e.key.localeCompare(b.e.key));
    if (!ranked.length) throw new Error(`unavailable capability for ${task.id}: ${[...pending].join(', ')}`);
    const entry=ranked[0].e;
    selected.push(entry.key);
    entry.capabilities.forEach(c=>pending.delete(c));
  }
  return selected;
}

export function compileWorkPlan({ inventory, request } = {}) {
  if (!inventory || !Array.isArray(inventory.entries) || !request) throw new Error('inventory and request required');
  requireText(request.client_id,'client_id');
  requireText(request.work_id,'work_id');
  requireText(request.objective,'objective');
  const limits = request.limits;
  if (!limits) throw new Error('explicit limits required');
  for (const key of ['max_parallel','max_tasks','max_context_bytes','max_output_tokens']) finiteNumber(limits[key],key,{positive:true,integer:true});
  if (!Array.isArray(request.tasks) || !request.tasks.length || request.tasks.length > limits.max_tasks) throw new Error('task count outside limits');
  uniqueBy(request.tasks,'id','task');
  const tasks = request.tasks.map(input=>{
    const task=structuredClone(input);
    requireText(task.objective,'task objective');
    stringList(task.capabilities,'capabilities',{empty:false});
    stringList(task.depends_on,'depends_on');
    stringList(task.acceptance,'acceptance',{empty:false});
    stringList(task.writes,'writes').forEach(relativePath);
    if (!['creation','analysis','assurance'].includes(task.kind)) throw new Error('invalid task kind');
    if (!Array.isArray(task.context_refs)) throw new Error('context_refs required');
    let contextBytes = 0;
    for (const ref of task.context_refs) {
      relativePath(ref.path);
      if (ref.client_id !== request.client_id || ref.work_id !== request.work_id) throw new Error('context scope mismatch');
      contextBytes += finiteNumber(ref.bytes,'context bytes',{integer:true});
    }
    if (contextBytes > limits.max_context_bytes) throw new Error('context budget exceeded');
    const agents = selectAgents(inventory.entries, task);
    return { ...task, agents, delegation: {
      client_id:request.client_id,work_id:request.work_id,objective:task.objective,
      required_capabilities:task.capabilities,acceptance:task.acceptance,context_refs:task.context_refs,
      declared_context_bytes:contextBytes,context_validation:'pending-canonical-context-binding',
      max_context_bytes:limits.max_context_bytes,max_output_tokens:limits.max_output_tokens,
      allowed_writes:task.writes,stop_when:'acceptance met, dependency fails, scope changes or budget reached',
      execution_entry:'execution-control/admission/admission-composer',execution_authorized:false,
    } };
  });
  const byId = new Map(tasks.map(t=>[t.id,t]));
  for (const task of tasks) {
    for (const dep of task.depends_on) if (!byId.has(dep) || dep === task.id) throw new Error('invalid dependency');
    if (task.kind === 'assurance') {
      stringList(task.reviews,'reviews',{empty:false});
      for (const id of task.reviews) {
        const creator=byId.get(id);
        if (!creator || id === task.id || !task.depends_on.includes(id)) throw new Error('assurance requires reviewed work dependency');
        if (creator.agents.some(a=>task.agents.includes(a))) throw new Error('creator and assurance must be independent');
      }
    }
  }
  const waves=[],done=new Set();
  while(done.size < tasks.length) {
    const ready=tasks.filter(t=>!done.has(t.id) && t.depends_on.every(d=>done.has(d)));
    if (!ready.length) throw new Error('task dependency cycle');
    const wave=[];
    for (const task of ready) {
      if (wave.length >= limits.max_parallel) break;
      if (wave.some(other=>other.writes.some(a=>task.writes.some(b=>intersects(a,b))))) continue;
      wave.push(task);
    }
    waves.push(wave.map(t=>t.id));wave.forEach(t=>done.add(t.id));
  }
  return deepFreeze({schema_version:1,status:'draft',client_id:request.client_id,work_id:request.work_id,
    objective:request.objective,inventory_fingerprint:inventory.fingerprint,
    fingerprint:digest(JSON.stringify({tasks,limits,inventory:inventory.fingerprint})),limits:structuredClone(limits),tasks,waves,
    selection_policy:'deterministic greedy capability cover; no minimum-cost guarantee',
    execution_authorized:false,required_next_steps:['canonical-context-binding','readiness','explicit-routing-and-binding','human-authority-where-required','admission'],
  });
}
