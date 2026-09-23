// AI-LOOP-0R — execution bridge + bounded sequential driver.

export async function runExecutionBridge(aiLoopDir, opts = {}) {
  const orchestratorPath =
    new URL('../../scripts/ai-loop/orchestrator.js', import.meta.url).pathname;

  const { default: Orchestrator } = await import(orchestratorPath);

  const orch = new Orchestrator({
    aiLoopDir,
    maxIterations: opts.maxIterations ?? 3,
    runClaude: opts.runClaude,
    runCodexReviewer: opts.runCodexReviewer,
    runTests: opts.runTests,
  });

  let result = null;
  let passes = 0;

  while (true) {
    result = await orch.run();
    passes += 1;

    if (result.status !== 'REVISE') {
      return result;
    }

    // Deterministic hard bound. Not polling: each pass is one real
    // Creator -> Critic iteration.
    if (passes > orch.maxIterations) {
      throw new Error(
        `AI_LOOP_DRIVER_BOUND_EXCEEDED: ${passes}/${orch.maxIterations}`
      );
    }
  }
}

export default { runExecutionBridge };
