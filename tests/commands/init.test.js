import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runInit } from '../../src/commands/init.js';
import { createManifest, writeManifest } from '../../src/lib/manifest.js';
import { scaffoldCreativeMarketingOS } from '../../src/lib/creativeMarketingOsSpec.js';
import { installSkills } from '../../src/lib/skills.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'src', 'templates');
const skillsSourceDir = join(__dirname, '..', '..', 'resources', 'skills');

const fakeClient = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };
const silentLogger = { log: () => {}, error: () => {} };

function baseOptions(overrides = {}) {
  return {
    installerVersion: '0.1.0',
    templatesDir,
    skillsSourceDir,
    wizard: async () => fakeClient,
    logger: silentLogger,
    ...overrides,
  };
}

// The real `npx opensquad init` writes one adapter per IDE the operator checked.
// The injected openSquadRun below stands in for that subprocess, so it creates
// the same real files the subprocess would have — the detectors are then
// exercised for real, never mocked.
async function writeClaudeCodeMarker(dir, frontMatterName = 'opensquad') {
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(
    join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'),
    `---\nname: ${frontMatterName}\ndescription: test\n---\n\n# Opensquad\n`,
    'utf-8'
  );
}

async function writeAntigravityMarker(dir) {
  await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
  await mkdir(join(dir, '.agent', 'workflows'), { recursive: true });
  await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n', 'utf-8');
  await writeFile(join(dir, '.agent', 'workflows', 'opensquad.md'), '# workflows\n', 'utf-8');
}

// An injected openSquadRun that succeeds and leaves the adapters for `ides`.
function openSquadRunWriting(dir, ides) {
  return async () => {
    if (ides.includes('claude-code')) await writeClaudeCodeMarker(dir);
    if (ides.includes('antigravity')) await writeAntigravityMarker(dir);
    return { success: true, exitCode: 0 };
  };
}

// A project as v0.1.0 would have left it: fully scaffolded and marked ready,
// with an `opensquad` block that has no `ides` field at all.
async function buildLegacyReadyProject(dir) {
  await scaffoldCreativeMarketingOS(dir, {
    client: fakeClient,
    templatesDir,
    skillReferencesDir: join(skillsSourceDir, 'claude', 'creatio-studio', 'references'),
  });
  const skills = await installSkills(dir, skillsSourceDir);
  await writeManifest(dir, {
    ...createManifest({ installerVersion: '0.1.0', client: fakeClient }),
    status: 'ready',
    opensquad: { version: '0.1.15' },
    skills,
  });
}

test('runInit: fresh directory, successful OpenSquad, ends ready with all artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: openSquadRunWriting(dir, ['claude-code']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  await access(join(dir, 'brand', 'context.md'));
  await access(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'));

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'ready');
  assert.equal(manifest.opensquad.version, '0.1.15');
  assert.equal(manifest.client.name, 'Acme');
  // Scenario 1 + 8: only what was really on disk is recorded.
  assert.deepEqual(manifest.opensquad.ides, ['claude-code']);
  assert.ok(!manifest.opensquad.ides.includes('antigravity'), 'no IDE is inferred or defaulted');
});

test('runInit: OpenSquad exit failure leaves status incomplete and creates no Creative & Marketing OS folders', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: false, exitCode: 1 }),
    openSquadValidate: async () => { throw new Error('should not be called on exit failure'); },
  }));

  assert.equal(result.status, 'incomplete');
  await assert.rejects(access(join(dir, 'brand')));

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
  await assert.rejects(access(join(dir, 'brand')));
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
    openSquadRun: openSquadRunWriting(dir, ['claude-code']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  assert.equal(wizardCalls, 1, 'wizard must not be called again on resume');
});

