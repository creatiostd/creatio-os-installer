import { extname } from 'node:path';
import { deepFreeze, digest, finiteNumber, readContained, relativePath, requireText, stringList, uniqueBy } from './shared.js';

export async function verifyDelivery({root,request} = {}) {
  requireText(root,'root');
  if (!request) throw new Error('delivery request required');
  requireText(request.client_id,'client_id');requireText(request.work_id,'work_id');
  stringList(request.required_paths,'required_paths',{empty:false}).forEach(relativePath);
  if (!Array.isArray(request.artifacts) || !request.artifacts.length) throw new Error('artifacts required');
  if (!Array.isArray(request.checks) || !request.checks.length) throw new Error('acceptance checks required');
  uniqueBy(request.artifacts,'path','artifact');uniqueBy(request.checks,'id','check');
  const maxBytes=request.max_total_bytes ?? 30*1024*1024;
  finiteNumber(maxBytes,'max_total_bytes',{positive:true,integer:true});
  let consumed=0;
  const issues=[],artifacts=[],checks=[];
  async function read(path) {
    relativePath(path);
    const bytes=await readContained(root,path,{optional:true,maxBytes:Math.max(0,maxBytes-consumed)});
    if (bytes) consumed+=bytes.length;
    return bytes;
  }
  for(const artifact of request.artifacts) {
    const bytes=await read(artifact.path);
    if (!bytes || !bytes.length) {issues.push(`missing-or-empty:${artifact.path}`);continue;}
    const fingerprint=digest(bytes);
    if(artifact.fingerprint && artifact.fingerprint !== fingerprint) issues.push(`digest-drift:${artifact.path}`);
    if(extname(artifact.path).toLowerCase() === '.json') {
      try{JSON.parse(bytes.toString('utf8'));}catch{issues.push(`invalid-json:${artifact.path}`);}
    }
    artifacts.push({path:artifact.path,bytes:bytes.length,fingerprint});
  }
  for(const path of request.required_paths) if(!artifacts.some(a=>a.path === path)) issues.push(`required-artifact-missing:${path}`);
  for(const check of request.checks) {
    if(!['passed','failed','pending'].includes(check.status)) throw new Error('invalid check status');
    const result={id:check.id,status:check.status};
    if(check.status === 'passed') {
      if(!check.evidence_path) issues.push(`check-evidence-missing:${check.id}`);
      else {
        const evidence=await read(check.evidence_path);
        if(!evidence?.length) issues.push(`check-evidence-missing:${check.id}`);
        else {result.evidence_path=check.evidence_path;result.evidence_fingerprint=digest(evidence);}
      }
    }
    if(check.status === 'failed') issues.push(`check-failed:${check.id}`);
    checks.push(result);
  }
  const pending=checks.some(c=>c.status === 'pending');
  return deepFreeze({schema_version:1,client_id:request.client_id,work_id:request.work_id,
    status:issues.length ? 'failed' : pending ? 'needs-review' : 'verified-for-review',
    artifacts,checks,issues,bytes_inspected:consumed,human_decision:'pending',publication_authorized:false,
    verification_scope:'file existence, digest and JSON syntax; check evidence presence, not semantic truth',
    decision_brief:{decision:'accept-delivery',artifact_count:artifacts.length,unresolved:issues,
      pending_checks:checks.filter(c=>c.status === 'pending').map(c=>c.id)},
  });
}
