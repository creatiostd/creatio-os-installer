import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runInit } from '../../src/commands/init.js';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import { scaffoldCreativeMarketingOS } from '../../src/lib/creativeMarketingOsSpec.js';
import { CREATIO_INSTANCE_SPEC, scaffoldInstance } from '../../src/lib/instanceSpec.js';
import { buildClientIdentity, writeClientIdentity, CLIENT_IDENTITY_FILENAME } from '../../src/lib/clientIdentity.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// W5 FINAL: canonical context templates are authoritative under
// studio/context-templates/ (the 15 W3 canonical templates in
// brand/strategy/design-system). The 14 legacy renderer placeholder
// groups live under src/legacy-templates/ as a separate, non-authoritative
// product/legacy source. The two renderers (W3 fresh install vs legacy
// scaffoldCreativeMarketingOS) consume distinct sources.
const templatesDir = join(__dirname, '..', '..', 'studio', 'context-templates');
const legacyTemplatesDir = join(__dirname, '..', '..', 'src', 'legacy-templates');
const resourcesDir = join(__dirname, '..', '..', 'resources');
const skillsSourceDir = join(resourcesDir, 'skills');
const skillReferencesDir = join(skillsSourceDir, 'claude', 'creatio-studio', 'references');

const fakeClient = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };
const silentLogger = { log: () => {}, error: () => {} };

test('runInit refuses its own installer worktree before the wizard', async () => {
  const sourceRoot = join(__dirname, '..', '..');
  const result = await runInit(sourceRoot, baseOptions({
    wizard: async () => { throw new Error('wizard must not run'); },
    openSquadRun: async () => { throw new Error('OpenSquad must not run'); },
  }));
  assert.deepEqual(result, { status: 'invalid-target', reason: 'installer-source' });
});

function baseOptions(overrides = {}) {
  return {
    installerVersion: '0.2.0',
    templatesDir,
    skillsSourceDir,
    managedResourcesDir: resourcesDir,
    wizard: async () => fakeClient,
    logger: silentLogger,
    ...overrides,
  };
}

// Simulates what a real `npx opensquad init` writes to the client project when
// the operator selects Claude Code in OpenSquad's own interactive IDE prompt.
async function writeClaudeCodeSkill(dir) {
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'), '---\nname: opensquad\n---\n\n# OpenSquad\n', 'utf-8');
}

function fakeOpenSquadRunWithClaudeCode(dir) {
  return async () => {
    await writeClaudeCodeSkill(dir);
    return { success: true, exitCode: 0 };
  };
}

test('runInit: fresh directory, successful OpenSquad, ends ready with all artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  await access(join(dir, 'domain', 'canonical-context', 'brand', 'context.md'));
  await access(join(dir, CLIENT_IDENTITY_FILENAME));
  await access(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'));

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'ready');
  assert.equal(manifest.opensquad.version, '0.1.15');
  assert.deepEqual(manifest.opensquad.ides, ['claude-code']);
  assert.equal(manifest.client.name, 'Acme');

  // Managed resources: W2 managed/ surface (transitional bundle staged at
  // managed/creatio-bundle/ as creatio-core-legacy-mixed-bundle). The
  // technical install/version metadata lives at the client instance
  // ROOT (not under managed/).
  await access(join(dir, 'managed', 'creatio-bundle', 'MANIFEST.yaml'));
  await access(join(dir, 'managed', 'creatio-bundle', 'resolver', 'resolve.py'));
  await access(join(dir, 'managed', 'core', '.creatio-managed'));
  await access(join(dir, 'managed', 'studio', '.creatio-managed'));
  await access(join(dir, 'instance.json'));
  // W2 invariant: managed/instance.json must NOT exist.
  await assert.rejects(access(join(dir, 'managed', 'instance.json')));
  await assert.rejects(access(join(dir, 'managed', 'creatio-bundle', 'instance.yaml')));
  await assert.rejects(access(join(dir, 'managed', 'creatio-bundle', '_build')));
  assert.equal(manifest.creatioCore.version, '0.1.0-experimental');
});

