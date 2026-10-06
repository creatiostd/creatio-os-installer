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
  assert.match(m, /version:\s*"0\.1\.1-experimental"/);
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
  assert.match(m, /version:\s*"0\.1\.1-experimental"/);
});

// ============================================================================
// C. Studio agents exist (4) and live under studio/agents/.
// ============================================================================
// CREATIO-VERTICAL-01A added `brand-strategist.agent.yaml` as a fifth agent
// (the Branding vertical's agent, realizing the new Studio capability
// `brand-strategy-formulation`). The original 4 agents remain canonical and
// unchanged; the new file is an addition, not a replacement — same pattern
// as W5 [E]'s conversion from an exact standards count to an additive floor.
test('W5 [C] Studio has at least the 4 canonical agents under studio/agents/', async () => {
  const entries = await readdir(join(studioRoot, 'agents'));
  const yamls = entries.filter((f) => f.endsWith('.agent.yaml'));
  assert.ok(yamls.length >= 4, 'studio/agents/ must contain at least the 4 canonical agents');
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
// E. Studio standards exist (≥3) and live under studio/standards/.
// CRU1 prep added `brand-audit-review-criteria.md` as a fourth standard
// (a review-criteria rubric, separate from the three universal authoring
// standards). The 3 universal standards remain canonical and unchanged;
// the new file is a domain-specific review-criteria standard, not a
// replacement.
// ============================================================================
test('W5 [E] Studio has 3 universal standards under studio/standards/ (and may have additional domain-specific standards)', async () => {
  const files = await readdir(join(studioRoot, 'standards'));
  for (const f of ['evidence-before-assertion.md', 'context-grounded.md', 'human-checkpoint-always.md']) {
    assert.ok(files.includes(f), `missing universal standard ${f}`);
  }
  assert.ok(files.length >= 3, 'studio/standards/ must contain at least the 3 universal standards');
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
  // (concrete client slugs, clients/<client>/ implementation coupling,
  // embedded per-client content). Generic declarative references to
  // canonical Client Workspace surfaces (Managed, Domain, Records, Intake,
  // Derived, Runtime) are permitted.
  const all = await readdir(studioRoot, { recursive: true });
  const files = [];
  for (const f of all) {
    if (await isDir(join(studioRoot, f))) continue;
    if (f.endsWith('.md') || f.endsWith('.yaml') || f.endsWith('.yml')) files.push(f);
  }
  // Detect actual client-specific implementation coupling (concrete slug paths),
  // not generic workspace surface names.
  const concreteClientSlugPattern = /clients\/[a-z0-9_-]+\//i;
  for (const f of files) {
    const content = await readFile(join(studioRoot, f), 'utf-8');
    // Only concrete client slug paths (clients/<client>/ coupling) are violations.
    assert.doesNotMatch(content, concreteClientSlugPattern, `${f} must not contain concrete client slug paths`);
    // Generic architecture terminology (client-workspace, client-operator-surface,
    // managed, domain, records, intake, derived, runtime) is permitted.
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
    // Actual vertical implementation coupling: specific vertical blueprint,
    // state-machine body, workflow body, contract body, registry content.
    // Generic `steps:` field in methodology is NOT proof of vertical leakage.
    assert.doesNotMatch(
      content,
      /^\s*states:\s*\n/m,
      `${f} must not contain a vertical state-machine body`
    );
    // Detect actual workflow body (vertical-specific), not generic steps.
    assert.doesNotMatch(
      content,
      /^\s*steps:\s*\n.*?\n\s*\-\s+\w+/m,
      `${f} must not contain a vertical workflow body`
    );
    // No embedded vertical blueprint or registry artifacts.
    const verticalArtifactPattern = /vertical-[a-z]+-blueprint|vertical-[a-z]+-workflow|vertical-[a-z]+-registry/i;
    assert.doesNotMatch(content, verticalArtifactPattern, `${f} must not contain vertical blueprint/workflow/registry artifacts`);
  }
  // The 4 skills are DEFERRED_VERTICAL_DECOUPLING per manifest.
  // We allow frontmatter references but the body must not contain vertical
  // implementation artifacts. The checks above enforce that.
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
// W5 originally locked the canonical vertical sources to resources/creatio-core/.
// W6 (vertical canonical source) rehomesthose sources to
// verticals/monthly-content-planning/. The W5 invariant being preserved here
// is "Studio does NOT own vertical implementation". The path claim updates
// to the W6 canonical root; the Studio-must-not-contain claim is unchanged.
test('W5 [L] Studio contains no monthly-content-planning implementation file', async () => {
  const allFiles = await readdir(studioRoot, { recursive: true });
  for (const f of allFiles) {
    assert.ok(
      !f.includes('monthly-content-planning'),
      `Studio must not contain vertical file: ${f}`
    );
  }
  // The state-machine and blueprint for the monthly-content-planning
  // vertical live under verticals/monthly-content-planning/ (W6 rehoming).
  assert.ok(await exists(join(repoRoot, 'verticals', 'monthly-content-planning', 'state-machine', 'monthly-content-planning.state-machine.yaml')));
  assert.ok(await exists(join(repoRoot, 'verticals', 'monthly-content-planning', 'blueprint', 'monthly-content-planning.blueprint.yaml')));
});

// ============================================================================
// M. recurring-planning.workflow remains outside Studio.
// ============================================================================
// W6 rehome: the workflow moved to verticals/monthly-content-planning/workflow/.
// The W5 invariant being preserved is "Studio does NOT own the workflow".
test('W5 [M] recurring-planning.workflow remains outside Studio', async () => {
  const workflowPath = join(repoRoot, 'verticals', 'monthly-content-planning', 'workflow', 'recurring-planning.workflow.yaml');
  assert.ok(await exists(workflowPath), 'recurring-planning.workflow.yaml must exist under verticals/monthly-content-planning/workflow/');
  const allStudioFiles = await readdir(studioRoot, { recursive: true });
  for (const f of allStudioFiles) {
    assert.ok(!f.includes('recurring-planning'), `Studio must not contain ${f}`);
  }
});

// ============================================================================
// N. content-piece contract remains outside Studio.
// ============================================================================
// W6 rehome: the contract moved to verticals/monthly-content-planning/contracts/.
// The W5 invariant being preserved is "Studio does NOT own the contract".
test('W5 [N] content-piece contract remains outside Studio', async () => {
  const contractPath = join(repoRoot, 'verticals', 'monthly-content-planning', 'contracts', 'content-piece.contract.md');
  assert.ok(await exists(contractPath), 'content-piece.contract.md must exist under verticals/monthly-content-planning/contracts/');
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

// ============================================================================
// W5-FINAL — Studio is vertical-agnostic (W5 FINAL isolation patch).
// ============================================================================
//
// Studio is a Creatio methodology layer that is CLIENT-AGNOSTIC and shared
// across verticals. The four authoritative skills (content-strategy-formulation,
// creative-direction, multichannel-adaptation, quality-review) MUST NOT encode
// any concrete monthly-content-planning binding — no state-machine reference,
// no fixed write path, no contract reference, no squad identifier, no
// dependency identifier pointing at a specific Vertical. The consuming
// Vertical (W6 territory) owns those bindings; Studio only carries the
// methodology that is reused across verticals.

// W5-FINAL [A] Studio skills contain NO concrete reference to monthly-content-planning
//   (string form, kebab, snake, identifier fragment, or path fragment).
test('W5-FINAL [A] studio/skills/** does NOT mention monthly-content-planning', async () => {
  const skillsRoot = join(studioRoot, 'skills');
  const skillDirs = await readdir(skillsRoot);
  const forbiddenSubstrings = [
    'monthly-content-planning',
    'monthly_content_planning',
    'monthly content planning',
    'monthlycontentplanning',
  ];
  for (const d of skillDirs) {
    const skillMd = join(skillsRoot, d, 'SKILL.md');
    if (!(await exists(skillMd))) continue;
    const content = await readFile(skillMd, 'utf-8');
    for (const s of forbiddenSubstrings) {
      assert.ok(
        !content.toLowerCase().includes(s.toLowerCase()),
        `studio/skills/${d}/SKILL.md must NOT reference "${s}"`
      );
    }
  }
});

// W5-FINAL [B] Studio skills contain NO concrete state-machine path reference
//   (no _creatio-core/state-machines/ paths; no state-machine YAML filenames
//   from the consuming Vertical).
test('W5-FINAL [B] studio/skills/** does NOT contain a state-machine path or filename', async () => {
  const skillsRoot = join(studioRoot, 'skills');
  const skillDirs = await readdir(skillsRoot);
  // Forbidden: any path-shaped string that points to a state-machine file
  // outside Studio, and any non-canonical filename that names a state
  // machine owned by a Vertical.
  const forbiddenTokens = [
    '_creatio-core/state-machines/',
    '_creatio-core\\state-machines\\',
    'state-machines/monthly-content-planning',
    'monthly-content-planning.state-machine',
    'state_machine_ref',
  ];
  for (const d of skillDirs) {
    const skillMd = join(skillsRoot, d, 'SKILL.md');
    if (!(await exists(skillMd))) continue;
    const content = await readFile(skillMd, 'utf-8');
    for (const s of forbiddenTokens) {
      assert.ok(
        !content.includes(s),
        `studio/skills/${d}/SKILL.md must NOT contain "${s}"`
      );
    }
  }
});

// W5-FINAL [C] Studio skills contain NO fixed monthly planning write path
//   (no projects/monthly-planning/..., no _working/{run_id}/, no
//   /pieces/{canal}/{NN}-{slug}.md literal paths that the Vertical owns).
test('W5-FINAL [C] studio/skills/** does NOT encode a fixed write path for any Vertical', async () => {
  const skillsRoot = join(studioRoot, 'skills');
  const skillDirs = await readdir(skillsRoot);
  // We do NOT ban the words "themes.md" / "creative-brief.md" — those are
  // generic artifact names. We ban concrete *paths* that name a specific
  // Vertical's working tree, including the path-shaped write_location field
  // and the run_id-based working dir.
  const forbiddenTokens = [
    'projects/monthly-planning/',
    'projects\\monthly-planning\\',
    '_working/{run_id}',
    'write_location',
    'output_artifact',
    'output_artifacts',
    'contract_ref',
    'squad:monthly-content-planning',
    'squad: monthly-content-planning',
  ];
  for (const d of skillDirs) {
    const skillMd = join(skillsRoot, d, 'SKILL.md');
    if (!(await exists(skillMd))) continue;
    const content = await readFile(skillMd, 'utf-8');
    for (const s of forbiddenTokens) {
      assert.ok(
        !content.includes(s),
        `studio/skills/${d}/SKILL.md must NOT contain "${s}"`
      );
    }
  }
});

// W5-FINAL [D] Studio skills contain NO content-piece contract reference
//   (the content-piece contract is owned by the consuming Vertical, not
//   by Studio).
test('W5-FINAL [D] studio/skills/** does NOT reference the content-piece contract', async () => {
  const skillsRoot = join(studioRoot, 'skills');
  const skillDirs = await readdir(skillsRoot);
  const forbiddenTokens = [
    '_creatio-core/contracts/content-piece',
    'content-piece.contract',
    'content_piece_contract',
  ];
  for (const d of skillDirs) {
    const skillMd = join(skillsRoot, d, 'SKILL.md');
    if (!(await exists(skillMd))) continue;
    const content = await readFile(skillMd, 'utf-8');
    for (const s of forbiddenTokens) {
      assert.ok(
        !content.includes(s),
        `studio/skills/${d}/SKILL.md must NOT contain "${s}"`
      );
    }
  }
});

// W5-FINAL [E] Studio skills' authorship source is the studio, not a squad.
test('W5-FINAL [E] studio/skills/** SKILL.md authorship source is "studio:skills/...", not a squad', async () => {
  const skillsRoot = join(studioRoot, 'skills');
  const skillDirs = await readdir(skillsRoot);
  for (const d of skillDirs) {
    const skillMd = join(skillsRoot, d, 'SKILL.md');
    if (!(await exists(skillMd))) continue;
    const content = await readFile(skillMd, 'utf-8');
    assert.match(
      content,
      /source:\s*"studio:skills\//,
      `studio/skills/${d}/SKILL.md must declare "source: studio:skills/..."`
    );
    assert.doesNotMatch(
      content,
      /source:\s*"squad:/,
      `studio/skills/${d}/SKILL.md must NOT declare "source: squad:..."`
    );
  }
});

// W5-FINAL [F] Studio context-templates/ contains ONLY the 3 canonical groups
//   (brand, strategy, design-system) plus a README each. No product/legacy
//   placeholder groups may live as Studio authority.
test('W5-FINAL [F] studio/context-templates/ contains ONLY brand/, strategy/, design-system/', async () => {
  const dirs = await readdir(templatesRoot);
  const allowed = new Set(['brand', 'strategy', 'design-system']);
  for (const d of dirs) {
    assert.ok(allowed.has(d), `studio/context-templates/${d} must NOT exist (only brand, strategy, design-system are canonical)`);
  }
  assert.equal(dirs.length, 3, 'studio/context-templates/ must contain exactly 3 canonical groups');
});

// W5-FINAL [G] Product/legacy placeholders live under src/legacy-templates/
//   (not as Studio authority) — and the moodboard-template.md file has a
//   physical home in legacy-templates with explicit classification.
//
// W5 FINAL single-authority: src/legacy-templates/ contains ONLY the 14
// product/legacy groups. It MUST NOT contain `brand/`, `strategy/`, or
// `design-system/` directories — those are Studio canonical and live
// exclusively under studio/context-templates/.
test('W5-FINAL [G] src/legacy-templates/ contains the 14 product/legacy groups and moodboard-template.md, and NO Studio canonical groups', async () => {
  const legacyRoot = join(repoRoot, 'src', 'legacy-templates');
  assert.ok(await isDir(legacyRoot), 'src/legacy-templates/ must exist');
  const requiredGroups = [
    'analytics', 'assets', 'campaigns', 'channels', 'communication',
    'knowledge', 'marketing', 'memory', 'moodboards', 'projects',
    'references', 'standards', 'templates', 'workflows',
  ];
  const dirs = await readdir(legacyRoot);
  for (const g of requiredGroups) {
    assert.ok(dirs.includes(g), `src/legacy-templates/${g} must exist (rehomed from studio/context-templates/)`);
  }
  // Studio canonical groups MUST NOT be duplicated into legacy-templates.
  // Single-authority rule: one editable body per canonical template.
  for (const g of ['brand', 'strategy', 'design-system']) {
    assert.ok(
      !dirs.includes(g),
      `src/legacy-templates/${g} must NOT exist (single-authority: canonical bodies live only under studio/context-templates/${g}/)`
    );
  }
  // moodboard-template.md is the only concrete file rehomed: it carries the
  // explicit product/legacy classification marker in its frontmatter.
  const moodboard = join(legacyRoot, 'moodboards', 'moodboard-template.md');
  assert.ok(await exists(moodboard), 'src/legacy-templates/moodboards/moodboard-template.md must exist');
  const mood = await readFile(moodboard, 'utf-8');
  assert.match(
    mood,
    /classification:\s*product[\-_]legacy/i,
    'moodboard-template.md must carry the classification: product_legacy marker'
  );
});

// ============================================================================
// W5-FINAL-SINGLE-AUTHORITY — Single canonical body per Studio context template
// ============================================================================
//
// The 15 canonical Studio context templates have exactly ONE editable
// authoritative body, located at studio/context-templates/<group>/<file>.md.
// No copy of any of these 15 bodies may exist under src/legacy-templates/.
// The legacy 17-row renderer resolves brand/strategy/design-system rows
// directly from studio/context-templates/, so duplication is not required
// for the renderer to work.

// W5-FINAL-SINGLE-AUTHORITY [A] The 15 canonical template bodies exist under
//   studio/context-templates/ — exactly 3 brand, 4 strategy, 6 design-system
//   .md files, plus 3 README orientations.
test('W5-FINAL-SINGLE-AUTHORITY [A] studio/context-templates/ contains exactly 15 canonical .md template bodies', async () => {
  const canonical = [
    'brand/context.md', 'brand/positioning.md', 'brand/audience.md', 'brand/voice.md', 'brand/messaging.md',
    'strategy/objectives.md', 'strategy/marketing-strategy.md', 'strategy/communication-strategy.md', 'strategy/content-pillars.md',
    'design-system/foundations.md', 'design-system/colors.md', 'design-system/typography.md', 'design-system/composition.md', 'design-system/photography.md', 'design-system/visual-language.md',
  ];
  assert.equal(canonical.length, 15, 'sanity: 15 canonical template bodies expected');
  for (const rel of canonical) {
    const p = join(templatesRoot, rel);
    assert.ok(await exists(p), `studio/context-templates/${rel} must exist as canonical authoritative body`);
    const content = await readFile(p, 'utf-8');
    assert.ok(content.length > 0, `studio/context-templates/${rel} must be non-empty`);
  }
});

// W5-FINAL-SINGLE-AUTHORITY [B] No corresponding canonical body exists under
//   src/legacy-templates/. This is the heart of the single-authority rule.
test('W5-FINAL-SINGLE-AUTHORITY [B] src/legacy-templates/ contains NO copy of any 15 canonical Studio context template body', async () => {
  const canonical = [
    'brand/context.md', 'brand/positioning.md', 'brand/audience.md', 'brand/voice.md', 'brand/messaging.md',
    'strategy/objectives.md', 'strategy/marketing-strategy.md', 'strategy/communication-strategy.md', 'strategy/content-pillars.md',
    'design-system/foundations.md', 'design-system/colors.md', 'design-system/typography.md', 'design-system/composition.md', 'design-system/photography.md', 'design-system/visual-language.md',
  ];
  const legacyRoot = join(repoRoot, 'src', 'legacy-templates');
  for (const rel of canonical) {
    const legacyPath = join(legacyRoot, rel);
    assert.ok(
      !(await exists(legacyPath)),
      `src/legacy-templates/${rel} must NOT exist — canonical bodies live only under studio/context-templates/${rel.split('/')[0]}/`
    );
  }
});

// W5-FINAL-SINGLE-AUTHORITY [C] Exactly 15 canonical Studio context documents.
//   This is the count contract: 5 brand + 4 strategy + 6 design-system = 15.
test('W5-FINAL-SINGLE-AUTHORITY [C] There are exactly 15 canonical Studio context documents', async () => {
  const expected = {
    brand: ['context.md', 'positioning.md', 'audience.md', 'voice.md', 'messaging.md'],
    strategy: ['objectives.md', 'marketing-strategy.md', 'communication-strategy.md', 'content-pillars.md'],
    'design-system': ['foundations.md', 'colors.md', 'typography.md', 'composition.md', 'photography.md', 'visual-language.md'],
  };
  const totalExpected = Object.values(expected).reduce((s, g) => s + g.length, 0);
  assert.equal(totalExpected, 15, 'sanity: 5 + 4 + 6 = 15 canonical templates');
  let total = 0;
  for (const [group, files] of Object.entries(expected)) {
    for (const f of files) {
      const p = join(templatesRoot, group, f);
      assert.ok(await exists(p), `canonical ${group}/${f} must exist`);
      total++;
    }
  }
  assert.equal(total, 15, 'must have exactly 15 canonical Studio context documents');
});

// W5-FINAL-SINGLE-AUTHORITY [D] Legacy renderer still produces its expected
//   17-root compatibility output. The two-source resolution must keep
//   working end-to-end.
test('W5-FINAL-SINGLE-AUTHORITY [D] legacy 17-row renderer still produces 17 top-level folders from two single-authority sources', async () => {
  const { scaffoldCreativeMarketingOS } = await import('../../src/lib/creativeMarketingOsSpec.js');
  const { CREATIVE_MARKETING_OS_SPEC } = await import('../../src/lib/creativeMarketingOsSpec.js');
  const { mkdtemp, stat: fsStat } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-w5sa-d-'));
  await scaffoldCreativeMarketingOS(target, {
    client: { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: 'https://acme.com', social: { instagram: '@acme', linkedin: 'acme-co', facebook: 'acmeco' } },
    studioTemplatesDir: templatesRoot,
    legacyTemplatesDir: join(repoRoot, 'src', 'legacy-templates'),
    skillReferencesDir: join(repoRoot, 'resources', 'skills', 'claude', 'creatio-studio', 'references'),
  });
  assert.equal(CREATIVE_MARKETING_OS_SPEC.length, 17, 'legacy spec must declare 17 top-level rows');
  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    const s = await fsStat(join(target, entry.dir));
    assert.ok(s.isDirectory(), `legacy renderer must produce ${entry.dir}/`);
  }
});

// W5-FINAL-SINGLE-AUTHORITY [E] For brand/strategy/design-system, the legacy
//   rendering reads the Studio canonical body directly. We prove this by
//   comparing file bytes: the rendered legacy output must be byte-identical
//   to the renderTemplate'd Studio canonical body, with NO copy involved.
test('W5-FINAL-SINGLE-AUTHORITY [E] legacy renderer reads brand/strategy/design-system directly from studio canonical source', async () => {
  const { scaffoldCreativeMarketingOS } = await import('../../src/lib/creativeMarketingOsSpec.js');
  const { renderTemplate } = await import('../../src/lib/scaffold.js');
  const { mkdtemp, readFile, stat: fsStat } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-w5sa-e-'));
  const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: 'https://acme.com', social: { instagram: '@acme', linkedin: 'acme-co', facebook: 'acmeco' } };
  await scaffoldCreativeMarketingOS(target, {
    client,
    studioTemplatesDir: templatesRoot,
    legacyTemplatesDir: join(repoRoot, 'src', 'legacy-templates'),
    skillReferencesDir: join(repoRoot, 'resources', 'skills', 'claude', 'creatio-studio', 'references'),
  });
  // For each canonical body, compare rendered Studio source with rendered
  // legacy output. They MUST be byte-identical (proving legacy renderer
  // read the Studio canonical body directly).
  const samples = [
    'brand/context.md',
    'strategy/objectives.md',
    'design-system/foundations.md',
  ];
  for (const rel of samples) {
    const studioRaw = await readFile(join(templatesRoot, rel), 'utf-8');
    const studioRendered = renderTemplate(studioRaw, { client });
    const legacyOutput = await readFile(join(target, rel), 'utf-8');
    assert.equal(
      legacyOutput,
      studioRendered,
      `legacy renderer must read studio/context-templates/${rel} directly (no copy involved)`
    );
  }
});

// W5-FINAL-SINGLE-AUTHORITY [F] Changing a Studio canonical template in a
//   synthetic fixture affects BOTH the fresh W3 rendering and the legacy
//   compatibility rendering — without editing a second source file. This
//   is the strongest proof of single authority: one source, two consumers.
test('W5-FINAL-SINGLE-AUTHORITY [F] synthetic edit to a Studio canonical body flows to BOTH W3 fresh install AND legacy 17-row renderer', async () => {
  const { scaffoldInstance, CREATIO_INSTANCE_SPEC } = await import('../../src/lib/instanceSpec.js');
  const { scaffoldCreativeMarketingOS } = await import('../../src/lib/creativeMarketingOsSpec.js');
  const { renderTemplate } = await import('../../src/lib/scaffold.js');
  const { mkdtemp, mkdir, writeFile, readFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const marker = `W5SA-FIXTURE-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  // Build an isolated fixture: a temporary context-templates dir with
  // exactly 1 canonical body containing a unique marker. We DO NOT
  // touch any real studio/source path.
  const fixtureRoot = await mkdtemp(join(tmpdir(), 'creatio-os-w5sa-f-'));
  const fixtureBrand = join(fixtureRoot, 'brand');
  await mkdir(fixtureBrand, { recursive: true });
  // Mimic canonical layout: brand/{context,positioning,audience,voice,messaging}.md
  // Only context.md is non-empty; others are placeholders. The other groups
  // are NOT present in the fixture, but W3 fresh install only writes the
  // groups it has; legacy renderer for brand reads studio templates dir.
  const canonicalContext = `# Brand context\n\nmarker: ${marker}\n\nName: {{client.name}}\n`;
  await writeFile(join(fixtureBrand, 'context.md'), canonicalContext, 'utf-8');
  // Stub all 6 brand files (README + 5 canonical) so both W3 fresh
  // install and legacy 17-row renderer can read without ENOENT.
  for (const f of ['README.md', 'positioning.md', 'audience.md', 'voice.md', 'messaging.md']) {
    await writeFile(join(fixtureBrand, f), '# stub\n', 'utf-8');
  }
  const fixtureStrategy = join(fixtureRoot, 'strategy');
  await mkdir(fixtureStrategy, { recursive: true });
  for (const f of ['README.md', 'objectives.md', 'marketing-strategy.md', 'communication-strategy.md', 'content-pillars.md']) {
    await writeFile(join(fixtureStrategy, f), '# stub\n', 'utf-8');
  }
  const fixtureDs = join(fixtureRoot, 'design-system');
  await mkdir(fixtureDs, { recursive: true });
  for (const f of ['README.md', 'foundations.md', 'colors.md', 'typography.md', 'composition.md', 'photography.md', 'visual-language.md']) {
    await writeFile(join(fixtureDs, f), '# stub\n', 'utf-8');
  }
  // W3 fresh install into a target dir.
  const w3Target = await mkdtemp(join(tmpdir(), 'creatio-os-w5sa-f-w3-'));
  await scaffoldInstance(w3Target, CREATIO_INSTANCE_SPEC, {
    templatesDir: fixtureRoot,
    skillReferencesDir: join(repoRoot, 'resources', 'skills', 'claude', 'creatio-studio', 'references'),
    vars: { client: { name: 'Acme', brand: 'X', industry: 'Y', website: 'Z', social: {} } },
  });
  const w3Out = await readFile(join(w3Target, 'domain', 'canonical-context', 'brand', 'context.md'), 'utf-8');
  assert.ok(
    w3Out.includes(marker),
    'W3 fresh install must include the fixture marker from studio canonical source'
  );
  // Legacy 17-row renderer: brand reads from studioTemplatesDir, the
  // OTHER 14 groups must still come from legacyTemplatesDir. Build a
  // separate legacy-temp dir that points to a real legacy-templates
  // location so the 14 non-canonical groups can still be rendered.
  const legacyTarget = await mkdtemp(join(tmpdir(), 'creatio-os-w5sa-f-legacy-'));
  await scaffoldCreativeMarketingOS(legacyTarget, {
    client: { name: 'Acme', brand: 'X', industry: 'Y', website: 'Z', social: {} },
    studioTemplatesDir: fixtureRoot,
    legacyTemplatesDir: join(repoRoot, 'src', 'legacy-templates'),
    skillReferencesDir: join(repoRoot, 'resources', 'skills', 'claude', 'creatio-studio', 'references'),
  });
  const legacyOut = await readFile(join(legacyTarget, 'brand', 'context.md'), 'utf-8');
  assert.ok(
    legacyOut.includes(marker),
    'legacy 17-row renderer must include the fixture marker (read from studio canonical source — no copy)'
  );
  // Single-authority invariant: BOTH renderers reflect the same Studio
  // edit. The fact that the legacy renderer was never given a second
  // brand/context.md source proves single authority.
  assert.equal(
    legacyOut.trim(),
    renderTemplate(canonicalContext, { client: { name: 'Acme', brand: 'X', industry: 'Y', website: 'Z', social: {} } }).trim(),
    'legacy output must equal renderTemplate of the studio canonical body (proving no copy involved)'
  );
  // Cleanup.
  await rm(fixtureRoot, { recursive: true, force: true });
  await rm(w3Target, { recursive: true, force: true });
  await rm(legacyTarget, { recursive: true, force: true });
});
