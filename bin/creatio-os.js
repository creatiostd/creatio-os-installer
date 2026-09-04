#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Command } from 'commander';
import { runInit } from '../src/commands/init.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));

const program = new Command();
program
  .name('creatio-os')
  .description('CLI interno da Creatio Studio para inicializar ambientes de cliente')
  .version(pkg.version);

program
  .command('init')
  .description('Inicializa o Creative & Marketing OS e o OpenSquad na pasta atual')
  .action(async () => {
    try {
      const result = await runInit(process.cwd(), {
        installerVersion: pkg.version,
        // W5: canonical context templates are now authoritative under
        // studio/context-templates/. Product/scaffold consumes from the
        // Studio source — no duplicate editable copy under src/templates/.
        templatesDir: join(__dirname, '..', 'studio', 'context-templates'),
        skillsSourceDir: join(__dirname, '..', 'resources', 'skills'),
        managedResourcesDir: join(__dirname, '..', 'resources'),
        // V1-C1: closed managed Studio package source. The install
        // step is run for fresh installs and resume flows only;
        // legacy/short-circuit paths keep their existing managed/
        // tree untouched (no auto-upgrade).
        studioSourceDir: join(__dirname, '..', 'studio'),
      });

      if (result.status !== 'ready') {
        process.exitCode = 1;
      }
    } catch (err) {
      if (err.code === 'CREATIO_OS_INVALID_MANIFEST' || err.code === 'CREATIO_OS_MANAGED_RESOURCE_DRIFT') {
        console.error(`\n❌ ${err.message}\n`);
      } else {
        console.error(`\n❌ Ocorreu um erro inesperado: ${err.message}\n`);
      }
      process.exitCode = 1;
    }
  });

program.parse(process.argv);