test('runInit: fresh install refuses to overwrite a pre-existing managed/creatio-bundle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await mkdir(join(dir, 'managed', 'creatio-bundle'), { recursive: true });
  await writeFile(join(dir, 'managed', 'creatio-bundle', 'foo.txt'), 'not ours\n', 'utf-8');

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => { throw new Error('should not run — collision must block before OpenSquad'); },
  }));

  assert.equal(result.status, 'collision');
  assert.ok(result.collisions.includes(join('managed', 'creatio-bundle')));
  await access(join(dir, 'managed', 'creatio-bundle', 'foo.txt')); // untouched
});

test('runInit: fresh install refuses to overwrite a pre-existing managed/core marker', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await mkdir(join(dir, 'managed', 'core'), { recursive: true });
  await writeFile(join(dir, 'managed', 'core', 'foo.txt'), 'not ours\n', 'utf-8');

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => { throw new Error('should not run — collision must block before OpenSquad'); },
  }));

  assert.equal(result.status, 'collision');
  assert.ok(result.collisions.includes(join('managed', 'core')));
});

test('runInit: resume completes managed resources left missing by an interrupted attempt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  // First attempt fails before scaffolding runs at all (OpenSquad exits non-zero).
  await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: false, exitCode: 1 }),
    openSquadValidate: async () => { throw new Error('unreachable'); },
  }));
  await assert.rejects(access(join(dir, 'managed', 'creatio-bundle', 'MANIFEST.yaml')));

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  await access(join(dir, 'managed', 'creatio-bundle', 'MANIFEST.yaml'));
  await access(join(dir, 'instance.json'));
});

test('runInit: ready-needs-repair never re-touches managed resources', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  // Simulate a project where Claude Code integration went missing, and hand-drift
  // a managed resource file — if repair ever re-copied the bundle it would either
  // silently overwrite this (bad) or throw CREATIO_OS_MANAGED_RESOURCE_DRIFT (also
  // proving it touched the tree). Neither should happen: repair must not call
  // installManagedResources at all.
  await rm(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true, force: true });
  await writeFile(join(dir, 'managed', 'creatio-bundle', 'MANIFEST.yaml'), 'drifted by hand\n', 'utf-8');

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  const drifted = await readFile(join(dir, 'managed', 'creatio-bundle', 'MANIFEST.yaml'), 'utf-8');
  assert.equal(drifted, 'drifted by hand\n', 'repair must not touch managed resources at all');
});

test('runInit: prints the OpenSquad IDE-selection notice before running OpenSquad', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const logs = [];
  const logger = { log: (msg) => logs.push(String(msg)), error: () => {} };
  let openSquadCalledAt = -1;

  await runInit(dir, baseOptions({
    logger,
    openSquadRun: async () => {
      openSquadCalledAt = logs.length;
      await writeClaudeCodeSkill(dir);
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  const noticeIndex = logs.findIndex((l) => l.includes('Claude Code') && l.includes('obrigatório'));
  assert.ok(noticeIndex !== -1, 'the IDE-selection notice must be logged');
  assert.ok(noticeIndex < openSquadCalledAt, 'the notice must be printed before OpenSquad runs');
});

test('runInit: OpenSquad succeeds but the Claude Code integration is missing leaves status incomplete without scaffolding', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const logger = { log: () => {}, error: (msg) => { logger.errors.push(String(msg)); }, errors: [] };

  const result = await runInit(dir, baseOptions({
    logger,
    openSquadRun: async () => ({ success: true, exitCode: 0 }), // does NOT write the Claude Code skill
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'incomplete');
  await assert.rejects(access(join(dir, 'domain')));

  const message = logger.errors.join('\n');
  assert.match(message, /Claude Code/);
  assert.match(message, /creatio-os init/);
  assert.doesNotMatch(message, /_ides/);
  assert.doesNotMatch(message, /_skipPrompts/);
  assert.doesNotMatch(message, /flag/i);

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete');
});

test('runInit: OpenSquad exit failure leaves status incomplete and creates no Creative & Marketing OS folders', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: false, exitCode: 1 }),
    openSquadValidate: async () => { throw new Error('should not be called on exit failure'); },
  }));

  assert.equal(result.status, 'incomplete');
  await assert.rejects(access(join(dir, 'domain')));

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete');
  assert.equal(manifest.client.name, 'Acme');
});

