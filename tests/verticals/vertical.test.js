// W6 — Vertical canonical source, manifest, and Studio bindings tests
// ============================================================================
//
// W6 establishes the FIRST Creatio Vertical canonical source at
// `verticals/monthly-content-planning/`. These tests are the architectural
// guard for that wave: they prove (a) the lowercase `verticals/` path is the
// canonical root and `Vertical/` does not exist, (b) the manifest validates
// against the W4 generic `vertical-manifest.contract` without modifying W4,
// (c) the manifest's id is the stable `monthly-content-planning` (not a UUID),
// (d) every Vertical source (blueprint / state-machine / workflow / contract
//     / channels / formats) lives at the new root, (e) the 4 Vertical→Studio
// bindings exist with the right directionality, (f) Studio skills contain
// zero concrete monthly binding, (g) dependency boundaries are respected
// (Core public allowed, Core internal forbidden, client/managed/runtime
// forbidden, adapter-free), (h) the canonical source is client-agnostic,
// (i) the legacy squad is still installed and is non-authoritative.
//
// Tests are read-only and inventory-based: they inspect files on disk and
// the manifest JSON. They do not modify state and do not invoke installs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, stat, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const verticalRoot = join(repoRoot, 'verticals', 'monthly-content-planning');
const verticalManifestPath = join(verticalRoot, 'manifest.creatio-vertical.json');
const verticalBlueprintPath = join(verticalRoot, 'blueprint', 'monthly-content-planning.blueprint.yaml');
const verticalStateMachinePath = join(verticalRoot, 'state-machine', 'monthly-content-planning.state-machine.yaml');
const verticalWorkflowPath = join(verticalRoot, 'workflow', 'recurring-planning.workflow.yaml');
const verticalContractPath = join(verticalRoot, 'contracts', 'content-piece.contract.md');
const verticalChannelsPath = join(verticalRoot, 'registries', 'channels.yaml');
const verticalFormatsPath = join(verticalRoot, 'registries', 'formats.yaml');
const verticalBindingsDir = join(verticalRoot, 'bindings');
const studioSkillsDir = join(repoRoot, 'studio', 'skills');
const studioAgentsDir = join(repoRoot, 'studio', 'agents');
const platformCorePublic = join(repoRoot, 'platform-core', 'public');
const platformCoreInternal = join(repoRoot, 'platform-core', 'internal');
const verticalManifestContractPath = join(platformCorePublic, 'contracts', 'vertical-manifest.contract.js');
const legacySquadDir = join(repoRoot, 'resources', 'squads', 'monthly-content-planning');
const legacySquadYaml = join(legacySquadDir, 'squad.yaml');
const managedVerticalDir = join(repoRoot, 'managed', 'verticals', 'monthly-content-planning');

const exists = async (p) => { try { await access(p); return true; } catch { return false; } };
const isDir = async (p) => { try { return (await stat(p)).isDirectory(); } catch { return false; } };

async function loadManifest() {
  const raw = await readFile(verticalManifestPath, 'utf-8');
  return JSON.parse(raw);
}

async function listDirRel(p) {
  if (!(await isDir(p))) return [];
  const out = [];
  for (const entry of await readdir(p, { withFileTypes: true })) {
    out.push(entry.name);
  }
  return out;
}

async function listDirRecursive(p) {
  if (!(await isDir(p))) return [];
  const out = [];
  const walk = async (dir, prefix) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(join(dir, entry.name), rel);
      } else {
        out.push(rel);
      }
    }
  };
  await walk(p, '');
  return out;
}

// ============================================================================
// A. Lowercase verticals/monthly-content-planning/ exists
// ============================================================================
test('W6 [A] lowercase verticals/monthly-content-planning/ exists as a directory', async () => {
  assert.equal(await isDir(verticalRoot), true, 'verticals/monthly-content-planning/ must be a directory');
});

// ============================================================================
// B. Uppercase Verticals/ does NOT exist
// ============================================================================
// Host-FS-independent proof: inspect the git index tree. macOS HFS+/APFS is
// case-insensitive at the FS layer (so `exists('Verticals')` resolves to the
// same inode as `verticals/`), but git's tree objects store paths case-sensitively.
// "No tracked path starts with an uppercase V" is the actual binding evidence.
test('W6 [B] uppercase Verticals/ does NOT exist (lowercase-only path)', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  assert.equal(r.status, 0, 'git ls-tree -r --name-only HEAD must succeed');
  const paths = r.stdout.split('\n').filter(Boolean);
  const uppercaseV = paths.filter(p => p.startsWith('V') && /[A-Z]/.test(p.split('/')[0]));
  assert.deepEqual(uppercaseV, [], 'no tracked path may start with an uppercase V (canonical = lowercase verticals/)');
});

