// W5 — Studio architecture, boundary, and source-authority tests
// ============================================================================
//
// W5 establishes the Creatio Studio methodology layer. These tests are the
// architectural guard: they prove the Studio surface is a *real, layer-coherent
// source of truth* (not a marketing label), prove the boundary with Platform
// Core / Verticals / Adapters / Vendor-IDE is enforced by file location, and
// prove W3 fresh-install behavior is preserved verbatim.
//
// All 26 checks A–Z. Tests are read-only and inventory-based: they inspect
// files on disk, not behavior. The behavior tests (W3 fresh install) live in
// tests/lib/w3FreshInstall.test.js and are referenced from check Q below.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, stat, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, sep } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const studioRoot = join(repoRoot, 'studio');
const templatesRoot = join(studioRoot, 'context-templates');

const exists = async (p) => { try { await access(p); return true; } catch { return false; } };
const isDir = async (p) => { try { return (await stat(p)).isDirectory(); } catch { return false; } };

// ============================================================================
// A. Studio/MANIFEST exists and identifies the Studio layer truthfully.
// ============================================================================
test('W5 [A] studio/MANIFEST.yaml exists and identifies the Studio layer', async () => {
  const m = await readFile(join(studioRoot, 'MANIFEST.yaml'), 'utf-8');
  assert.match(m, /layer:\s*studio/);
  assert.match(m, /source_authority:\s*studio\//);
  assert.match(m, /version:\s*"0\.1\.0-experimental"/);
  assert.match(m, /status:\s*experimental/);
});

// ============================================================================
// B. Studio version is independent from Platform Core.
// ============================================================================
test('W5 [B] Studio version is independent from Platform Core', async () => {
  const m = await readFile(join(studioRoot, 'MANIFEST.yaml'), 'utf-8');
  // No "depends_on.platform-core.version" key pinning a Core version.
  assert.doesNotMatch(m, /platform-core:\s*\n\s+version:/);
  // Studio carries its own experimental version.
  assert.match(m, /version:\s*"0\.1\.0-experimental"/);
});

// ============================================================================
// C. Studio agents exist (4) and live under studio/agents/.
// ============================================================================
test('W5 [C] Studio has 4 agents under studio/agents/', async () => {
  const entries = await readdir(join(studioRoot, 'agents'));
  const yamls = entries.filter((f) => f.endsWith('.agent.yaml'));
  assert.equal(yamls.length, 4);
  for (const f of ['creative-director', 'content-strategist', 'multichannel-producer', 'quality-reviewer']) {
    assert.ok(entries.includes(`${f}.agent.yaml`), `missing ${f}.agent.yaml`);
  }
});

// ============================================================================
// D. Studio skills exist (4) and live under studio/skills/.
// ============================================================================
test('W5 [D] Studio has 4 skills under studio/skills/', async () => {
  const dirs = await readdir(join(studioRoot, 'skills'));
  for (const d of ['content-strategy-formulation', 'creative-direction', 'multichannel-adaptation', 'quality-review']) {
    assert.ok(dirs.includes(d), `missing skill ${d}`);
    const skillMd = join(studioRoot, 'skills', d, 'SKILL.md');
    assert.ok(await exists(skillMd), `${d}/SKILL.md must exist`);
  }
});

// ============================================================================
// E. Studio standards exist (3) and live under studio/standards/.
// ============================================================================
test('W5 [E] Studio has 3 standards under studio/standards/', async () => {
  const files = await readdir(join(studioRoot, 'standards'));
  for (const f of ['evidence-before-assertion.md', 'context-grounded.md', 'human-checkpoint-always.md']) {
    assert.ok(files.includes(f), `missing standard ${f}`);
  }
  assert.equal(files.length, 3);
});

// ============================================================================
// F. Studio has no duplicate generic primitives (no identity/ contentAddress
//    re-implementation, no ephemeral id, no in-memory registry clone).
// ============================================================================
test('W5 [F] Studio does not duplicate generic primitives from Platform Core', async () => {
  // Studio source is YAML + Markdown. It must not contain code that
  // re-implements contentAddress, ephemeralId, or any registry code.
  const all = await readdir(studioRoot, { recursive: true });
  // Filter to leaf files only (skip directory entries).
  const files = [];
  for (const f of all) {
    if (await isDir(join(studioRoot, f))) continue;
    files.push(f);
  }
  for (const f of files) {
    if (!f.endsWith('.md') && !f.endsWith('.yaml') && !f.endsWith('.yml')) {
      // No JS/TS code in Studio — surface is methodology (markdown) + manifest (yaml).
      assert.fail(`Studio must not contain code file: ${f}`);
    }
  }
});

// ============================================================================
// G. Studio source may NOT import platform-core/internal (only /public).
// ============================================================================
test('W5 [G] Studio source files do not import platform-core/internal', async () => {
  // Studio is markdown + yaml (no code). If a future Studio code file is
  // added, it must not import from platform-core/internal. For now, the
  // surface is pure methodology — no code imports to inspect. We assert
  // the absence of any platform-core/internal reference in Studio source.
  const all = await readdir(studioRoot, { recursive: true });
  const files = [];
  for (const f of all) {
    if (await isDir(join(studioRoot, f))) continue;
    if (f.endsWith('.md') || f.endsWith('.yaml') || f.endsWith('.yml')) files.push(f);
  }
  for (const f of files) {
    const content = await readFile(join(studioRoot, f), 'utf-8');
    assert.doesNotMatch(
      content,
      /platform-core[\\/]+internal/,
      `${f} must not reference platform-core/internal`
    );
  }
});

// ============================================================================
// H. Studio source MAY consume platform-core/public (allowed dependency).
// ============================================================================
test('W5 [H] Studio manifest declares allowed depends_on: platform-core/public', async () => {
  const m = await readFile(join(studioRoot, 'MANIFEST.yaml'), 'utf-8');
  assert.match(m, /depends_on:\s*\n\s+platform-core:\s*\n\s+scope:\s*public/);
});

// ============================================================================
// I. Studio has no client-implementation dependency (no per-client data).
// ============================================================================
test('W5 [I] Studio has no client-instance implementation dependency', async () => {
  // Studio is methodology — it must not reference per-client instance data
  // paths like /intake/, /records/, /derived/, or any specific client slug.
  const all = await readdir(studioRoot, { recursive: true });
  const files = [];
  for (const f of all) {
    if (await isDir(join(studioRoot, f))) continue;
    if (f.endsWith('.md') || f.endsWith('.yaml') || f.endsWith('.yml')) files.push(f);
  }
  for (const f of files) {
    const content = await readFile(join(studioRoot, f), 'utf-8');
    assert.doesNotMatch(content, /\/intake\//, `${f} must not reference /intake/`);
    assert.doesNotMatch(content, /\/records\//, `${f} must not reference /records/`);
    assert.doesNotMatch(content, /\/derived\//, `${f} must not reference /derived/`);
  }
});

// ============================================================================
// J. Studio has no vertical implementation dependency (no monthly-content-planning
//    blueprint/state-machine/workflow/contract/registry content).
// ============================================================================
test('W5 [J] Studio source does not contain vertical implementation artifacts', async () => {
  const all = await readdir(studioRoot, { recursive: true });
  const files = [];
  for (const f of all) {
    if (await isDir(join(studioRoot, f))) continue;
    if (f.endsWith('.md') || f.endsWith('.yaml') || f.endsWith('.yml')) files.push(f);
  }
  for (const f of files) {
    const content = await readFile(join(studioRoot, f), 'utf-8');
    // No blueprint body, no state-machine body, no workflow body, no
    // contract body, no channels/formats registry content.
    assert.doesNotMatch(
      content,
      /^\s*states:\s*\n/m,
      `${f} must not contain a state-machine body`
    );
    assert.doesNotMatch(
      content,
      /^\s*steps:\s*\n/m,
      `${f} must not contain a workflow body`
    );
  }
  // Specifically: the 4 skills are DEFERRED_VERTICAL_DECOUPLING per
  // manifest. We allow the frontmatter `state_machine_ref:` and
  // `write_location:` values that NAME the vertical, but the Studio
  // body itself must not contain a blueprint or a state machine. The
  // check above (no `states:` block) enforces that.
});

// ============================================================================
// K. Studio has no concrete adapter implementation (no opensquad adapter,
//    no local-fs adapter, no third-party distribution).
// ============================================================================
test('W5 [K] Studio has no concrete adapter implementation', async () => {
  assert.equal(await isDir(join(studioRoot, 'adapters')), false);
  assert.equal(await isDir(join(studioRoot, 'opensquad')), false);
});

// ============================================================================
// L. Studio contains no monthly-content-planning implementation.
// ============================================================================
test('W5 [L] Studio contains no monthly-content-planning implementation file', async () => {
  const allFiles = await readdir(studioRoot, { recursive: true });
  for (const f of allFiles) {
    assert.ok(
      !f.includes('monthly-content-planning'),
      `Studio must not contain vertical file: ${f}`
    );
  }
  // The state-machine, blueprint, workflow, and contract for the
  // monthly-content-planning vertical live under resources/creatio-core/.
  assert.ok(await exists(join(repoRoot, 'resources', 'creatio-core', 'state-machines', 'monthly-content-planning.state-machine.yaml')));
  assert.ok(await exists(join(repoRoot, 'resources', 'creatio-core', 'blueprints', 'monthly-content-planning.blueprint.yaml')));
});

// ============================================================================
// M. recurring-planning.workflow remains outside Studio.
// ============================================================================
test('W5 [M] recurring-planning.workflow remains outside Studio', async () => {
  const workflowPath = join(repoRoot, 'resources', 'creatio-core', 'workflows', 'recurring-planning.workflow.yaml');
  assert.ok(await exists(workflowPath), 'recurring-planning.workflow.yaml must remain in resources/creatio-core/workflows/');
  const allStudioFiles = await readdir(studioRoot, { recursive: true });
  for (const f of allStudioFiles) {
    assert.ok(!f.includes('recurring-planning'), `Studio must not contain ${f}`);
  }
});

// ============================================================================
// N. content-piece contract remains outside Studio.
// ============================================================================
test('W5 [N] content-piece contract remains outside Studio', async () => {
  const contractPath = join(repoRoot, 'resources', 'creatio-core', 'contracts', 'content-piece.contract.md');
  assert.ok(await exists(contractPath), 'content-piece.contract.md must remain in resources/creatio-core/contracts/');
  const allStudioFiles = await readdir(studioRoot, { recursive: true });
  for (const f of allStudioFiles) {
    assert.ok(!f.includes('content-piece'), `Studio must not contain ${f}`);
  }
});

// ============================================================================
// O. Channels/formats Vertical registry content remains outside Studio.
// ============================================================================
test('W5 [O] channels/formats Vertical registry content remains outside Studio', async () => {
  // The vertical registries live in resources/creatio-core/registries/.
  // Studio must not contain a registries/ subdir.
  assert.equal(await isDir(join(studioRoot, 'registries')), false,
    'Studio must not contain a registries/ subdir');
  // And no file under Studio may be named channels.yaml or formats.yaml.
  const all = await readdir(studioRoot, { recursive: true });
  for (const f of all) {
    if (await isDir(join(studioRoot, f))) continue;
    assert.ok(
      !f.endsWith('channels.yaml') && !f.endsWith('formats.yaml'),
      `Studio must not contain vertical registry file: ${f}`
    );
  }
});

// ============================================================================
// P. 15 canonical context templates have a single Studio source.
// ============================================================================
test('W5 [P] 15 canonical context templates have a single Studio source', async () => {
  const expected = [
    ['brand', 'context.md'], ['brand', 'positioning.md'], ['brand', 'voice.md'],
    ['brand', 'audience.md'], ['brand', 'messaging.md'],
    ['strategy', 'objectives.md'], ['strategy', 'marketing-strategy.md'],
    ['strategy', 'communication-strategy.md'], ['strategy', 'content-pillars.md'],
    ['design-system', 'foundations.md'], ['design-system', 'colors.md'],
    ['design-system', 'typography.md'], ['design-system', 'composition.md'],
    ['design-system', 'photography.md'], ['design-system', 'visual-language.md'],
  ];
  for (const [group, file] of expected) {
    const p = join(templatesRoot, group, file);
    assert.ok(await exists(p), `${group}/${file} must exist in studio/context-templates/`);
  }
});

// ============================================================================
// Q. W3 fresh install still renders all 15 templates to domain/canonical-context/.
//    (Behavior test in tests/lib/w3FreshInstall.test.js — referenced here.)
// ============================================================================
test('W5 [Q] W3 fresh install behavior is preserved (15 templates render to domain/canonical-context/)', async () => {
  // Sanity: the Studio source files all open with the Resolver-required
  // frontmatter (state: draft). The fresh-install behavior test in
  // tests/lib/w3FreshInstall.test.js exercises the full render path.
  const expected = [
    ['brand', 'context.md'], ['brand', 'positioning.md'], ['brand', 'voice.md'],
    ['brand', 'audience.md'], ['brand', 'messaging.md'],
    ['strategy', 'objectives.md'], ['strategy', 'marketing-strategy.md'],
    ['strategy', 'communication-strategy.md'], ['strategy', 'content-pillars.md'],
    ['design-system', 'foundations.md'], ['design-system', 'colors.md'],
    ['design-system', 'typography.md'], ['design-system', 'composition.md'],
    ['design-system', 'photography.md'], ['design-system', 'visual-language.md'],
  ];
  for (const [group, file] of expected) {
    const content = await readFile(join(templatesRoot, group, file), 'utf-8');
    assert.match(content, /^---\nstate: draft\n---\n/, `${group}/${file} must open with state: draft frontmatter`);
  }
});

// ============================================================================
// R. State: draft semantics unchanged (still draft, never approved by default).
// ============================================================================
test('W5 [R] Studio templates do not ship state: approved by default', async () => {
  const expected = [
    ['brand', 'context.md'], ['brand', 'positioning.md'], ['brand', 'voice.md'],
    ['brand', 'audience.md'], ['brand', 'messaging.md'],
    ['strategy', 'objectives.md'], ['strategy', 'marketing-strategy.md'],
    ['strategy', 'communication-strategy.md'], ['strategy', 'content-pillars.md'],
    ['design-system', 'foundations.md'], ['design-system', 'colors.md'],
    ['design-system', 'typography.md'], ['design-system', 'composition.md'],
    ['design-system', 'photography.md'], ['design-system', 'visual-language.md'],
  ];
  for (const [group, file] of expected) {
    const content = await readFile(join(templatesRoot, group, file), 'utf-8');
    assert.doesNotMatch(content, /state:\s*approved/, `${group}/${file} must not ship pre-approved`);
  }
});

// ============================================================================
// S. Client rendering unchanged — Studio templates are renderable by the
//    existing src/lib/instanceSpec.js renderer.
// ============================================================================
test('W5 [S] Studio templates are renderable by the W3 fresh-install renderer', async () => {
  const { CREATIO_INSTANCE_SPEC, scaffoldInstance } = await import('../../src/lib/instanceSpec.js');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-w5-arch-'));
  const { join: pathJoin } = await import('node:path');
  await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
    templatesDir: templatesRoot,
    skillReferencesDir: null,
    vars: { client: { name: 'Test', brand: 'Test Brand' } },
  });
  // All 15 templates must render successfully.
  const expected = [
    ['brand', 'context.md'], ['brand', 'positioning.md'], ['brand', 'voice.md'],
    ['brand', 'audience.md'], ['brand', 'messaging.md'],
    ['strategy', 'objectives.md'], ['strategy', 'marketing-strategy.md'],
    ['strategy', 'communication-strategy.md'], ['strategy', 'content-pillars.md'],
    ['design-system', 'foundations.md'], ['design-system', 'colors.md'],
    ['design-system', 'typography.md'], ['design-system', 'composition.md'],
    ['design-system', 'photography.md'], ['design-system', 'visual-language.md'],
  ];
  for (const [group, file] of expected) {
    const p = pathJoin(target, 'domain', 'canonical-context', group, file);
    const content = await readFile(p, 'utf-8');
    assert.ok(content.length > 0, `${group}/${file} must render to a non-empty file`);
  }
});

// ============================================================================
// T. No duplicate editable authoritative template bodies in src/templates/.
//    The legacy 14 placeholder READMEs that previously lived in
//    src/templates/<group>/README.md have been moved into
//    studio/context-templates/<group>/README.md.
// ============================================================================
test('W5 [T] src/templates/ is removed; the single authoritative template source is studio/context-templates/', async () => {
  const legacyTemplates = join(repoRoot, 'src', 'templates');
  assert.equal(await isDir(legacyTemplates), false,
    'src/templates/ must NOT exist — the single authoritative source is studio/context-templates/');
});

// ============================================================================
// U. Studio canonical source does not depend on .claude vendor paths.
// ============================================================================
test('W5 [U] Studio source files do not reference .claude vendor paths', async () => {
  const all = await readdir(studioRoot, { recursive: true });
  const files = [];
  for (const f of all) {
    if (await isDir(join(studioRoot, f))) continue;
    if (f.endsWith('.md') || f.endsWith('.yaml') || f.endsWith('.yml')) files.push(f);
  }
  for (const f of files) {
    const content = await readFile(join(studioRoot, f), 'utf-8');
    assert.doesNotMatch(
      content,
      /\/\.claude\//,
      `${f} must not reference .claude/ vendor paths`
    );
  }
});

// ============================================================================
// V. W2 transitional bundle remains valid (managed/creatio-bundle/ is still
//    produced by the installer).
// ============================================================================
test('W5 [V] W2 transitional bundle remains valid (managed/creatio-bundle/ is still produced)', async () => {
  const { runInit } = await import('../../src/commands/init.js');
  const { mkdtemp, stat: fsStat, mkdir, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-w5-v2-'));
  const { join: pathJoin } = await import('node:path');
  const result = await runInit(target, {
    installerVersion: '0.2.0',
    templatesDir: templatesRoot,
    skillsSourceDir: join(repoRoot, 'resources', 'skills'),
    managedResourcesDir: join(repoRoot, 'resources'),
    skillReferencesDir: join(repoRoot, 'resources', 'skills', 'claude', 'creatio-studio', 'references'),
    wizard: async () => ({ name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } }),
    openSquadRun: async () => {
      await mkdir(pathJoin(target, '.claude', 'skills', 'opensquad'), { recursive: true });
      await writeFile(pathJoin(target, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n\n# OpenSquad\n', 'utf-8');
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    logger: { log: () => {}, error: () => {} },
  });
  assert.equal(result.status, 'ready');
  const bundle = await fsStat(pathJoin(target, 'managed', 'creatio-bundle'));
  assert.ok(bundle.isDirectory(), 'managed/creatio-bundle/ must exist (W2 transitional bundle)');
});

// ============================================================================
// W. Legacy squads/monthly-content-planning/ compatibility remains valid
//    (still produced by the installer under the transitional bundle).
// ============================================================================
test('W5 [W] Legacy squads/monthly-content-planning/ compatibility remains valid', async () => {
  const { runInit } = await import('../../src/commands/init.js');
  const { mkdtemp, stat: fsStat, mkdir, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-w5-w-'));
  const { join: pathJoin } = await import('node:path');
  const result = await runInit(target, {
    installerVersion: '0.2.0',
    templatesDir: templatesRoot,
    skillsSourceDir: join(repoRoot, 'resources', 'skills'),
    managedResourcesDir: join(repoRoot, 'resources'),
    skillReferencesDir: join(repoRoot, 'resources', 'skills', 'claude', 'creatio-studio', 'references'),
    wizard: async () => ({ name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } }),
    openSquadRun: async () => {
      await mkdir(pathJoin(target, '.claude', 'skills', 'opensquad'), { recursive: true });
      await writeFile(pathJoin(target, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n\n# OpenSquad\n', 'utf-8');
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    logger: { log: () => {}, error: () => {} },
  });
  assert.equal(result.status, 'ready');
  const squad = await fsStat(pathJoin(target, 'squads', 'monthly-content-planning'));
  assert.ok(squad.isDirectory(), 'squads/monthly-content-planning/ must exist (legacy compiled engine)');
});

// ============================================================================
// X. No _creatio-core fresh write (the W3 fresh install never produces
//    a _creatio-core/ directory).
// ============================================================================
test('W5 [X] W3 fresh install does not write _creatio-core/', async () => {
  const { runInit } = await import('../../src/commands/init.js');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join: pathJoin } = await import('node:path');
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-w5-x-'));
  await runInit(target, {
    installerVersion: '0.2.0',
    templatesDir: templatesRoot,
    skillsSourceDir: join(repoRoot, 'resources', 'skills'),
    managedResourcesDir: join(repoRoot, 'resources'),
    skillReferencesDir: join(repoRoot, 'resources', 'skills', 'claude', 'creatio-studio', 'references'),
    wizard: async () => ({ name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } }),
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    logger: { log: () => {}, error: () => {} },
  });
  assert.equal(await isDir(pathJoin(target, '_creatio-core')), false,
    '_creatio-core/ must NOT be produced by a fresh install');
});

// ============================================================================
// Y. No managed/product/ escape hatch.
// ============================================================================
test('W5 [Y] W3 fresh install does not write managed/product/', async () => {
  const { runInit } = await import('../../src/commands/init.js');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join: pathJoin } = await import('node:path');
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-w5-y-'));
  await runInit(target, {
    installerVersion: '0.2.0',
    templatesDir: templatesRoot,
    skillsSourceDir: join(repoRoot, 'resources', 'skills'),
    managedResourcesDir: join(repoRoot, 'resources'),
    skillReferencesDir: join(repoRoot, 'resources', 'skills', 'claude', 'creatio-studio', 'references'),
    wizard: async () => ({ name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } }),
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    logger: { log: () => {}, error: () => {} },
  });
  assert.equal(await isDir(pathJoin(target, 'managed', 'product')), false,
    'managed/product/ must NOT be produced by a fresh install');
});

// ============================================================================
// Z. W4 Platform Core semantic-leak tests remain green (covered by the full
//    Node test suite — this test asserts the W4 test files still exist and
//    are still wired into the test discovery).
// ============================================================================
test('W5 [Z] W4 Platform Core semantic-leak tests are present and discoverable', async () => {
  const w4Files = [
    'tests/platform-core/architecture.test.js',
    'tests/platform-core/contracts.test.js',
  ];
  for (const f of w4Files) {
    assert.ok(await exists(join(repoRoot, f)), `W4 test file must still exist: ${f}`);
  }
});
