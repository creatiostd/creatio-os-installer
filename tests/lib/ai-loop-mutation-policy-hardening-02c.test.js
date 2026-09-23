import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { validateTask } from "../../scripts/ai-loop/schemas/task-schema.js";
import Orchestrator from "../../scripts/ai-loop/orchestrator.js";
import { createTestResult } from "../../scripts/ai-loop/schemas/test-result-schema.js";

describe("G — Mutation Policy Schema", () => {
  const baseTask = (policy) => ({
    id: "t", title: "t", scope: { mutationPolicy: policy },
    allowedPaths: ["a"], forbiddenPaths: ["b"], status: "active",
  });
  it("accepts lowercase required", () => { assert.strictEqual(validateTask(baseTask("required")).valid, true); });
  it("accepts lowercase optional", () => { assert.strictEqual(validateTask(baseTask("optional")).valid, true); });
  it("accepts lowercase forbidden", () => { assert.strictEqual(validateTask(baseTask("forbidden")).valid, true); });
  it("rejects uppercase Required", () => { assert.strictEqual(validateTask(baseTask("Required")).valid, false); });
  it("rejects uppercase Optional", () => { assert.strictEqual(validateTask(baseTask("Optional")).valid, false); });
  it("rejects uppercase Forbidden", () => { assert.strictEqual(validateTask(baseTask("Forbidden")).valid, false); });
  it("rejects unknown values", () => { assert.strictEqual(validateTask(baseTask("Wrong")).valid, false); });
});