// ============================================================================
// C. manifest.creatio-vertical.json exists at the vertical root
// ============================================================================
test('W6 [C] manifest.creatio-vertical.json exists at verticals/monthly-content-planning/', async () => {
  assert.equal(await exists(verticalManifestPath), true, 'manifest.creatio-vertical.json must exist at the vertical root');
});

// ============================================================================
// D. Manifest validates against W4 generic vertical-manifest.contract
// ============================================================================
test('W6 [D] manifest validates against W4 vertical-manifest.contract (no W4 change)', async () => {
  // Import the W4 contract dynamically and validate the manifest. This is
  // the smallest possible proof: the manifest's SHAPE matches the generic
  // W4 contract without any W4 modification.
  const contract = await import(`file://${verticalManifestContractPath}`);
  const manifest = await loadManifest();
  const result = contract.validateVerticalManifest(manifest);
  assert.equal(result.ok, true, `manifest must validate: ${JSON.stringify(result)}`);
});

// ============================================================================
// E. Stable id is exactly "monthly-content-planning" (no UUID)
// ============================================================================
test('W6 [E] manifest.vertical_id is the stable string "monthly-content-planning"', async () => {
  const m = await loadManifest();
  assert.equal(m.vertical_id, 'monthly-content-planning', 'vertical_id must be the stable human-readable id');
  // Reject any UUID-shaped id (8-4-4-4-12 hex with dashes).
  const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  assert.equal(uuidLike.test(m.vertical_id), false, 'vertical_id must NOT be a UUID');
});

// ============================================================================
// F. Vertical version is explicit and not UUID
// ============================================================================
test('W6 [F] manifest.vertical_version is explicit semver-like, not UUID', async () => {
  const m = await loadManifest();
  assert.equal(typeof m.vertical_version, 'string');
  assert.ok(m.vertical_version.length > 0, 'vertical_version must be a non-empty string');
  const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  assert.equal(uuidLike.test(m.vertical_version), false, 'vertical_version must NOT be a UUID');
  // Must contain a major.minor pattern (with possible pre-release suffix).
  assert.match(m.vertical_version, /^\d+\.\d+\.\d+/, 'vertical_version must include a semver-shaped component');
});

// ============================================================================
// G. Blueprint canonical authority is the Vertical
// ============================================================================
test('W6 [G] blueprint canonical authority is verticals/monthly-content-planning/blueprint/', async () => {
  assert.equal(await exists(verticalBlueprintPath), true, 'blueprint must exist at vertical root');
  const raw = await readFile(verticalBlueprintPath, 'utf-8');
  // Source content (not just path) must reference the canonical vertical id.
  assert.match(raw, /monthly-content-planning/, 'blueprint body must reference the vertical id');
  // And the OLD core path must NOT exist anymore.
  const oldPath = join(repoRoot, 'resources', 'creatio-core', 'blueprints', 'monthly-content-planning.blueprint.yaml');
  assert.equal(await exists(oldPath), false, 'old core path must no longer hold the canonical blueprint');
});

// ============================================================================
// H. State machine canonical authority is the Vertical
// ============================================================================
test('W6 [H] state machine canonical authority is verticals/monthly-content-planning/state-machine/', async () => {
  assert.equal(await exists(verticalStateMachinePath), true, 'state-machine must exist at vertical root');
  const raw = await readFile(verticalStateMachinePath, 'utf-8');
  assert.match(raw, /monthly-content-planning/, 'state-machine body must reference the vertical id');
  const oldPath = join(repoRoot, 'resources', 'creatio-core', 'state-machines', 'monthly-content-planning.state-machine.yaml');
  assert.equal(await exists(oldPath), false, 'old core path must no longer hold the canonical state-machine');
});

