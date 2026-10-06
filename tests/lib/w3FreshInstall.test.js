// W3 — Fresh Install Proof
// ============================================================================
// End-to-end proof that a fresh W3 install lays out the complete client
// instance surface and meets the 26 contract checks A–Z. This is the
// canonical W3 acceptance test.
//
// W3 contract checks A–Z (26 checks):
//   A. client-instance root contains instance.json (technical pins)
//   B. client-instance root contains client-identity.json (business identity)
//   C. managed/ root is present
//   D. managed/ has the 5 W2 subdirs (core, studio, verticals, adapters, manifests)
//   E. managed/creatio-bundle/ is present (transitional legacy bundle staged)
//   F. domain/ root is present
//   G. domain/canonical-context/ is present
//   H. domain/canonical-context/brand/ is present with 5 templated files
//   I. domain/canonical-context/strategy/ is present with 4 templated files
//   J. domain/canonical-context/design-system/ is present with 6 templated files
//   K. domain/source-material/, domain/projects/, domain/campaigns/,
//      domain/assets/, domain/references/, domain/channels/,
//      domain/memory/ are all present (7 subroots)
//   L. records/ root is present
//   M. intake/ root is present
//   N. derived/ root is present
//   O. runtime/ root is present
//   P. runtime/materialized/ is present
//   Q. .creatio-os.json manifest is present with status: ready
//   R. instance.json has the W3 layout marker
//   S. instance.json has schemaVersion: 1 and domains.core.state in
//      {installed-legacy, not-installed}
//   T. client-identity.json has schemaVersion: 1 and a stable slug
//   U. client-identity.json slug is reproducible from its own name/brand
//   V. .claude/skills/creatio-studio/SKILL.md is present
//   W. .claude/skills/opensquad/SKILL.md is present
//   X. managed/manifests/ has the install record
//   Y. managed/creatio-bundle/ has the transitional bundle manifest
//   Z. legacy 17 top-level roots are NOT produced (brand, strategy,
//      marketing, communication, channels/instagram, design-system, etc.)
//      — only domain/canonical-context/{brand,strategy,design-system}/
//      are produced.
//
// Backward-compat checks (preserved from W2):
//   - managed/instance.json must NOT exist.
//   - managed/creatio-bundle/instance.yaml must NOT exist.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runInit } from '../../src/commands/init.js';
import { deriveStableClientSlug } from '../../src/lib/clientIdentity.js';
import { LAYOUT } from '../../src/lib/instanceMetadata.js';
import { OPERATIONAL_WORKSPACE_SURFACES } from '../../src/lib/operationalWorkspaceSpec.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// W5: canonical context templates are now authoritative under
// studio/context-templates/. The fresh install must still render the
// 15 canonical documents to <root>/domain/canonical-context/<group>/<file>.md
// from the Studio source.
const templatesDir = join(__dirname, '..', '..', 'studio', 'context-templates');
const resourcesDir = join(__dirname, '..', '..', 'resources');
const skillsSourceDir = join(resourcesDir, 'skills');
const skillReferencesDir = join(skillsSourceDir, 'claude', 'creatio-studio', 'references');

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: 'https://acme.com', social: { instagram: '@acme' } };

const silentLogger = { log: () => {}, error: () => {} };

async function writeClaudeCodeSkill(dir) {
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n\n# OpenSquad\n', 'utf-8');
}