test('runInit: already-ready directory aborts without touching anything', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  await runInit(dir, baseOptions({
    openSquadRun: openSquadRunWriting(dir, ['claude-code']),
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
    openSquadRun: openSquadRunWriting(dir, ['claude-code']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
    finalValidate: async () => ({ ok: false, issues: ['pasta ausente: brand/'] }),
  }));

  assert.equal(result.status, 'incomplete');
  assert.deepEqual(result.issues, ['pasta ausente: brand/']);
  assert.match(logger.errors.join('\n'), /pasta ausente: brand\//);

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete', 'status must not be ready when validation failed');
  assert.equal(manifest.opensquad.version, '0.1.15', 'real validated version is preserved');
  assert.ok(manifest.skills.claude['creatio-studio'], 'installed skills are preserved');
});

test('runInit: aborts before the wizard when a path it would write already exists', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await mkdir(join(dir, 'brand'), { recursive: true });
  const preExisting = 'conteúdo do cliente que não pode ser perdido\n';
  await writeFile(join(dir, 'brand', 'context.md'), preExisting, 'utf-8');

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
  assert.ok(result.collisions.includes(join('brand', 'context.md')));
  assert.equal(wizardCalls, 0, 'the collision check must run before the wizard');
  assert.equal(openSquadCalls, 0, 'OpenSquad must never run on a collision');
  assert.match(logger.errors.join('\n'), /Nenhuma alteração foi feita/);

  await assert.rejects(access(join(dir, '.creatio-os.json')), 'no manifest is written on a collision');
  assert.equal(await readFile(join(dir, 'brand', 'context.md'), 'utf-8'), preExisting);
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
    openSquadRun: openSquadRunWriting(dir, ['claude-code']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
});

// --- v0.1.1: Claude Code é obrigatório -------------------------------------

test('runInit: OpenSquad configured only for Antigravity stops before scaffold and skills', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const logger = capturingLogger();

  const result = await runInit(dir, baseOptions({
    logger,
    openSquadRun: openSquadRunWriting(dir, ['antigravity']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'incomplete');
  assert.deepEqual(result.ides, ['antigravity']);
  await assert.rejects(access(join(dir, 'brand')), 'scaffold must not run without Claude Code');
  await assert.rejects(
    access(join(dir, '.claude', 'skills', 'creatio-studio')),
    'skills must not be installed without Claude Code'
  );

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete');
  assert.equal(manifest.opensquad.version, '0.1.15', 'the real validated version is kept');
  assert.deepEqual(manifest.opensquad.ides, ['antigravity']);
  assert.deepEqual(manifest.skills, { claude: {}, opensquad: {} }, 'no skill is recorded');

  const message = logger.errors.join('\n');
  assert.match(message, /Claude Code/);
  assert.match(message, /npx opensquad init/);
});

test('runInit: OpenSquad configured for both Claude Code and Antigravity is ready and records both', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: openSquadRunWriting(dir, ['claude-code', 'antigravity']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.deepEqual(manifest.opensquad.ides, ['claude-code', 'antigravity']);
});

test('runInit: an opensquad SKILL.md whose front-matter name is wrong does not count as Claude Code', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => {
      await writeClaudeCodeMarker(dir, 'something-else');
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'incomplete');
  assert.deepEqual(result.ides, []);
  await assert.rejects(access(join(dir, 'brand')));

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.deepEqual(manifest.opensquad.ides, []);
});

test('runInit: a legacy ready project without the Claude Code adapter is downgraded, not accepted', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProject(dir);
  await writeAntigravityMarker(dir);

  const clientContent = 'contexto real escrito pelo cliente\n';
  await writeFile(join(dir, 'brand', 'context.md'), clientContent, 'utf-8');

  let wizardCalls = 0;
  let openSquadCalls = 0;
  const logger = capturingLogger();

  const result = await runInit(dir, baseOptions({
    logger,
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: async () => { openSquadCalls += 1; return { success: true, exitCode: 0 }; },
    openSquadValidate: async () => { throw new Error('should not validate on the repair gate'); },
  }));

  assert.equal(result.status, 'incomplete');
  assert.deepEqual(result.ides, ['antigravity']);
  assert.equal(wizardCalls, 0, 'the legacy repair gate returns before the wizard');
  assert.equal(openSquadCalls, 0, 'the legacy repair gate returns before OpenSquad');

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete', 'the ready status is downgraded for repair');
  assert.deepEqual(manifest.opensquad.ides, ['antigravity']);
  assert.equal(manifest.opensquad.version, '0.1.15', 'the real legacy version is carried forward');
  assert.ok(manifest.skills.claude['creatio-studio'], 'already-installed skills survive the downgrade');
  assert.equal(manifest.client.name, 'Acme');

  assert.equal(
    await readFile(join(dir, 'brand', 'context.md'), 'utf-8'),
    clientContent,
    'client-owned content is never touched by the repair'
  );
  assert.match(logger.errors.join('\n'), /Nada foi apagado ou sobrescrito/);
});

test('runInit: after the operator fixes the OpenSquad install, the retry reaches ready', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  let wizardCalls = 0;

  const first = await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: openSquadRunWriting(dir, ['antigravity']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));
  assert.equal(first.status, 'incomplete');

  // The operator re-runs `npx opensquad init` and checks Claude Code this time.
  const second = await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: openSquadRunWriting(dir, ['claude-code']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(second.status, 'ready');
  assert.equal(wizardCalls, 1, 'resume semantics are preserved across the repair');

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'ready');
  assert.deepEqual(manifest.opensquad.ides, ['claude-code', 'antigravity']);
});