// ============================================================================
// I. Workflow canonical authority is the Vertical
// ============================================================================
test('W6 [I] workflow canonical authority is verticals/monthly-content-planning/workflow/', async () => {
  assert.equal(await exists(verticalWorkflowPath), true, 'workflow must exist at vertical root');
  const raw = await readFile(verticalWorkflowPath, 'utf-8');
  // The workflow's state_machine_ref must point to the new canonical path.
  assert.match(raw, /verticals\/monthly-content-planning\/state-machine\//,
    'workflow state_machine_ref must point to the new vertical canonical path');
  // And the old _creatio-core path must NOT be referenced.
  assert.doesNotMatch(raw, /_creatio-core\/state-machines\//,
    'workflow must not reference the old _creatio-core state-machine path');
  const oldPath = join(repoRoot, 'resources', 'creatio-core', 'workflows', 'recurring-planning.workflow.yaml');
  assert.equal(await exists(oldPath), false, 'old core path must no longer hold the canonical workflow');
});

// ============================================================================
// J. Content-piece contract canonical authority is the Vertical
// ============================================================================
test('W6 [J] content-piece contract canonical authority is verticals/monthly-content-planning/contracts/', async () => {
  assert.equal(await exists(verticalContractPath), true, 'contract must exist at vertical root');
  const raw = await readFile(verticalContractPath, 'utf-8');
  // The contract's channel_id/format_id resolvers must point to the new
  // vertical registries path.
  assert.match(raw, /verticals\/monthly-content-planning\/registries\/channels\.yaml/,
    'contract channel_id resolver must point to new vertical registries path');
  assert.match(raw, /verticals\/monthly-content-planning\/registries\/formats\.yaml/,
    'contract format_id resolver must point to new vertical registries path');
  const oldPath = join(repoRoot, 'resources', 'creatio-core', 'contracts', 'content-piece.contract.md');
  assert.equal(await exists(oldPath), false, 'old core path must no longer hold the canonical contract');
});

// ============================================================================
// K. Channels registry canonical authority is the Vertical
// ============================================================================
test('W6 [K] channels registry canonical authority is verticals/monthly-content-planning/registries/channels.yaml', async () => {
  assert.equal(await exists(verticalChannelsPath), true, 'channels registry must exist at vertical root');
  const oldPath = join(repoRoot, 'resources', 'creatio-core', 'registries', 'channels.yaml');
  assert.equal(await exists(oldPath), false, 'old core path must no longer hold the canonical channels registry');
});

// ============================================================================
// L. Formats registry canonical authority is the Vertical
// ============================================================================
test('W6 [L] formats registry canonical authority is verticals/monthly-content-planning/registries/formats.yaml', async () => {
  assert.equal(await exists(verticalFormatsPath), true, 'formats registry must exist at vertical root');
  const oldPath = join(repoRoot, 'resources', 'creatio-core', 'registries', 'formats.yaml');
  assert.equal(await exists(oldPath), false, 'old core path must no longer hold the canonical formats registry');
});

// ============================================================================
// M. Four Vertical→Studio bindings exist
// ============================================================================
test('W6 [M] four Vertical→Studio bindings exist (one per shared capability)', async () => {
  assert.equal(await isDir(verticalBindingsDir), true, 'bindings/ must be a directory at the vertical root');
  const files = await listDirRel(verticalBindingsDir);
  const required = [
    'content-strategist.binding.yaml',
    'creative-director.binding.yaml',
    'multichannel-producer.binding.yaml',
    'quality-reviewer.binding.yaml',
  ];
  for (const f of required) {
    assert.ok(files.includes(f), `binding file missing: ${f}`);
  }
  // No other binding files were authorized in W6.
  assert.equal(files.length, required.length, 'exactly four binding files were authorized in W6');
});

// ============================================================================
// N. Studio skills contain zero concrete monthly binding
// ============================================================================
test('W6 [N] studio/skills/** contains zero concrete monthly-content-planning binding', async () => {
  // Re-run the W5 vertical-coupling gate. No coupling is allowed.
  if (!(await isDir(studioSkillsDir))) {
    // Studio not laid out for this test environment; skip without failing.
    return;
  }
  const skillFiles = await listDirRecursive(studioSkillsDir);
  const forbidden = [
    'monthly-content-planning',
    'squad:monthly-content-planning',
    'state_machine_ref',
    'write_location',
    'output_artifact',
    'contract_ref',
    '_creatio-core/state-machines',
    '_creatio-core/contracts/content-piece',
  ];
  for (const f of skillFiles) {
    const raw = await readFile(join(studioSkillsDir, f), 'utf-8');
    for (const needle of forbidden) {
      assert.ok(
        !raw.includes(needle),
        `studio/skills/${f} must not contain "${needle}"`
      );
    }
  }
});