async function buildW3FreshInstall() {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-w3-fresh-'));
  const result = await runInit(dir, {
    installerVersion: '0.2.0',
    templatesDir,
    skillsSourceDir,
    managedResourcesDir: resourcesDir,
    skillReferencesDir,
    wizard: async () => client,
    openSquadRun: async () => {
      await writeClaudeCodeSkill(dir);
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    logger: silentLogger,
  });
  return { dir, result };
}

test('W3 fresh install passes all 26 contract checks A–Z', async () => {
  const { dir, result } = await buildW3FreshInstall();
  assert.equal(result.status, 'ready', 'fresh install must reach ready');

  const exists = async (p) => {
    try { await access(join(dir, p)); return true; }
    catch { return false; }
  };
  const absent = async (p) => {
    try { await access(join(dir, p)); return false; }
    catch { return true; }
  };
  const isDir = async (p) => {
    try { return (await stat(join(dir, p))).isDirectory(); }
    catch { return false; }
  };

  // A. instance.json at root
  assert.ok(await exists('instance.json'), '[A] instance.json at root');

  // B. client-identity.json at root
  assert.ok(await exists('client-identity.json'), '[B] client-identity.json at root');

  // C. managed/
  assert.ok(await isDir('managed'), '[C] managed/');

  // D. managed/ has 5 W2 subdirs
  for (const sub of ['core', 'studio', 'verticals', 'adapters', 'manifests']) {
    assert.ok(await isDir(join('managed', sub)), `[D] managed/${sub}/`);
  }

  // E. managed/creatio-bundle/ (transitional)
  assert.ok(await isDir(join('managed', 'creatio-bundle')), '[E] managed/creatio-bundle/');

  // F. domain/
  assert.ok(await isDir('domain'), '[F] domain/');

  // G. domain/canonical-context/
  assert.ok(await isDir(join('domain', 'canonical-context')), '[G] domain/canonical-context/');

  // H. brand/ — 5 templated files
  for (const f of ['context.md', 'positioning.md', 'audience.md', 'voice.md', 'messaging.md']) {
    assert.ok(await exists(join('domain', 'canonical-context', 'brand', f)), `[H] brand/${f}`);
  }

  // I. strategy/ — 4 templated files
  for (const f of ['objectives.md', 'marketing-strategy.md', 'communication-strategy.md', 'content-pillars.md']) {
    assert.ok(await exists(join('domain', 'canonical-context', 'strategy', f)), `[I] strategy/${f}`);
  }

  // J. design-system/ — 6 templated files
  for (const f of ['foundations.md', 'colors.md', 'typography.md', 'composition.md', 'photography.md', 'visual-language.md']) {
    assert.ok(await exists(join('domain', 'canonical-context', 'design-system', f)), `[J] design-system/${f}`);
  }

  // K. 7 domain subroots
  for (const sub of ['source-material', 'projects', 'campaigns', 'assets', 'references', 'channels', 'memory']) {
    assert.ok(await isDir(join('domain', sub)), `[K] domain/${sub}/`);
  }

  // L. records/
  assert.ok(await isDir('records'), '[L] records/');

  // M. intake/
  assert.ok(await isDir('intake'), '[M] intake/');

  // N. derived/
  assert.ok(await isDir('derived'), '[N] derived/');

  // O. runtime/
  assert.ok(await isDir('runtime'), '[O] runtime/');

  // P. runtime/materialized/
  assert.ok(await isDir(join('runtime', 'materialized')), '[P] runtime/materialized/');

  // Q. .creatio-os.json status: ready
  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'ready', '[Q] manifest status: ready');

  // R. instance.json layout marker
  const instance = JSON.parse(await readFile(join(dir, 'instance.json'), 'utf-8'));
  assert.equal(instance.layout.id, LAYOUT.ID, '[R] layout marker');
  assert.equal(instance.layout.version, LAYOUT.VERSION, '[R] layout version');

  // S. instance.json core state
  assert.equal(instance.schemaVersion, 1, '[S] instance.json schemaVersion');
  assert.ok(
    ['installed-legacy', 'not-installed'].includes(instance.domains.core.state),
    '[S] domains.core.state must be in {installed-legacy, not-installed}'
  );

  // T. client-identity.json shape
  const identity = JSON.parse(await readFile(join(dir, 'client-identity.json'), 'utf-8'));
  assert.equal(identity.schemaVersion, 1, '[T] client-identity.json schemaVersion');
  assert.ok(identity.slug, '[T] client-identity.json has a slug');
  // deriveStableClientSlug prefers name; name=Acme -> "acme"
  assert.equal(identity.slug, 'acme', '[T] client-identity.json slug is acme');

  // U. slug reproducible from its own name/brand
  const derived = deriveStableClientSlug({ name: identity.name, brand: identity.brand });
  assert.equal(derived, identity.slug, '[U] slug is reproducible from name+brand');

  // V. .claude/skills/creatio-studio/SKILL.md
  assert.ok(await exists(join('.claude', 'skills', 'creatio-studio', 'SKILL.md')), '[V] creatio-studio skill');

  // W. .claude/skills/opensquad/SKILL.md
  assert.ok(await exists(join('.claude', 'skills', 'opensquad', 'SKILL.md')), '[W] opensquad skill');

  // X. managed/manifests/ has the install record
  assert.ok(
    await exists(join('managed', 'manifests', 'creatio-core-legacy-mixed-bundle.json')),
    '[X] managed/manifests/ install record'
  );

  // Y. managed/creatio-bundle/ has the transitional bundle manifest
  assert.ok(
    await exists(join('managed', 'creatio-bundle', 'MANIFEST.yaml')),
    '[Y] managed/creatio-bundle/MANIFEST.yaml'
  );

  // Z. legacy 17 top-level roots are NOT produced.
  //
  // W3 forbids ALL of the legacy Creative & Marketing OS roots at the
  // client instance root. Crucially, some of these names overlap with
  // legitimate W3 target paths (strategy/, design-system/, channels/,
  // references/, campaigns/, projects/, memory/) — those live under
  // domain/ and MUST be present. The forbidden paths here are the
  // *top-level* legacy roots only.
  const forbiddenTopLevelRoots = [
    'brand',
    'strategy',
    'marketing',
    'communication',
    'channels',
    'design-system',
    'references',
    'moodboards',
    'assets',
    'campaigns',
    'projects',
    'analytics',
    'memory',
    'workflows',
    'standards',
    'knowledge',
    'templates',
  ];
  for (const legacy of forbiddenTopLevelRoots) {
    assert.ok(
      await absent(legacy),
      `[Z] legacy root ${legacy}/ must NOT be present at top level`
    );
  }

  // Z.2 — hardcoded social-channel paths are NOT produced.
  // The legacy spec pre-committed to channels/instagram/, channels/facebook/,
  // channels/linkedin/, channels/other/ at the instance root. W3 has no such
  // hardcoded channel taxonomy — channels live as a single empty
  // domain/channels/ root.
  for (const social of ['instagram', 'facebook', 'linkedin', 'other']) {
    assert.ok(
      await absent(join('channels', social)),
      `[Z.2] legacy top-level channels/${social}/ must NOT be present`
    );
    assert.ok(
      await absent(join('domain', 'channels', social)),
      `[Z.2] legacy domain/channels/${social}/ must NOT be present`
    );
  }

  // Z.3 — confirm the legitimate W3 target paths DO exist (so the Z
  // forbidden-root check is not trivially passing because domain/ is
  // also absent).
  for (const target of [
    join('domain', 'canonical-context', 'strategy'),
    join('domain', 'canonical-context', 'design-system'),
    join('domain', 'references'),
    join('domain', 'campaigns'),
    join('domain', 'projects'),
    join('domain', 'memory'),
    join('domain', 'channels'),
  ]) {
    assert.ok(
      await isDir(target),
      `[Z.3] legitimate W3 target ${target}/ must be present`
    );
  }

  // Backward-compat (W2 invariants).
  assert.ok(await absent(join('managed', 'instance.json')), 'managed/instance.json must NOT exist');
  assert.ok(await absent(join('managed', 'creatio-bundle', 'instance.yaml')), 'managed/creatio-bundle/instance.yaml must NOT exist');
  assert.ok(await absent(join('managed', 'creatio-bundle', '_build')), 'managed/creatio-bundle/_build/ must NOT exist');
  // W2 invariants: no _creatio-core/ and no managed/product/ escape hatches.
  assert.ok(await absent('_creatio-core'), '_creatio-core/ must NOT be produced by a fresh install');
  assert.ok(await absent(join('managed', 'product')), 'managed/product/ must NOT be produced by a fresh install');
});

test('fresh install materializes the operational workspace under workspace/ without recreating legacy top-level roots', async () => {
  const { dir, result } = await buildW3FreshInstall();
  assert.equal(result.status, 'ready');

  assert.ok((await stat(join(dir, 'workspace'))).isDirectory());
  await access(join(dir, 'workspace', 'README.md'));

  for (const entry of OPERATIONAL_WORKSPACE_SURFACES) {
    assert.ok(
      (await stat(join(dir, entry.directory))).isDirectory(),
      `${entry.directory}/ must be materialized below workspace/`,
    );
    await assert.rejects(
      access(join(dir, entry.id)),
      `${entry.id}/ must not be recreated as a top-level legacy root`,
    );
  }

  await assert.rejects(access(join(dir, 'workspace', 'agency-status')));
});