describe("A — required zero mutation", () => {
  it("rejects zero mutation and never calls downstream", async () => {
    const tmpDir = await mkdtemp(join(tmpdir(), "a-"));
    const aiLoopDir = join(tmpDir, ".ai-loop");
    await mkdir(aiLoopDir, { recursive: true });
    let runTestsCalls = 0;
    let runCodexCalls = 0;
    const orch = new Orchestrator({
      aiLoopDir,
      runClaude: async () => ({ stdout: "done", stderr: "", exitCode: 0, durationMs: 1 }),
      runTests: async () => { runTestsCalls++; return { command: "fake", stdout: "ok", stderr: "", exitCode: 0, durationMs: 1 }; },
      runCodexReviewer: async () => { runCodexCalls++; return { verdict: "ACCEPT", runId: "r1", taskId: "t1", iteration: 0, readOnlyValid: true, stdout: "ok", stderr: "" }; },
    });
    orch.task = {
      id: "t-a", title: "t", status: "active",
      scope: { mutationPolicy: "required" },
      allowedPaths: ["tests/lib/"],
      forbiddenPaths: ["tests/lib/forbidden.tmp"],
    };
    orch.runId = "run-a";
    orch.iteration = 0;
    await writeFile(join(aiLoopDir, "current-task.json"), JSON.stringify(orch.task), "utf8");
    try {
      await orch.run();
      assert.fail("expected mutation rejection");
    } catch (e) {
      const msg = String(e?.message || e);
      assert.ok(msg.includes("mutationPolicy=required") || msg.includes("zero observable") || msg.includes("mutation policy"), "message should mention mutation policy: " + msg);
      assert.ok(!msg.includes("ai-loop/claude-result.json"), "failure must not mention ai-loop/claude-result.json");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
    assert.strictEqual(runTestsCalls, 0, "runTests must not be called");
    assert.strictEqual(runCodexCalls, 0, "runCodexReviewer must not be called");
  });
});

describe("B — required real allowed mutation", () => {
  it("accepts mutation, passes boundary, reaches accepted", async () => {
    const tmpDir = await mkdtemp(join(tmpdir(), "b-"));
    const repoTmp = join(tmpDir, "repo-tmp");
    await mkdir(repoTmp, { recursive: true });
    const aiLoopDir = join(tmpDir, ".ai-loop");
    await mkdir(aiLoopDir, { recursive: true });
    const allowedPath = join("tests/lib/", `ai-loop-mutation-b-${Date.now()}.tmp`);
    const realAllowed = join(process.cwd(), allowedPath);
    await mkdir(join(realAllowed, ".."), { recursive: true });
    let runTestsCalls = 0;
    let runCodexCalls = 0;
    const orch = new Orchestrator({
      aiLoopDir,
      runClaude: async () => {
        await writeFile(realAllowed, "mutated\n", "utf8");
        return { stdout: "Implemented\nREADY", stderr: "", exitCode: 0, durationMs: 1 };
      },
      runTests: async () => { runTestsCalls++; return createTestResult({ command: "fake", exitCode: 0, stdout: "passed", stderr: "", durationMs: 5, taskId: "t-b", runId: "run-b", iteration: 0 }); },
      runCodexReviewer: async () => { runCodexCalls++; return { verdict: "ACCEPT", runId: "run-b", taskId: "t-b", iteration: 0, readOnlyValid: true, stdout: "ok", stderr: "" }; },
    });
    orch.task = {
      id: "t-b", title: "t", status: "active",
      scope: { mutationPolicy: "required" },
      allowedPaths: [allowedPath || "tests/lib/"],
      forbiddenPaths: ["tests/lib/forbidden.tmp"],
    };
    orch.runId = "run-b";
    orch.iteration = 0;
    await writeFile(join(aiLoopDir, "current-task.json"), JSON.stringify(orch.task), "utf8");
    try {
      await orch.run();
      assert.strictEqual(runTestsCalls, 1, "runTests should be called");
      assert.strictEqual(runCodexCalls, 1, "runCodexReviewer should be called once");
      assert.strictEqual(orch.status, "ACCEPTED", "should reach ACCEPTED");
    } finally {
      try { await rm(realAllowed, { force: true }); } catch {}
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("C — required pre-existing untracked unchanged", () => {
  it("pre-existing unchanged does not count, rejects", async () => {
    const tmpDir = await mkdtemp(join(tmpdir(), "c-"));
    const aiLoopDir = join(tmpDir, ".ai-loop");
    await mkdir(aiLoopDir, { recursive: true });
    const allowedPath = join("tests/lib/", `ai-loop-mutation-c-${Date.now()}.tmp`);
    const realAllowed = join(process.cwd(), allowedPath);
    await writeFile(realAllowed, "preexisting\n", "utf8");
    let runTestsCalls = 0;
    let runCodexCalls = 0;
    const orch = new Orchestrator({
      aiLoopDir,
      runClaude: async () => ({ stdout: "done", stderr: "", exitCode: 0, durationMs: 1 }),
      runTests: async () => { runTestsCalls++; return createTestResult({ command: "fake", exitCode: 0, stdout: "ok", stderr: "", durationMs: 1 }); },
      runCodexReviewer: async () => { runCodexCalls++; return { verdict: "ACCEPT", runId: "run-c", taskId: "t-c", iteration: 0, readOnlyValid: true, stdout: "ok", stderr: "" }; },
    });
    orch.task = {
      id: "t-c", title: "t", status: "active",
      scope: { mutationPolicy: "required" },
      allowedPaths: [allowedPath],
      forbiddenPaths: ["tests/lib/forbidden.tmp"],
    };
    orch.runId = "run-c";
    orch.iteration = 0;
    await writeFile(join(aiLoopDir, "current-task.json"), JSON.stringify(orch.task), "utf8");
    try {
      await orch.run();
      assert.fail("expected rejection");
    } catch (e) {
      const msg = String(e?.message || e);
      assert.ok(msg.includes("mutationPolicy=required") || msg.includes("zero observable"), "should reject for zero mutation: " + msg);
    } finally {
      try { await rm(realAllowed, { force: true }); } catch {}
      await rm(tmpDir, { recursive: true, force: true });
    }
    assert.strictEqual(runTestsCalls, 0);
    assert.strictEqual(runCodexCalls, 0);
  });
});

describe("D — optional zero mutation", () => {
  it("executes normal flow with zero mutation", async () => {
    const tmpDir = await mkdtemp(join(tmpdir(), "d-"));
    const aiLoopDir = join(tmpDir, ".ai-loop");
    await mkdir(aiLoopDir, { recursive: true });
    let runTestsCalls = 0;
    let runCodexCalls = 0;
    const orch = new Orchestrator({
      aiLoopDir,
      runClaude: async () => ({ stdout: "done", stderr: "", exitCode: 0, durationMs: 1 }),
      runTests: async () => { runTestsCalls++; return createTestResult({ command: "fake", exitCode: 0, stdout: "ok", stderr: "", durationMs: 1, taskId: "t-d", runId: "run-d", iteration: 0 }); },
      runCodexReviewer: async () => { runCodexCalls++; return { verdict: "ACCEPT", runId: "run-d", taskId: "t-d", iteration: 0, readOnlyValid: true, stdout: "ok", stderr: "" }; },
    });
    orch.task = {
      id: "t-d", title: "t", status: "active",
      scope: { mutationPolicy: "optional" },
      allowedPaths: ["tests/lib/"],
      forbiddenPaths: ["tests/lib/forbidden.tmp"],
    };
    orch.runId = "run-d";
    orch.iteration = 0;
    await writeFile(join(aiLoopDir, "current-task.json"), JSON.stringify(orch.task), "utf8");
    try {
      await orch.run();
      assert.strictEqual(runTestsCalls, 1);
      assert.strictEqual(runCodexCalls, 1);
      assert.strictEqual(orch.status, "ACCEPTED");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("E — forbidden zero mutation", () => {
  it("executes normal flow with zero mutation", async () => {
    const tmpDir = await mkdtemp(join(tmpdir(), "e-"));
    const aiLoopDir = join(tmpDir, ".ai-loop");
    await mkdir(aiLoopDir, { recursive: true });
    let runTestsCalls = 0;
    let runCodexCalls = 0;
    const orch = new Orchestrator({
      aiLoopDir,
      runClaude: async () => ({ stdout: "done", stderr: "", exitCode: 0, durationMs: 1 }),
      runTests: async () => { runTestsCalls++; return createTestResult({ command: "fake", exitCode: 0, stdout: "ok", stderr: "", durationMs: 1, taskId: "t-e", runId: "run-e", iteration: 0 }); },
      runCodexReviewer: async () => { runCodexCalls++; return { verdict: "ACCEPT", runId: "run-e", taskId: "t-e", iteration: 0, readOnlyValid: true, stdout: "ok", stderr: "" }; },
    });
    orch.task = {
      id: "t-e", title: "t", status: "active",
      scope: { mutationPolicy: "forbidden" },
      allowedPaths: ["tests/lib/"],
      forbiddenPaths: ["tests/lib/forbidden.tmp"],
    };
    orch.runId = "run-e";
    orch.iteration = 0;
    await writeFile(join(aiLoopDir, "current-task.json"), JSON.stringify(orch.task), "utf8");
    try {
      await orch.run();
      assert.strictEqual(runTestsCalls, 1);
      assert.strictEqual(runCodexCalls, 1);
      assert.strictEqual(orch.status, "ACCEPTED");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("F — forbidden real allowed mutation", () => {
  it("rejects mutation and never calls downstream", async () => {
    const tmpDir = await mkdtemp(join(tmpdir(), "f-"));
    const aiLoopDir = join(tmpDir, ".ai-loop");
    await mkdir(aiLoopDir, { recursive: true });
    const allowedPath = join("tests/lib/", `ai-loop-mutation-f-${Date.now()}.tmp`);
    const realAllowed = join(process.cwd(), allowedPath);
    await mkdir(join(realAllowed, ".."), { recursive: true });
    let runTestsCalls = 0;
    let runCodexCalls = 0;
    const orch = new Orchestrator({
      aiLoopDir,
      runClaude: async () => {
        await writeFile(realAllowed, "mutated\n", "utf8");
        return { stdout: "done", stderr: "", exitCode: 0, durationMs: 1 };
      },
      runTests: async () => { runTestsCalls++; return createTestResult({ command: "fake", exitCode: 0, stdout: "ok", stderr: "", durationMs: 1 }); },
      runCodexReviewer: async () => { runCodexCalls++; return { verdict: "ACCEPT", runId: "run-f", taskId: "t-f", iteration: 0, readOnlyValid: true, stdout: "ok", stderr: "" }; },
    });
    orch.task = {
      id: "t-f", title: "t", status: "active",
      scope: { mutationPolicy: "forbidden" },
      allowedPaths: [allowedPath],
      forbiddenPaths: ["tests/lib/forbidden.tmp"],
    };
    orch.runId = "run-f";
    orch.iteration = 0;
    await writeFile(join(aiLoopDir, "current-task.json"), JSON.stringify(orch.task), "utf8");
    try {
      await orch.run();
      assert.fail("expected mutation rejection");
    } catch (e) {
      const msg = String(e?.message || e);
      assert.ok(msg.includes("mutationPolicy=forbidden") || msg.includes("observable current-Creator mutation"), "should mention forbidden mutation: " + msg);
    } finally {
      try { await rm(realAllowed, { force: true }); } catch {}
      await rm(tmpDir, { recursive: true, force: true });
    }
    assert.strictEqual(runTestsCalls, 0, "runTests must not be called");
    assert.strictEqual(runCodexCalls, 0, "runCodexReviewer must not be called");
  });
});

describe("H — Creator prose has zero authority", () => {
  it("rejects required despite prose keywords and zero mutation", async () => {
    const tmpDir = await mkdtemp(join(tmpdir(), "h-"));
    const aiLoopDir = join(tmpDir, ".ai-loop");
    await mkdir(aiLoopDir, { recursive: true });
    let runTestsCalls = 0;
    let runCodexCalls = 0;
    const orch = new Orchestrator({
      aiLoopDir,
      runClaude: async () => ({ stdout: "Implemented\nEdited\nREADY_FOR_INDEPENDENT_REVIEW\n", stderr: "", exitCode: 0, durationMs: 1 }),
      runTests: async () => { runTestsCalls++; return createTestResult({ command: "fake", exitCode: 0, stdout: "ok", stderr: "", durationMs: 1 }); },
      runCodexReviewer: async () => { runCodexCalls++; return { verdict: "ACCEPT", runId: "run-h", taskId: "t-h", iteration: 0, readOnlyValid: true, stdout: "ok", stderr: "" }; },
    });
    orch.task = {
      id: "t-h", title: "t", status: "active",
      scope: { mutationPolicy: "required" },
      allowedPaths: ["tests/lib/"],
      forbiddenPaths: ["tests/lib/forbidden.tmp"],
    };
    orch.runId = "run-h";
    orch.iteration = 0;
    await writeFile(join(aiLoopDir, "current-task.json"), JSON.stringify(orch.task), "utf8");
    try {
      await orch.run();
      assert.fail("expected rejection");
    } catch (e) {
      const msg = String(e?.message || e);
      assert.ok(msg.includes("mutationPolicy=required") || msg.includes("zero observable"), "should reject for zero mutation despite prose: " + msg);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
    assert.strictEqual(runTestsCalls, 0);
    assert.strictEqual(runCodexCalls, 0);
  });
});