test('runInit: OpenSquad exits 0 but validation marker is missing also leaves status incomplete', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: false, reason: 'version-file-missing' }),
  }));

  assert.equal(result.status, 'incomplete');
  await assert.rejects(access(join(dir, 'domain')));
});

test('runInit: resume skips the wizard and reuses the stored client', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  let wizardCalls = 0;

  await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: async () => ({ success: false, exitCode: 1 }),
    openSquadValidate: async () => { throw new Error('unreachable'); },
  }));
  assert.equal(wizardCalls, 1);

  const result = await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  assert.equal(wizardCalls, 1, 'wizard must not be called again on resume');
});

test('runInit: already-ready directory aborts without touching anything', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  let wizardCalls = 0;
  const result = await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: async () => { throw new Error('should not run OpenSquad again'); },
  }));

  assert.equal(result.status, 'already-initialized');
  assert.equal(wizardCalls, 0);
});

function capturingLogger() {
  const errors = [];
  const logs = [];
  return {
    errors,
    logs,
    log: (msg) => logs.push(String(msg)),
    error: (msg) => errors.push(String(msg)),
  };
}

test('runInit: npx spawn failure is reported as a spawn problem, not as an exit code', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const logger = capturingLogger();

  const result = await runInit(dir, baseOptions({
    logger,
    openSquadRun: async () => ({ success: false, error: 'spawn npx ENOENT' }),
    openSquadValidate: async () => { throw new Error('should not be called on spawn failure'); },
  }));

  assert.equal(result.status, 'incomplete');
  const message = logger.errors.join('\n');
  assert.match(message, /npx/);
  assert.match(message, /PATH/);
  assert.doesNotMatch(message, /exit-code|exit code/);

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete');
  assert.equal(manifest.opensquad.version, '');
});

test('runInit: non-zero OpenSquad exit is reported with the exit code and invents no version', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const logger = capturingLogger();

  const result = await runInit(dir, baseOptions({
    logger,
    openSquadRun: async () => ({ success: false, exitCode: 1 }),
    openSquadValidate: async () => { throw new Error('should not be called on exit failure'); },
  }));

  assert.equal(result.status, 'incomplete');
  const message = logger.errors.join('\n');
  assert.match(message, /exit code 1/);

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.opensquad.version, '');
});

test('runInit: missing .opensquad-version after a clean exit gets its own distinct message', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const logger = capturingLogger();

  const result = await runInit(dir, baseOptions({
    logger,
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: false, reason: 'version-file-missing' }),
  }));

  assert.equal(result.status, 'incomplete');
  const message = logger.errors.join('\n');
  assert.match(message, /\.opensquad-version/);
  assert.doesNotMatch(message, /exit code/);
  assert.doesNotMatch(message, /PATH/);

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.opensquad.version, '');
});

test('runInit: a failing final validation keeps the manifest incomplete but preserves progress', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const logger = capturingLogger();

  const result = await runInit(dir, baseOptions({
    logger,
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    finalValidate: async () => ({ ok: false, issues: ['pasta ausente: domain/'] }),
  }));

  assert.equal(result.status, 'incomplete');
  assert.deepEqual(result.issues, ['pasta ausente: domain/']);
  assert.match(logger.errors.join('\n'), /pasta ausente: domain\//);

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete', 'status must not be ready when validation failed');
  assert.equal(manifest.opensquad.version, '0.1.15', 'real validated version is preserved');
  assert.deepEqual(manifest.opensquad.ides, ['claude-code'], 'detected IDEs are preserved');
  assert.ok(manifest.skills.claude['creatio-studio'], 'installed skills are preserved');
});

