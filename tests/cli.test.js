import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const binPath = join(__dirname, '..', 'bin', 'creatio-os.js');
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));

test('creatio-os --version prints the package version', () => {
  const output = execFileSync('node', [binPath, '--version']).toString().trim();
  assert.equal(output, pkg.version);
});

test('creatio-os --help mentions the program name', () => {
  const output = execFileSync('node', [binPath, '--help']).toString();
  assert.match(output, /creatio-os/);
});

test('creatio-os init on a corrupt manifest fails cleanly, without a stack trace', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-cli-'));
  await writeFile(join(dir, '.creatio-os.json'), 'not json {', 'utf-8');

  let failure = null;
  try {
    execFileSync('node', [binPath, 'init'], { cwd: dir, stdio: 'pipe' });
  } catch (err) {
    failure = err;
  }

  assert.ok(failure, 'the command must fail');
  assert.notEqual(failure.status, 0);

  const stderr = failure.stderr.toString();
  assert.match(stderr, /manifesto \.creatio-os\.json existe mas não é um JSON válido/);
  assert.match(stderr, /renomeie/);
  assert.doesNotMatch(stderr, /SyntaxError/);
  assert.doesNotMatch(stderr, /\n\s+at /);
  assert.doesNotMatch(stderr, /apague|delete|remova/i);
});
