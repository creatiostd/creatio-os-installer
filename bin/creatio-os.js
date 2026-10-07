#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Command } from 'commander';
import { runInit } from '../src/commands/init.js';
import { diagnoseInstance } from '../src/lib/instanceDoctor.js';
import { applyInstanceUpdate, planInstanceUpdate } from '../src/lib/instanceUpdater.js';
import { buildFirstUseGuide } from '../src/lib/firstUseGuide.js';
import { inspectProductionRoot } from '../src/connectors/local-fs-production-root.js';
import { startLoop, getLoopStatus, stopLoop } from '../src/lib/loopController.js';
import { LOOP_CONTROLLER_ERROR_CODES } from '../src/lib/loopController.js';
import { runExecutionBridge } from '../src/lib/loopExecution.js';
import { registerAgentCommands } from '../src/commands/agents.js';
import { runClaimsCheck } from '../src/commands/claims.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));

const program = new Command();
program
  .name('creatio-os')
  .description('CLI interno da Creatio Studio para inicializar ambientes de cliente')
  .version(pkg.version);

registerAgentCommands(program, { sourceRoot: join(__dirname, '..') });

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

program
  .command('doctor')
  .description('Verifica a instalação e o workspace da pasta atual sem alterar arquivos')
  .action(async () => {
    try {
      const result = await diagnoseInstance(process.cwd());
      console.log(result.ok ? 'Instância íntegra.' : `Instância com ${result.issues.length} problema(s):`);
      for (const issue of result.issues) console.log(`  - ${issue}`);
      if (!result.ok) process.exitCode = 1;
    } catch (error) {
      console.error(`Falha no diagnóstico: ${error.message}`);
      process.exitCode = 1;
    }
  });

program
  .command('first-use')
  .description('Mostra a jornada inicial e os pontos de decisão sem executar trabalho')
  .action(async () => {
    try {
      const diagnosis = await diagnoseInstance(process.cwd());
      if (!diagnosis.ok) {
        console.error(`Instância precisa de diagnóstico: ${diagnosis.issues.join('; ')}`);
        process.exitCode = 1;
        return;
      }
      console.log(await buildFirstUseGuide(process.cwd()));
    } catch (error) {
      console.error(`Falha no guia: ${error.message}`);
      process.exitCode = 1;
    }
  });

program
  .command('update')
  .description('Planeja atualização do Studio gerenciado; use --apply para executar')
  .option('--apply', 'Aplicar uma atualização de versão validada')
  .action(async ({ apply }) => {
    try {
      const options = { sourceRoot: join(__dirname, '..') };
      const plan = apply
        ? await applyInstanceUpdate(process.cwd(), options)
        : await planInstanceUpdate(process.cwd(), options);
      if (!plan.ready) {
        console.error(`Atualização bloqueada: ${plan.issues.join('; ')}`);
        process.exitCode = 1;
        return;
      }
      if (plan.actions.length === 0) {
        console.log('Studio gerenciado já está na versão atual. Nenhuma alteração.');
        return;
      }
      for (const action of plan.actions) console.log(`${action.kind}: ${action.from} -> ${action.to}`);
      const warnings = plan.warnings ?? [];
      for (const warning of warnings) console.error(`Aviso [${warning.code}]: ${warning.message}`);
      console.log(apply
        ? warnings.length ? 'Atualização aplicada com avisos. Revise a auditoria pendente.' : 'Atualização aplicada.'
        : 'Prévia apenas. Use --apply para executar.');
    } catch (error) {
      if (error.partialUpdate?.studioApplied) {
        console.error('Studio aplicado, mas a atualização da instância ficou incompleta. Nenhum rollback automático foi executado; verifique o estado antes de outra operação.');
        for (const warning of error.partialUpdate.warnings) {
          console.error(`Aviso [${warning.code}]: ${warning.message}`);
        }
      }
      console.error(`Falha na atualização: ${error.message}`);
      process.exitCode = 1;
    }
  });

program
  .command('verify-root')
  .description('Inspeciona uma raiz candidata à leitura em produção, sem ativar conector')
  .requiredOption('--root <absolute-path>', 'Diretório candidato')
  .requiredOption('--client-id <id>', 'Cliente exato')
  .requiredOption('--work-id <id>', 'Work exato')
  .requiredOption('--path <relative-path>', 'Caminho relativo solicitado', (value, previous) => [...previous, value], [])
  .action(async (options) => {
    try {
      const result = await inspectProductionRoot({
        root: options.root,
        paths: options.path,
        clientId: options.clientId,
        workId: options.workId,
      });
      console.log(JSON.stringify(result, null, 2));
      console.log('Revisão de conteúdo e decisão de ativação continuam pendentes.');
    } catch (error) {
      console.error(`Raiz recusada: ${error.message}`);
      process.exitCode = 1;
    }
  });