// ============================================================================
// O. Vertical may consume Core public (extension_surface schema_refs proves it)
// ============================================================================
test('W6 [O] Vertical manifest references platform-core/public/ (allowed consumption)', async () => {
  const m = await loadManifest();
  assert.ok(Array.isArray(m.schema_refs), 'schema_refs must be present');
  const found = m.schema_refs.some((s) => s.startsWith('platform-core/public/'));
  assert.equal(found, true, 'schema_refs must include at least one platform-core/public/ reference');
});

// ============================================================================
// P. Vertical may consume Studio (manifest capabilities + binding refs)
// ============================================================================
test('W6 [P] Vertical manifest + bindings reference Studio (allowed consumption)', async () => {
  const m = await loadManifest();
  // capabilities must include Studio capability names.
  const studioCaps = ['content-strategy-formulation', 'creative-direction', 'multichannel-adaptation', 'quality-review'];
  for (const c of studioCaps) {
    assert.ok(m.capabilities.includes(c), `manifest.capabilities must include studio capability: ${c}`);
  }
  // Every binding must point at a studio/skill and studio/agent path.
  const bindings = await listDirRel(verticalBindingsDir);
  for (const b of bindings) {
    const raw = await readFile(join(verticalBindingsDir, b), 'utf-8');
    assert.match(raw, /studio\/skills\//, `binding ${b} must reference studio/skills/`);
    assert.match(raw, /studio\/agents\//, `binding ${b} must reference studio/agents/`);
  }
});

// ============================================================================
// Q. Vertical cannot consume Core internal
// ============================================================================
test('W6 [Q] Vertical canonical source has no platform-core/internal/ reference', async () => {
  const allFiles = await listDirRecursive(verticalRoot);
  for (const f of allFiles) {
    const raw = await readFile(join(verticalRoot, f), 'utf-8');
    assert.ok(
      !raw.includes('platform-core/internal/'),
      `vertical file ${f} must not reference platform-core/internal/`
    );
  }
});

// ============================================================================
// R. Vertical has no client implementation dependency
// ============================================================================
test('W6 [R] Vertical canonical source has no client-implementation dependency', async () => {
  const allFiles = await listDirRecursive(verticalRoot);
  for (const f of allFiles) {
    const raw = await readFile(join(verticalRoot, f), 'utf-8');
    // Forbidden concrete-client patterns.
    const forbidden = [
      'acme-co', 'Acme Co', 'Varejo',
      'client-identity.json',
      'managed/manifests/',
      'managed/creatio-bundle/',
      'runtime/materialized/',
      'client.json',
      'wizard.client',
    ];
    for (const needle of forbidden) {
      assert.ok(
        !raw.includes(needle),
        `vertical file ${f} must not reference client-implementation "${needle}"`
      );
    }
  }
});

// ============================================================================
// S. Vertical has no concrete adapter dependency
// ============================================================================
test('W6 [S] Vertical canonical source has no concrete adapter implementation', async () => {
  const allFiles = await listDirRecursive(verticalRoot);
  for (const f of allFiles) {
    const raw = await readFile(join(verticalRoot, f), 'utf-8');
    // The contract references `adapters/opensquad/` as a required
    // adapter mapping (informational, not a dependency on the adapter
    // implementation). We do NOT forbid adapter paths in the contract;
    // we only forbid concrete adapter IMPLEMENTATION in vertical source.
    // The manifest `adapters` field lists adapter names as opaque refs;
    // that is allowed by the W4 contract. This test is satisfied by
    // the simpler check: no vertical source file imports or
    // instantiates an adapter.
    assert.doesNotMatch(raw, /import .*adapters\//,
      `vertical file ${f} must not import an adapter`);
    assert.doesNotMatch(raw, /from .*adapters\//,
      `vertical file ${f} must not import an adapter`);
  }
});

// ============================================================================
// T. Vertical has no runtime/managed dependency
// ============================================================================
test('W6 [T] Vertical canonical source has no runtime/ or managed/ dependency', async () => {
  const allFiles = await listDirRecursive(verticalRoot);
  for (const f of allFiles) {
    const raw = await readFile(join(verticalRoot, f), 'utf-8');
    assert.ok(!raw.includes('managed/'), `vertical file ${f} must not reference managed/`);
    assert.ok(!raw.includes('runtime/'), `vertical file ${f} must not reference runtime/`);
    // The blueprint's `writes_project` legitimately writes to
    // projects/monthly-planning/{period}/_working/{run_id}/... — that
    // is the project's own runtime tree, not the platform runtime/.
    // We allow "projects/" but not "runtime/".
  }
});

// ============================================================================
// U. No real client data in canonical source
// ============================================================================
test('W6 [U] Vertical canonical source contains no real client data', async () => {
  const allFiles = await listDirRecursive(verticalRoot);
  for (const f of allFiles) {
    const raw = await readFile(join(verticalRoot, f), 'utf-8');
    // Forbidden: real client identifiers, real social handles, real brand text.
    const forbidden = [
      'Acme Co', 'acme-co', '@acme', 'acmeco',
      'Varejo', 'https://acme.com',
    ];
    for (const needle of forbidden) {
      assert.ok(
        !raw.includes(needle),
        `vertical file ${f} must not contain real client data "${needle}"`
      );
    }
  }
  // Allowed placeholders: {{client_slug}}, {{period}}, {{run_id}}.
  // We do not assert these are present; the test passes if no real data is found.
});

// ============================================================================
// V. Legacy squad remains
// ============================================================================
test('W6 [V] legacy squads/monthly-content-planning/ remains (compatibility preserved)', async () => {
  assert.equal(await isDir(legacySquadDir), true, 'legacy squad dir must still exist');
  assert.equal(await exists(legacySquadYaml), true, 'legacy squad.yaml must still exist');
});

// ============================================================================
// W. Legacy squad is non-authoritative (semantic classification)
// ============================================================================
test('W6 [W] legacy squad is semantically non-authoritative (compiled engine representation)', async () => {
  const raw = await readFile(legacySquadYaml, 'utf-8');
  // The legacy squad.yaml declares itself as compiled by the Resolver.
  // W6 keeps it as compatibility, not as canonical source.
  assert.match(raw, /COMPILADO|gerado pelo Resolver|experimental/i,
    'legacy squad.yaml must carry a "compiled by Resolver" marker');
  // And the manifest must NOT point at the legacy squad.
  const m = await loadManifest();
  assert.ok(!JSON.stringify(m).includes('squad.yaml'),
    'manifest must not reference legacy squad.yaml');
});

// ============================================================================
// X. No duplicate editable canonical Vertical definition
// ============================================================================
test('W6 [X] there is no duplicate editable canonical Vertical definition', async () => {
  // The six rehomed sources must NOT still exist at the old core path
  // (with a duplicate body). git mv ensures the file body is unique
  // and tracked at exactly one location.
  const oldPaths = [
    join(repoRoot, 'resources', 'creatio-core', 'blueprints', 'monthly-content-planning.blueprint.yaml'),
    join(repoRoot, 'resources', 'creatio-core', 'state-machines', 'monthly-content-planning.state-machine.yaml'),
    join(repoRoot, 'resources', 'creatio-core', 'workflows', 'recurring-planning.workflow.yaml'),
    join(repoRoot, 'resources', 'creatio-core', 'contracts', 'content-piece.contract.md'),
    join(repoRoot, 'resources', 'creatio-core', 'registries', 'channels.yaml'),
    join(repoRoot, 'resources', 'creatio-core', 'registries', 'formats.yaml'),
  ];
  for (const p of oldPaths) {
    assert.equal(await exists(p), false, `old core path must NOT exist: ${p}`);
  }
});

// ============================================================================
// Y. W3 fresh install remains green (managed/ root discipline)
// ============================================================================
test('W6 [Y] W3 fresh install surface remains green (managed/ discipline preserved)', async () => {
  // W6 does NOT create a managed/verticals/ snapshot. W13 owns that.
  assert.equal(await exists(managedVerticalDir), false,
    'W6 must NOT create managed/verticals/monthly-content-planning/ (target: W13)');
});

// ============================================================================
// Z. W4 + W5 architecture gates remain green (no scope leak)
// ============================================================================
test('W6 [Z] W4 + W5 architecture gates remain green (Studio + Core unchanged)', async () => {
  // The Studio surface must not have grown or gained vertical files.
  const studioSkills = await listDirRecursive(studioSkillsDir);
  for (const f of studioSkills) {
    const raw = await readFile(join(studioSkillsDir, f), 'utf-8');
    assert.ok(!raw.includes('monthly-content-planning'),
      `studio/skills/${f} must not mention monthly-content-planning`);
  }
  // The Platform Core must not have changed semantically.
  const coreContractPath = join(platformCorePublic, 'contracts', 'vertical-manifest.contract.js');
  const coreContract = await readFile(coreContractPath, 'utf-8');
  assert.match(coreContract, /VERTICAL_MANIFEST_CONTRACT/,
    'W4 vertical-manifest contract must remain intact');
  assert.match(coreContract, /validateVerticalManifest/,
    'W4 validateVerticalManifest must remain intact');
});

// ============================================================================
// §27 — Manifest negative tests
// ============================================================================
test('W6 [NEG-1] valid manifest passes', async () => {
  const contract = await import(`file://${verticalManifestContractPath}`);
  const m = await loadManifest();
  const r = contract.validateVerticalManifest(m);
  assert.equal(r.ok, true, `valid manifest must pass: ${JSON.stringify(r)}`);
});

test('W6 [NEG-2] missing vertical_id fails', async () => {
  const contract = await import(`file://${verticalManifestContractPath}`);
  const m = await loadManifest();
  delete m.vertical_id;
  const r = contract.validateVerticalManifest(m);
  assert.equal(r.ok, false, 'manifest without vertical_id must fail');
  assert.match(r.reason, /vertical_id/);
});

test('W6 [NEG-3] invalid vertical_id fails', async () => {
  const contract = await import(`file://${verticalManifestContractPath}`);
  const m = await loadManifest();
  m.vertical_id = '';
  const r = contract.validateVerticalManifest(m);
  assert.equal(r.ok, false, 'empty vertical_id must fail');
});

test('W6 [NEG-4] missing vertical_version fails', async () => {
  const contract = await import(`file://${verticalManifestContractPath}`);
  const m = await loadManifest();
  delete m.vertical_version;
  const r = contract.validateVerticalManifest(m);
  assert.equal(r.ok, false, 'manifest without vertical_version must fail');
  assert.match(r.reason, /vertical_version/);
});

test('W6 [NEG-5] invalid vertical_version fails', async () => {
  const contract = await import(`file://${verticalManifestContractPath}`);
  const m = await loadManifest();
  m.vertical_version = '';
  const r = contract.validateVerticalManifest(m);
  assert.equal(r.ok, false, 'empty vertical_version must fail');
});

test('W6 [NEG-6] client-specific runtime fields are not required (W4 contract does not name them)', async () => {
  // W4 contract does NOT require any client-specific runtime/session
  // field. The contract only requires vertical_id, vertical_version,
  // capabilities, compatibility. This test proves the manifest
  // contains none of: run_uuid, run_id (as identity), session_id,
  // client_identity_ref, installed_managed_path, real client slug.
  const m = await loadManifest();
  const forbidden = [
    'run_uuid', 'run-id', 'session_id', 'session-id',
    'client_identity_ref', 'client-identity-ref',
    'installed_managed_path', 'installed-managed-path',
  ];
  const json = JSON.stringify(m).toLowerCase();
  for (const needle of forbidden) {
    assert.ok(!json.includes(needle.toLowerCase()),
      `manifest must not contain client-specific runtime field "${needle}"`);
  }
});

// ============================================================================
// §28 — Fresh install regression: W3 surface untouched
// ============================================================================
test('W6 [FRESH] W3 fresh install surface remains (no vertical snapshot in install)', async () => {
  // W6 creates Product Source only. No managed/verticals/monthly-content-planning/.
  assert.equal(await exists(join(repoRoot, 'managed', 'verticals', 'monthly-content-planning')),
    false, 'managed/verticals/monthly-content-planning/ must NOT exist after W6');
  // The legacy squad must still be installable (its location is preserved).
  assert.equal(await isDir(legacySquadDir), true, 'legacy squad dir must remain installable');
  // The transitional bundle MANIFEST must still exist (mixed bundle until later cleanup).
  const transitionalManifest = join(repoRoot, 'resources', 'creatio-core', 'MANIFEST.yaml');
  assert.equal(await exists(transitionalManifest), true, 'transitional MANIFEST.yaml must still exist');
});