test('runInit: aborts before the wizard when a path it would write already exists', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await mkdir(join(dir, 'domain', 'canonical-context', 'brand'), { recursive: true });
  const preExisting = 'conteúdo do cliente que não pode ser perdido\n';
  await writeFile(
    join(dir, 'domain', 'canonical-context', 'brand', 'context.md'),
    preExisting,
    'utf-8'
  );

  let wizardCalls = 0;
  let openSquadCalls = 0;
  const logger = capturingLogger();

  const result = await runInit(dir, baseOptions({
    logger,
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: async () => { openSquadCalls += 1; return { success: true, exitCode: 0 }; },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'collision');
  assert.ok(result.collisions.includes(join('domain', 'canonical-context', 'brand', 'context.md')));
  assert.equal(wizardCalls, 0, 'the collision check must run before the wizard');
  assert.equal(openSquadCalls, 0, 'OpenSquad must never run on a collision');
  assert.match(logger.errors.join('\n'), /Nenhuma alteração foi feita/);

  await assert.rejects(access(join(dir, '.creatio-os.json')), 'no manifest is written on a collision');
  assert.equal(
    await readFile(join(dir, 'domain', 'canonical-context', 'brand', 'context.md'), 'utf-8'),
    preExisting
  );
});

test('runInit: resume never runs the collision check against its own earlier files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: false, exitCode: 1 }),
  }));

  // Simulate leftovers from the interrupted attempt that a fresh-mode preflight
  // would have flagged; on resume they must not block.
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), 'antigo\n', 'utf-8');

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
});

// Reproduces the real pilot: a project fully scaffolded and marked "ready" by
// an earlier creatio-os run, where OpenSquad was only installed for
// Antigravity — no `.claude/skills/opensquad/SKILL.md` was ever written.
async function buildLegacyReadyProjectMissingClaudeCode(dir) {
  // W5 FINAL: legacy 17-row renderer reads canonical groups from
  // studio/context-templates/ and product/legacy groups from
  // src/legacy-templates/. Two-source resolution preserves single
  // authority: no canonical body is duplicated.
  await scaffoldCreativeMarketingOS(dir, {
    client: fakeClient,
    studioTemplatesDir: templatesDir,
    legacyTemplatesDir,
    skillReferencesDir,
  });
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), '---\nname: creatio-studio\nversion: 1.0.0\n---\n', 'utf-8');
  await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
  await mkdir(join(dir, '.agent', 'workflows'), { recursive: true });
  await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n', 'utf-8');
  await writeFile(join(dir, '.agent', 'workflows', 'opensquad.md'), '# workflows\n', 'utf-8');

  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client: fakeClient }), {
    installerVersion: '0.1.1',
    opensquadVersion: '0.1.15',
    skills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });
  await writeManifest(dir, manifest);
}

