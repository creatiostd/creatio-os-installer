import { join } from 'node:path';

// Managed resources are installer-owned, byte-for-byte vendored source (the
// validated Creatio Core kernel and the monthly-content-planning squad
// source). Unlike CREATIVE_MARKETING_OS_SPEC, these never go through
// renderTemplate — the Core's own {{ }}-free YAML/Markdown must survive
// untouched, and the Resolver's own materialization step (not this
// installer) is what ever turns "source" into a runtime squad instance.
export const MANAGED_RESOURCES_SPEC = [
  {
    id: 'creatio-core',
    sourceDir: 'creatio-core',
    targetDir: '_creatio-core',
    requiredFiles: ['MANIFEST.yaml', join('resolver', 'resolve.py')],
  },
  {
    id: 'monthly-content-planning',
    sourceDir: join('squads', 'monthly-content-planning'),
    targetDir: join('squads', 'monthly-content-planning'),
    requiredFiles: ['squad.yaml', 'squad-party.csv'],
    // Runtime artifacts a Resolver materialization would produce for a real
    // client instance. The installer ships source only — these must never
    // appear in a fresh install.
    forbiddenPaths: ['instance.yaml', '_build'],
  },
];
