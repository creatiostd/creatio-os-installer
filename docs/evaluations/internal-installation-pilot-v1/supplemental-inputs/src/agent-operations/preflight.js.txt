import { resolve } from 'node:path';
import { diagnoseInstance } from '../lib/instanceDoctor.js';
import { planInstanceUpdate } from '../lib/instanceUpdater.js';
import { verifyInstanceWork } from './scope.js';
import { inspectProductionRoot } from '../connectors/local-fs-production-root.js';
import { buildAgentInventory } from './catalog.js';
import { deepFreeze, requireText } from './shared.js';

export async function buildOperationalPreflight({ instanceRoot, sourceRoot, connector } = {}) {
  requireText(instanceRoot,'instance root');
  if (connector && connector.id !== 'local-fs') throw new Error('unsupported connector');
  const root=resolve(instanceRoot),issues=[];
  const diagnosis=await diagnoseInstance(root);
  issues.push(...diagnosis.issues);
  let inventory=null,update=null,connectorReport=null;
  try { inventory=await buildAgentInventory({root,mode:'instance'}); } catch(error) { issues.push(error.message); }
  if (sourceRoot) {
    try { update=await planInstanceUpdate(root,{sourceRoot});issues.push(...update.issues); }
    catch(error) { issues.push(error.message); }
  }
  if (connector) {
    try {
      await verifyInstanceWork({root,clientId:connector.client_id,workId:connector.work_id});
      connectorReport=await inspectProductionRoot({root:connector.root,paths:connector.paths,clientId:connector.client_id,workId:connector.work_id});
      issues.push('local-fs production execution remains pilot-only; production binding and activation decision required');
    } catch(error) { issues.push(error.message); }
  }
  return deepFreeze({schema_version:1,status:issues.length ? 'blocked' : 'local-installation-verified',
    instance_root:root,issues:[...new Set(issues)],diagnosis,inventory,update,connector:connectorReport,
    connector_activation_authorized:false,execution_authorized:false,
    next_steps:issues.length ? ['Resolve reported issues and repeat preflight.'] : ['Select a Work and prepare a scoped plan.'],
  });
}