test('runInit: a legacy ready project missing Claude Code is not treated as already-initialized, and repair leaves client-owned content untouched', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProjectMissingClaudeCode(dir);

  const clientEdit = '# Posicionamento\n\nEdição real feita pelo operador depois do primeiro "ready".\n';
  await writeFile(join(dir, 'brand', 'positioning.md'), clientEdit, 'utf-8');

  let wizardCalls = 0;
  const logger = { log: () => {}, error: () => {} };

  const result = await runInit(dir, baseOptions({
    logger,
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  assert.equal(wizardCalls, 0, 'repair must never run the wizard');
  assert.equal(await readFile(join(dir, 'brand', 'positioning.md'), 'utf-8'), clientEdit, 'client-owned edits must survive repair');

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'ready');
  assert.equal(manifest.installer.version, '0.2.0');
  assert.deepEqual(manifest.opensquad.ides.sort(), ['antigravity', 'claude-code']);
});

test('runInit: repair still failing (Claude Code still not selected) reports ready-repair-failed and leaves the manifest untouched', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProjectMissingClaudeCode(dir);

  const beforeManifest = await readFile(join(dir, '.creatio-os.json'), 'utf-8');
  const logger = { log: () => {}, error: (msg) => { logger.errors.push(String(msg)); }, errors: [] };

  const result = await runInit(dir, baseOptions({
    logger,
    openSquadRun: async () => ({ success: true, exitCode: 0 }), // still doesn't select Claude Code
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready-repair-failed');
  const message = logger.errors.join('\n');
  assert.match(message, /Claude Code/);
  assert.doesNotMatch(message, /_ides/);
  assert.doesNotMatch(message, /_skipPrompts/);
  assert.doesNotMatch(message, /flag/i);

  const afterManifest = await readFile(join(dir, '.creatio-os.json'), 'utf-8');
  assert.equal(afterManifest, beforeManifest, 'manifest on disk must be untouched when repair fails');
});

test('runInit: after a failed repair, a subsequent run with Claude Code selected reaches ready again', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProjectMissingClaudeCode(dir);

  await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'ready');
  assert.equal(manifest.installer.version, '0.2.0');
  assert.ok(manifest.opensquad.ides.includes('claude-code'));
});

// Reproduces the real-world v0.1.1 gap: a manifest written before the
// `opensquad.ides` field existed, where Claude Code integration is ALREADY
// present on disk (e.g. fixed by hand, or by a run that predates this fix) —
// so `resolveDirectoryState` classifies it as `already-initialized`, which
// used to mean "never write anything," permanently freezing the old schema.
async function buildLegacyReadyProjectWithClaudeCodeAlreadyPresent(dir, { antigravity = false } = {}) {
  // W5 FINAL: see buildLegacyReadyProjectMissingClaudeCode — legacy
  // renderer reads canonical groups from studio/context-templates/ and
  // product/legacy groups from src/legacy-templates/.
  await scaffoldCreativeMarketingOS(dir, {
    client: fakeClient,
    studioTemplatesDir: templatesDir,
    legacyTemplatesDir,
    skillReferencesDir,
  });
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), '---\nname: creatio-studio\nversion: 1.0.0\n---\n', 'utf-8');
  await writeClaudeCodeSkill(dir);
  if (antigravity) {
    await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
    await mkdir(join(dir, '.agent', 'workflows'), { recursive: true });
    await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n', 'utf-8');
    await writeFile(join(dir, '.agent', 'workflows', 'opensquad.md'), '# workflows\n', 'utf-8');
  }

  const legacyManifest = {
    schemaVersion: 1,
    status: 'ready',
    installer: { name: 'creatio-os', version: '0.1.0' },
    client: fakeClient,
    opensquad: { version: '0.1.15' }, // pre-v0.1.1 shape: no `ides` key at all
    skills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
  };
  await writeFile(join(dir, '.creatio-os.json'), JSON.stringify(legacyManifest, null, 2) + '\n', 'utf-8');
  return legacyManifest;
}

test('runInit: already-initialized backfills opensquad.ides for a legacy manifest without rerunning OpenSquad', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProjectWithClaudeCodeAlreadyPresent(dir);

  let openSquadCalls = 0;
  let wizardCalls = 0;

  const result = await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: async () => { openSquadCalls += 1; return { success: true, exitCode: 0 }; },
  }));

  assert.equal(result.status, 'already-initialized');
  assert.equal(openSquadCalls, 0, 'OpenSquad must never be rerun just to sync the manifest');
  assert.equal(wizardCalls, 0);

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.installer.version, '0.2.0');
  assert.deepEqual(manifest.opensquad, { version: '0.1.15', ides: ['claude-code'] });
});

test('runInit: already-initialized backfill preserves every other manifest field and all client-owned content', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const legacyManifest = await buildLegacyReadyProjectWithClaudeCodeAlreadyPresent(dir);

  const clientEdit = '# Posicionamento\n\nEdição real feita pelo operador depois do primeiro "ready".\n';
  await writeFile(join(dir, 'brand', 'positioning.md'), clientEdit, 'utf-8');

  await runInit(dir, baseOptions());

  assert.equal(await readFile(join(dir, 'brand', 'positioning.md'), 'utf-8'), clientEdit, 'client-owned edits must survive the backfill');

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.schemaVersion, legacyManifest.schemaVersion);
  assert.equal(manifest.status, 'ready');
  assert.equal(manifest.installer.version, '0.2.0');
  assert.deepEqual(manifest.client, legacyManifest.client);
  assert.deepEqual(manifest.skills, legacyManifest.skills);
  assert.equal(manifest.createdAt, legacyManifest.createdAt, 'createdAt must never change on a backfill');
  assert.equal(manifest.opensquad.version, '0.1.15');
  assert.deepEqual(manifest.opensquad.ides, ['claude-code']);
});

