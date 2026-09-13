// AI-LOOP-0R — src/lib/loopExecution.js
// Execution bridge: activation -> orchestrator.
// Preserves LoopController responsibilities; does NOT own state machine.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function runExecutionBridge(aiLoopDir) {
  // Resolve installed orchestrator relative to this module (works in source and installed project)
  const orchestratorPath = new URL('../../scripts/ai-loop/orchestrator.js', import.meta.url).pathname;

  // Dynamic import to avoid hard-coupling at module load time
  const { default: Orchestrator } = await import(orchestratorPath);

  const orch = new Orchestrator({ maxIterations: 3 });
  // The orchestrator resolves its .ai-loop dir via __dirname; we ensure it uses the correct one
  // by overriding stateFile/taskFile if needed, but orchestrator uses its own __dirname.
  // For this bridge, run synchronously after activation and let orchestrator manage state.
  const result = await orch.run();
  return result;
}