program
  .command('loop')
  .description('Controle explícito do AI Loop por tarefa (não global)')
  .addCommand(
    new Command('start')
      .description('Ativar Loop para uma tarefa definida')
      .requiredOption('--task-id <id>', 'ID da tarefa')
      .requiredOption('--objective <text>', 'Objetivo da tarefa')
      .requiredOption('--scope <json>', 'Scope (JSON)')
      .option('--allowed-paths <arr>', 'Caminhos permitidos (JSON array)', '[]')
      .option('--forbidden-paths <arr>', 'Caminhos proibidos (JSON array)', '[]')
      .option('--max-iterations <n>', 'Máximo de iterações', '3')
      .action(async (opts) => {
        try {
          const aiLoopDir = join(process.cwd(), '.ai-loop');
          const task = {
            id: opts.taskId,
            objective: opts.objective,
            scope: JSON.parse(opts.scope),
            allowedPaths: JSON.parse(opts.allowedPaths),
            forbiddenPaths: JSON.parse(opts.forbiddenPaths),
            maxIterations: parseInt(opts.maxIterations, 10),
          };
          await startLoop(aiLoopDir, task);
          console.log('✅ Loop ativado para a tarefa:', opts.taskId);
          console.log('   Objetivo:', opts.objective);
          console.log('   Max iterações:', task.maxIterations);
          // Execution wiring: ACTIVATING -> orchestrator (synchronous)
          try {
            await runExecutionBridge(aiLoopDir);
            console.log('✅ Orchestrator executado. Loop prossegue.');
          } catch (orchErr) {
            console.error('❌ Falha no orchestrator (recuperação terminal):', orchErr.message);
            // Preserve audit and reset to IDLE per existing contract
            const { stopLoop } = await import('../src/lib/loopController.js');
            await stopLoop(aiLoopDir);
            console.error('⏹ Loop resetado para IDLE após falha (audit preservado)');
            process.exitCode = 1;
          }
        } catch (err) {
          if (err.code === LOOP_CONTROLLER_ERROR_CODES.DOUBLE_ACTIVE) {
            console.error('❌ Loop já ativo:', err.message);
          } else if (err.code === LOOP_CONTROLLER_ERROR_CODES.INVALID_TASK) {
            console.error('❌ Tarefa inválida:', err.message);
          } else {
            console.error('❌ Erro ao ativar Loop:', err.message);
          }
          process.exitCode = 1;
        }
      }),
  )
  .addCommand(
    new Command('status')
      .description('Status somente leitura do Loop')
      .action(async () => {
        try {
          const aiLoopDir = join(process.cwd(), '.ai-loop');
          const status = await getLoopStatus(aiLoopDir);
          console.log('Status do AI Loop:');
          console.log('  Ativo:', status.active ? 'sim' : 'não');
          console.log('  Estado:', status.status);
          console.log('  Task ID:', status.taskId || 'nenhum');
          console.log('  Objetivo:', status.objective || 'nenhum');
          console.log('  Iteração:', status.iteration, '/', status.maxIterations);
          console.log('  Último veredito:', status.lastVerdict || 'nenhum');
          if (status.currentTask) {
            console.log('  Tarefa atual:', JSON.stringify(status.currentTask, null, 2));
          }
        } catch (err) {
          console.error('❌ Erro ao ler status:', err.message);
          process.exitCode = 1;
        }
      }),
  )
  .addCommand(
    new Command('stop')
      .description('Desativar Loop preservando audit trail')
      .action(async () => {
        try {
          const aiLoopDir = join(process.cwd(), '.ai-loop');
          await stopLoop(aiLoopDir);
          console.log('✅ Loop desativado. Audit trail preservado.');
        } catch (err) {
          console.error('❌ Erro ao desativar Loop:', err.message);
          process.exitCode = 1;
        }
      }),
  );

program
  .command('claims')
  .description('Verificação de afirmações em deliverables do Studio')
  .addCommand(
    new Command('check')
      .description('Extrai e verifica afirmações; escreve o registro de afirmações (ledger)')
      .argument('[deliverable]', 'deliverable markdown a verificar')
      .option('--benchmarks <yaml>', 'registro de benchmarks do cliente')
      .option('--corpus <md>', 'competitive-corpus que o deliverable citou')
      .option('--as-of <date>', 'data de referência ISO (padrão: hoje, UTC)')
      .option('--out <path>', 'caminho do ledger (padrão: <deliverable>.claims.md)')
      // Usage errors exit 2, not commander's default 1: exit 1 means "a claim blocks".
      .exitOverride((err) => process.exit(err.exitCode === 0 ? 0 : 2))
      .action(async (deliverable, opts) => {
        process.exitCode = await runClaimsCheck(deliverable, opts);
      }),
  );

program.parse(process.argv);