test('runInit: already-initialized is idempotent — a second run makes no further changes once ides are in sync', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProjectWithClaudeCodeAlreadyPresent(dir);

  await runInit(dir, baseOptions({
    openSquadRun: async () => { throw new Error('must not run'); },
  }));
  const afterBackfill = await readFile(join(dir, '.creatio-os.json'), 'utf-8');

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => { throw new Error('must not run'); },
  }));
  const afterSecondRun = await readFile(join(dir, '.creatio-os.json'), 'utf-8');

  assert.equal(result.status, 'already-initialized');
  assert.equal(afterSecondRun, afterBackfill, 'no write should happen once the manifest already matches detected IDEs');
});

test('runInit: already-initialized does not rewrite the manifest when ides already match, regardless of stored order', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProjectWithClaudeCodeAlreadyPresent(dir, { antigravity: true });

  // detectOpenSquadIdes always returns ['claude-code', 'antigravity'] (fixed
  // detection order); store the manifest with the opposite order to prove
  // the sync check is a set comparison, not a positional one.
  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  manifest.opensquad.ides = ['antigravity', 'claude-code'];
  await writeFile(join(dir, '.creatio-os.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  const beforeRun = await readFile(join(dir, '.creatio-os.json'), 'utf-8');

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => { throw new Error('must not run'); },
  }));

  const afterRun = await readFile(join(dir, '.creatio-os.json'), 'utf-8');
  assert.equal(result.status, 'already-initialized');
  assert.equal(afterRun, beforeRun, 'a differently-ordered but equivalent ides array must not trigger a rewrite');
});

test('runInit: already-initialized re-syncs ides when a new IDE was added since the manifest was last written', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProjectWithClaudeCodeAlreadyPresent(dir, { antigravity: true });

  // Manifest still only lists claude-code from an earlier sync; Antigravity
  // artifacts exist on disk now too (e.g. selected in a later manual run).
  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  manifest.opensquad.ides = ['claude-code'];
  await writeFile(join(dir, '.creatio-os.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => { throw new Error('must not run'); },
  }));

  assert.equal(result.status, 'already-initialized');
  const updated = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.deepEqual(updated.opensquad.ides.sort(), ['antigravity', 'claude-code']);
});

// =============================================================================
// W3 — Client Identity integration tests
// =============================================================================

test('runInit: fresh install writes client-identity.json with stable slug', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  const identity = JSON.parse(await readFile(join(dir, CLIENT_IDENTITY_FILENAME), 'utf-8'));
  assert.equal(identity.schemaVersion, 1);
  // deriveStableClientSlug prefers name; name=Acme -> "acme"
  assert.equal(identity.slug, 'acme');
  assert.equal(identity.name, 'Acme');
  assert.equal(identity.brand, 'Acme Co');
});

test('runInit: fresh install writes W3 generic roots + domain subroots (no legacy brand/)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  // W3 generic roots
  for (const root of ['managed', 'domain', 'records', 'intake', 'derived', 'runtime']) {
    await access(join(dir, root));
  }
  // 8 domain subroots
  for (const sub of [
    'domain/canonical-context', 'domain/source-material', 'domain/projects',
    'domain/campaigns', 'domain/assets', 'domain/references',
    'domain/channels', 'domain/memory',
  ]) {
    await access(join(dir, sub));
  }
  // W3 invariant: the legacy 17 top-level roots are NOT produced for fresh installs.
  await assert.rejects(access(join(dir, 'brand')));
  await assert.rejects(access(join(dir, 'moodboards')));
  await assert.rejects(access(join(dir, 'channels', 'instagram')));
});

