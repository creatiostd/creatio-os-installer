import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
