import { join } from 'node:path';

export const OPERATIONAL_WORKSPACE_ROOT = 'workspace';

export const OPERATIONAL_WORKSPACE_MATERIALIZATION_TYPES = Object.freeze([
  'physical',
  'index',
  'generated',
  'virtual',
]);

function surface(id, materialization, canonicalBackings) {
  return Object.freeze({
    id,
    directory: join(OPERATIONAL_WORKSPACE_ROOT, id),
    materialization,
    canonicalBackings: Object.freeze([...canonicalBackings]),
    authoritative: false,
  });
}

export const OPERATIONAL_WORKSPACE_SURFACES = Object.freeze([
  surface('brand', 'index', [
    'domain/canonical-context/brand',
    'records/context',
    'records/decisions',
    'records/approvals',
  ]),
  surface('strategy', 'index', [
    'domain/canonical-context/strategy',
    'records/context',
    'records/decisions',
    'records/approvals',
  ]),
  surface('creative-direction', 'index', [
    'domain/works',
    'records/deliverables',
    'managed/studio',
  ]),
  surface('brand-system', 'index', [
    'domain/canonical-context/brand',
    'domain/assets',
    'domain/references',
  ]),
  surface('design-system', 'index', [
    'domain/canonical-context/design-system',
  ]),
  surface('marketing', 'index', [
    'domain/works',
    'domain/campaigns',
    'domain/projects',
  ]),
  surface('communication', 'index', [
    'domain/canonical-context/strategy',
    'domain/works',
    'records/deliverables',
  ]),
  surface('social-media', 'index', [
    'domain/canonical-context/strategy',
    'domain/channels',
    'domain/works',
    'records/deliverables',
    'derived',
  ]),
  surface('channels', 'physical', ['domain/channels']),
  surface('campaigns', 'physical', [
    'domain/campaigns',
    'domain/works',
    'records/deliverables',
  ]),
  surface('projects', 'physical', [
    'domain/projects',
    'domain/works',
    'records/deliverables',
  ]),
  surface('web', 'index', ['domain/works', 'records/deliverables', 'domain/assets']),
  surface('editorial', 'index', ['domain/works', 'records/deliverables', 'domain/assets']),
  surface('presentations', 'index', ['domain/works', 'records/deliverables', 'domain/assets']),
  surface('references', 'physical', ['domain/references', 'records/evidence']),
  surface('moodboards', 'physical', ['domain/source-material', 'domain/references', 'records/evidence']),
  surface('assets', 'physical', ['domain/assets']),
  surface('deliverables', 'generated', ['records/deliverables', 'records/reviews', 'records/qa']),
  surface('analytics', 'generated', ['derived', 'records/evaluations']),
  surface('memory', 'index', ['domain/memory', 'records/context', 'records/approvals']),
  surface('knowledge', 'index', ['domain/source-material', 'records/evidence', 'derived']),
  surface('standards', 'index', ['managed/studio']),
  surface('workflows', 'index', ['managed/studio']),
  surface('templates', 'index', ['managed/studio']),
]);

export const AGENCY_STATUS_SURFACE = Object.freeze({
  id: 'agency-status',
  directory: null,
  materialization: 'virtual',
  canonicalBackings: Object.freeze(['records/agency', 'derived']),
  authoritative: false,
});