test('runInit: pre-existing client-identity.json with matching content is refreshed in place', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  // Pre-seed client-identity.json as if a previous attempt wrote it.
  const identity = buildClientIdentity({ client: fakeClient });
  await writeClientIdentity(dir, identity);

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  const onDisk = JSON.parse(await readFile(join(dir, CLIENT_IDENTITY_FILENAME), 'utf-8'));
  assert.equal(onDisk.slug, 'acme');
  assert.equal(onDisk.brand, 'Acme Co');
});

test('runInit: pre-existing divergent client-identity.json surfaces a collision', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  // Pre-seed with a divergent identity (same name, different brand).
  const divergent = buildClientIdentity({ client: { name: 'Acme', brand: 'Acme Corporation' } });
  await writeClientIdentity(dir, divergent);

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'collision');
  assert.ok(result.collisions.includes(CLIENT_IDENTITY_FILENAME));
  // The divergent file is preserved unchanged.
  const onDisk = JSON.parse(await readFile(join(dir, CLIENT_IDENTITY_FILENAME), 'utf-8'));
  assert.equal(onDisk.brand, 'Acme Corporation');
  // No manifest was written.
  await assert.rejects(access(join(dir, '.creatio-os.json')));
});

test('runInit: already-initialized does NOT backfill client-identity.json (legacy preservation)', async () => {
  // A legacy ready project that never had client-identity.json must
  // remain untouched on a re-run — W3 never destructively backfills
  // legacy projects.
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProjectMissingClaudeCode(dir);

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  // No client-identity.json backfill on a legacy project.
  await assert.rejects(access(join(dir, CLIENT_IDENTITY_FILENAME)));
});

// =============================================================================
// AI-LOOP-0R — Integration tests for AI Loop installation during init
// =============================================================================

import { AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME } from '../../src/lib/aiLoopInstaller.js';

test('runInit: fresh install includes AI Loop code and initialized state', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');

  // Permanent AI Loop code must exist.
  await access(join(dir, 'scripts', 'ai-loop', 'orchestrator.js'));
  await access(join(dir, 'scripts', 'ai-loop', 'git-state.js'));
  await access(join(dir, 'scripts', 'ai-loop', 'schemas', 'task-schema.js'));
  await access(join(dir, 'scripts', 'ai-loop', 'schemas', 'codex-review-schema.js'));
  await access(join(dir, 'scripts', 'ai-loop', 'schemas', 'claude-result-schema.js'));

  // Runtime state must be initialized with default IDLE state.
  const stateRaw = await readFile(join(dir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME), 'utf-8');
  const state = JSON.parse(stateRaw);
  assert.equal(state.status, 'IDLE');
  assert.equal(state.iteration, 0);
  assert.equal(state.maxIterations, 3);
  assert.equal(state.taskId, null);
});

test('runInit: re-run does not destroy AI Loop runtime state', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  // First install — reaches 'ready'.
  const first = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));
  assert.equal(first.status, 'ready');

  // AI Loop state should be initialized.
  const statePath = join(dir, AI_LOOP_DIR_NAME, AI_LOOP_STATE_FILENAME);
  const initial = JSON.parse(await readFile(statePath, 'utf-8'));
  assert.equal(initial.status, 'IDLE');

  // Simulate the loop advancing.
  const runningState = {
    status: 'REVIEWING',
    iteration: 2,
    maxIterations: 3,
    taskId: 'task-999',
    startedAt: '2026-09-12T00:00:00.000Z',
    updatedAt: '2026-09-12T00:05:00.000Z',
  };
  await writeFile(statePath, JSON.stringify(runningState, null, 2), 'utf-8');

  // Re-run init — project is already-initialized so it short-circuits.
  const second = await runInit(dir, baseOptions({
    openSquadRun: fakeOpenSquadRunWithClaudeCode(dir),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));
  assert.equal(second.status, 'already-initialized');

  // Runtime state must be preserved — already-initialized never touches it.
  const raw = await readFile(statePath, 'utf-8');
  const state = JSON.parse(raw);
  assert.equal(state.status, 'REVIEWING');
  assert.equal(state.iteration, 2);
  assert.equal(state.taskId, 'task-999');
});
