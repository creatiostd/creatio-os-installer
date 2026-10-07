import { basename, dirname, resolve } from 'node:path';
import { buildAgentInventory } from '../agent-operations/catalog.js';
import { prepareWorkPlan } from '../agent-operations/planner.js';
import { analyzeTrials } from '../agent-operations/evaluation.js';
import { buildOperationalPreflight } from '../agent-operations/preflight.js';
import { verifyDelivery } from '../agent-operations/delivery.js';
import { estimateServiceEconomics } from '../agent-operations/economics.js';
import { readContained } from '../agent-operations/shared.js';

async function input(path) {
  const absolute=resolve(path);
  return JSON.parse((await readContained(dirname(absolute),basename(absolute))).toString('utf8'));
}

function action(fn) {
  return async options=>{
    try {
      const result=await fn(options);
      console.log(JSON.stringify(result,null,2));
      if (['blocked','failed','needs-review'].includes(result.status) || result.comparison?.status === 'quality-regression') process.exitCode=2;
    } catch(error) {console.error(`Operação recusada: ${error.message}`);process.exitCode=1;}
  };
}

export function registerAgentCommands(program,{sourceRoot}) {
  const agents=program.command('agents').description('Inventário, planejamento, avaliação e verificação dos agentes');
  const catalogOptions=command=>command.option('--root <path>','Raiz explícita da origem ou instalação',process.cwd()).option('--mode <mode>','source ou instance','instance');
  catalogOptions(agents.command('inventory').description('Lista maturidade e dependências sem ativar agentes'))
    .action(action(options=>buildAgentInventory(options)));
  catalogOptions(agents.command('plan').description('Compila um plano de Work e delegações em draft'))
    .requiredOption('--input <path>','Pedido de planejamento em JSON')
    .action(action(async options=>prepareWorkPlan({root:options.root,mode:options.mode,request:await input(options.input)})));
  agents.command('evaluate').description('Compara ensaios com custos e resultados explícitos')
    .requiredOption('--input <path>','Ensaios em JSON')
    .action(action(async options=>analyzeTrials(await input(options.input))));
  agents.command('economics').description('Calcula capacidade e preço mínimo com dados fornecidos')
    .requiredOption('--input <path>','Custos, horas, margem e evidências em JSON')
    .action(action(async options=>estimateServiceEconomics(await input(options.input))));
  agents.command('preflight').description('Verifica instalação, atualização e escopo de conector')
    .option('--root <path>','Raiz da instalação',process.cwd())
    .option('--connector <path>','Pedido opcional de inspeção local-fs em JSON')
    .action(action(async options=>buildOperationalPreflight({instanceRoot:options.root,sourceRoot,connector:options.connector ? await input(options.connector) : undefined})));
  agents.command('delivery').description('Verifica arquivos e evidências de aceite de uma entrega')
    .option('--root <path>','Raiz exata dos artefatos',process.cwd())
    .requiredOption('--input <path>','Manifesto de entrega em JSON')
    .action(action(async options=>verifyDelivery({root:options.root,request:await input(options.input)})));
}
