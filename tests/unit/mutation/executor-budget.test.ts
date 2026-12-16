import { describe, expect, it } from "vitest";
import { executeMutants, type ExecutorOptions } from "../../../src/mutation/executor.js";
import type { TestRunner, TestRunResult } from "../../../src/runners/runner-interface.js";
import { fakeSandboxes, run, scriptedRunner, type FakeSandboxes } from "./fakes.js";
import { fakeMutant } from "./helpers.js";

const MUTANTS = [0, 1, 2, 3].map((offset) => fakeMutant("src/a.ts", "x", "y", offset));
const RELATED = { "src/a.ts": ["a.test.ts"] };

function options(runner: TestRunner, sandboxes: FakeSandboxes, overrides: Partial<ExecutorOptions> = {}): ExecutorOptions {
  return {
    repoDir: "/repo",
    mutants: MUTANTS,
    sources: new Map([["src/a.ts", "xxxx"]]),
    runner,
    concurrency: 1,
    maxRuntimeSeconds: 60,
    createSandbox: sandboxes.factory,
    ...overrides,
  };
}

/** A clock that only moves when a test run "takes" time. */
function steppingClock(stepMs: number): { readonly now: () => number; readonly advance: () => void } {
  let time = 0;
  return { now: () => time, advance: () => { time += stepMs; } };
}

describe("executeMutants timeouts", () => {
  it("passes Math.max(2000, T_base * 3) as the per-mutant timeout", async () => {
    const sandboxes = fakeSandboxes();
    const { runner, calls } = scriptedRunner(sandboxes, RELATED, () => run("passed", 1000));
    await executeMutants(options(runner, sandboxes, { mutants: MUTANTS.slice(0, 1), now: () => 0 }));
    expect(calls.map((call) => call.timeoutMs)).toEqual([60_000, 3000]);
  });

  it("records runner timeouts as `timeout`", async () => {
    const sandboxes = fakeSandboxes();
    const { runner } = scriptedRunner(sandboxes, RELATED, (_call, index) => run(index === 0 ? "passed" : "timeout"));
    const report = await executeMutants(options(runner, sandboxes, { mutants: MUTANTS.slice(0, 1) }));
    expect(report.kind === "completed" && report.results[0]?.status).toBe("timeout");
  });
});

describe("executeMutants global budget", () => {
  it("stops starting mutants once max_runtime_seconds is spent", async () => {
    const sandboxes = fakeSandboxes();
    const clock = steppingClock(4000);
    const decide = (): TestRunResult => {
      clock.advance();
      return run("passed", 1000);
    };
    const { runner, calls } = scriptedRunner(sandboxes, RELATED, decide);
    const report = await executeMutants(options(runner, sandboxes, { maxRuntimeSeconds: 10, now: clock.now }));
    // Baseline ends at 4 s, mutant 1 at 8 s, mutant 2 starts with 2 s left (capped timeout), then the budget is gone.
    expect(calls.map((call) => call.timeoutMs)).toEqual([10_000, 3000, 2000]);
    expect(report).toMatchObject({ kind: "completed", untested: MUTANTS.slice(2) });
    expect(report.kind === "completed" && report.results).toHaveLength(2);
  });

  it("counts a timeout caused by the budget cap as untested, not as a killed mutant", async () => {
    const sandboxes = fakeSandboxes();
    const clock = steppingClock(4000);
    const decide = (_call: unknown, index: number): TestRunResult => {
      clock.advance();
      return run(index === 2 ? "timeout" : "passed", 1000);
    };
    const { runner } = scriptedRunner(sandboxes, RELATED, decide);
    const report = await executeMutants(options(runner, sandboxes, { maxRuntimeSeconds: 10, now: clock.now }));
    expect(report).toMatchObject({ kind: "completed", untested: MUTANTS.slice(1) });
  });
});

describe("executeMutants concurrency", () => {
  it("runs at most `concurrency` mutants at once, each in its own sandbox", async () => {
    const sandboxes = fakeSandboxes();
    let running = 0;
    let peak = 0;
    const decide = async (): Promise<TestRunResult> => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return run("passed");
    };
    const { runner, calls } = scriptedRunner(sandboxes, RELATED, decide);
    await executeMutants(options(runner, sandboxes, { concurrency: 3 }));
    expect(peak).toBe(3);
    expect(sandboxes.disks.size).toBe(3);
    expect(new Set(calls.slice(1).map((call) => call.workDir)).size).toBe(3);
  });
});