test('runInit: repairing a legacy project resumes normally and never re-scaffolds client content', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProject(dir);
  await writeAntigravityMarker(dir);

  const clientContent = 'contexto real escrito pelo cliente\n';
  await writeFile(join(dir, 'brand', 'context.md'), clientContent, 'utf-8');

  await runInit(dir, baseOptions({
    openSquadRun: async () => { throw new Error('should not run OpenSquad on the repair gate'); },
  }));

  let wizardCalls = 0;
  const result = await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: openSquadRunWriting(dir, ['claude-code']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  assert.equal(wizardCalls, 0, 'the downgraded manifest resumes with the stored client');
  assert.equal(
    await readFile(join(dir, 'brand', 'context.md'), 'utf-8'),
    clientContent,
    'the scaffold guard keeps an already-scaffolded project intact'
  );

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.deepEqual(manifest.opensquad.ides, ['claude-code', 'antigravity']);
});

test('runInit: repairing a legacy project with one folder missing re-scaffolds only what is gone', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  await buildLegacyReadyProject(dir);
  await writeAntigravityMarker(dir);

  const clientContent = 'contexto real escrito pelo cliente\n';
  await writeFile(join(dir, 'brand', 'context.md'), clientContent, 'utf-8');

  // One of the 17 folders was hand-deleted, so the coarse "does the whole tree
  // exist" guard no longer holds and the scaffold runs again on the repair.
  await rm(join(dir, 'analytics'), { recursive: true, force: true });

  await runInit(dir, baseOptions({
    openSquadRun: async () => { throw new Error('should not run OpenSquad on the repair gate'); },
  }));

  const result = await runInit(dir, baseOptions({
    openSquadRun: openSquadRunWriting(dir, ['claude-code']),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready', 'the missing folder is recreated and the repair completes');
  await access(join(dir, 'analytics', 'README.md'));
  assert.equal(
    await readFile(join(dir, 'brand', 'context.md'), 'utf-8'),
    clientContent,
    'client-owned content survives byte-for-byte even when the scaffold re-runs'
  );
});

test('runInit: an OpenSquad failure still records the IDEs really present on disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => {
      // A partial previous state: OpenSquad left the Antigravity adapter behind
      // before failing.
      await writeAntigravityMarker(dir);
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: false, reason: 'version-file-missing' }),
  }));

  assert.equal(result.status, 'incomplete');

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete');
  assert.equal(manifest.opensquad.version, '', 'no version is invented when OpenSquad failed');
  assert.deepEqual(
    manifest.opensquad.ides,
    ['antigravity'],
    'ides reflect the real current disk state, not a stale value'
  );
});

test('runInit: the IDE selection warning is printed before OpenSquad runs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  const logger = capturingLogger();
  let logsBeforeOpenSquad = 0;

  await runInit(dir, baseOptions({
    logger,
    openSquadRun: async () => {
      logsBeforeOpenSquad = logger.logs.length;
      await writeClaudeCodeMarker(dir);
      return { success: true, exitCode: 0 };
    },
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.ok(logsBeforeOpenSquad > 0, 'the warning is logged before the subprocess starts');
  assert.match(logger.logs.slice(0, logsBeforeOpenSquad).join('\n'), /Claude Code/);
  assert.match(logger.logs.slice(0, logsBeforeOpenSquad).join('\n'), /seleção de IDEs/);
});
