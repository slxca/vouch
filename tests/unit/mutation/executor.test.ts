import { describe, expect, it } from "vitest";
import { executeMutants, mutantTimeoutMs, type ExecutorOptions } from "../../../src/mutation/executor.js";
import type { TestRunner } from "../../../src/runners/runner-interface.js";
import { fakeSandboxes, run, scriptedRunner, type FakeSandboxes } from "./fakes.js";
import { fakeMutant } from "./helpers.js";

const SOURCE = "a + b";
const PLUS_TO_MINUS = fakeMutant("src/a.ts", "+", "-", 2);
const A_TO_C = fakeMutant("src/a.ts", "a", "c", 0);

function options(runner: TestRunner, sandboxes: FakeSandboxes, overrides: Partial<ExecutorOptions> = {}): ExecutorOptions {
  return {
    repoDir: "/repo",
    mutants: [PLUS_TO_MINUS, A_TO_C],
    sources: new Map([["src/a.ts", SOURCE]]),
    runner,
    concurrency: 1,
    maxRuntimeSeconds: 60,
    createSandbox: sandboxes.factory,
    ...overrides,
  };
}

describe("executeMutants baseline", () => {
  it("aborts without testing mutants when the baseline fails", async () => {
    const sandboxes = fakeSandboxes();
    const { runner, calls } = scriptedRunner(sandboxes, { "src/a.ts": ["a.test.ts"] }, () => run("failed"));
    const report = await executeMutants(options(runner, sandboxes));
    expect(report.kind).toBe("baseline_failed");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.files.size).toBe(0);
    expect(sandboxes.disposed.size).toBe(sandboxes.disks.size);
  });

  it("treats a baseline timeout as a failed baseline", async () => {
    const sandboxes = fakeSandboxes();
    const { runner } = scriptedRunner(sandboxes, { "src/a.ts": ["a.test.ts"] }, () => run("timeout"));
    expect((await executeMutants(options(runner, sandboxes))).kind).toBe("baseline_failed");
  });

  it("lets every mutant survive without running tests when none are related", async () => {
    const sandboxes = fakeSandboxes();
    const { runner, calls } = scriptedRunner(sandboxes, {}, () => run("passed"));
    const report = await executeMutants(options(runner, sandboxes));
    expect(report).toMatchObject({ kind: "completed", baselineMs: null, untested: [] });
    expect(report.kind === "completed" && report.results.map((result) => result.status)).toEqual(["survived", "survived"]);
    expect(calls).toEqual([]);
    expect(sandboxes.disks.size).toBe(0);
  });
});

describe("executeMutants results", () => {
  it("kills mutants whose tests fail and keeps survivors, in input order", async () => {
    const sandboxes = fakeSandboxes();
    const { runner } = scriptedRunner(sandboxes, { "src/a.ts": ["a.test.ts"] }, (call) =>
      run(call.files.get("src/a.ts") === "a - b" ? "failed" : "passed"),
    );
    const report = await executeMutants(options(runner, sandboxes));
    expect(report.kind === "completed" && report.results.map((result) => result.status)).toEqual(["killed", "survived"]);
  });

  it("restores the original file and disposes every sandbox", async () => {
    const sandboxes = fakeSandboxes();
    const { runner } = scriptedRunner(sandboxes, { "src/a.ts": ["a.test.ts"] }, () => run("passed"));
    await executeMutants(options(runner, sandboxes, { concurrency: 2 }));
    for (const disk of sandboxes.disks.values()) expect(disk.get("src/a.ts")).toBe(SOURCE);
    expect([...sandboxes.disposed].sort()).toEqual([...sandboxes.disks.keys()].sort());
  });

  it("reports a mutant whose original text no longer matches as an error", async () => {
    const sandboxes = fakeSandboxes();
    const { runner } = scriptedRunner(sandboxes, { "src/a.ts": ["a.test.ts"] }, () => run("passed"));
    const stale = fakeMutant("src/a.ts", "*", "/", 2);
    const report = await executeMutants(options(runner, sandboxes, { mutants: [stale] }));
    expect(report.kind === "completed" && report.results[0]?.status).toBe("error");
  });
});

describe("mutantTimeoutMs", () => {
  it.each([
    [0, 2000],
    [500, 2000],
    [1000, 3000],
    [4000, 12_000],
  ])("T_base %i ms gives %i ms", (baselineMs, expected) => {
    expect(mutantTimeoutMs(baselineMs)).toBe(expected);
  });
});
