import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runInit } from '../../src/commands/init.js';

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

test('runInit: fresh directory, successful OpenSquad, ends ready with all artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  await access(join(dir, 'brand', 'context.md'));
  await access(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'));

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'ready');
  assert.equal(manifest.opensquad.version, '0.1.15');
  assert.equal(manifest.client.name, 'Acme');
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
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  assert.equal(wizardCalls, 1, 'wizard must not be called again on resume');
});

test('runInit: already-ready directory aborts without touching anything', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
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
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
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
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
});
