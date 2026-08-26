#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Command } from 'commander';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));

const program = new Command();
program
  .name('creatio-os')
  .description('CLI interno da Creatio Studio para inicializar ambientes de cliente')
  .version(pkg.version);

program.parse(process.argv);
