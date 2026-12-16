import { performance } from "node:perf_hooks";
import type { TestRunner, TestRunResult } from "../runners/runner-interface.js";
import type { Mutant, MutantResult } from "../types/domain.js";
import { testMutant, type MutantRunContext } from "./mutant-task.js";
import { createSandbox, type Sandbox, type SandboxFactory } from "./sandbox.js";
import { runWorkerPool } from "./worker-pool.js";

/** Lower bound of the per-mutant timeout, so very fast suites still get a fair chance. */
export const MIN_MUTANT_TIMEOUT_MS = 2000;
/** A mutant may run this many times longer than the baseline before it times out. */
export const MUTANT_TIMEOUT_FACTOR = 3;

/** Inputs of {@link executeMutants}. */
export interface ExecutorOptions {
  readonly repoDir: string;
  /** Mutants to test; all must belong to `runner`'s language. */
  readonly mutants: readonly Mutant[];
  /** Head source of every mutated file, keyed by repository-relative path. */
  readonly sources: ReadonlyMap<string, string>;
  readonly runner: TestRunner;
  /** Number of parallel workers (`mutation.concurrency`). */
  readonly concurrency: number;
  /** Wall-clock budget for baseline plus mutants (`mutation.max_runtime_seconds`). */
  readonly maxRuntimeSeconds: number;
  /** Sandbox factory; defaults to {@link createSandbox}. */
  readonly createSandbox?: SandboxFactory;
  /** Millisecond clock; defaults to `performance.now()`. */
  readonly now?: () => number;
}

/** Outcome of a mutation run. */
export type ExecutionReport =
  | {
      /** The unmodified code failed its own tests, so no mutant was tested. */
      readonly kind: "baseline_failed";
      readonly baseline: TestRunResult;
    }
  | {
      readonly kind: "completed";
      /** Baseline runtime `T_base`, or `null` when no related tests exist. */
      readonly baselineMs: number | null;
      readonly results: readonly MutantResult[];
      /** Mutants skipped because the global runtime budget ran out. */
      readonly untested: readonly Mutant[];
    };

/** The per-mutant timeout: `Math.max(2000, T_base * 3)`. */
export function mutantTimeoutMs(baselineMs: number): number {
  return Math.max(MIN_MUTANT_TIMEOUT_MS, baselineMs * MUTANT_TIMEOUT_FACTOR);
}

async function relatedTestsByFile(
  options: ExecutorOptions,
): Promise<ReadonlyMap<string, readonly string[]>> {
  const paths = [...new Set(options.mutants.map((mutant) => mutant.path))];
  const entries = await Promise.all(
    paths.map(async (path) => [path, await options.runner.findRelatedTests(options.repoDir, [path])] as const),
  );
  return new Map(entries);
}

function completedReport(
  mutants: readonly Mutant[],
  outcomes: readonly (MutantResult | null)[],
  baselineMs: number | null,
): ExecutionReport {
  const results = outcomes.filter((outcome) => outcome !== null);
  const untested = mutants.filter((_, index) => outcomes[index] === null);
  return { kind: "completed", baselineMs, results, untested };
}

/**
 * Creates `count` more worker sandboxes and adds them to `sandboxes`. Every
 * sandbox that was created is added even if another one fails, so the caller
 * can still dispose all of them.
 */
async function addWorkers(options: ExecutorOptions, factory: SandboxFactory, sandboxes: Sandbox[], count: number): Promise<void> {
  const created = await Promise.allSettled(Array.from({ length: count }, () => factory(options.repoDir)));
  for (const outcome of created) {
    if (outcome.status === "fulfilled") sandboxes.push(outcome.value);
  }
  const failure = created.find((outcome) => outcome.status === "rejected");
  if (failure !== undefined) throw failure.reason;
}

/** Runs the baseline in `sandboxes[0]`, then every mutant across all workers. */
async function runInSandboxes(
  options: ExecutorOptions,
  factory: SandboxFactory,
  sandboxes: [Sandbox, ...Sandbox[]],
  context: Omit<MutantRunContext, "mutantTimeoutMs">,
): Promise<ExecutionReport> {
  const [first] = sandboxes;
  const allTests = [...new Set([...context.testsByFile.values()].flat())].sort();
  const baseline = await options.runner.runTests(first.dir, allTests, Math.max(0, context.deadline - context.now()));
  if (baseline.status !== "passed") return { kind: "baseline_failed", baseline };
  const workerCount = Math.min(Math.max(1, options.concurrency), options.mutants.length);
  await addWorkers(options, factory, sandboxes, workerCount - 1);
  const runContext = { ...context, mutantTimeoutMs: mutantTimeoutMs(baseline.durationMs) };
  const outcomes = await runWorkerPool(sandboxes, options.mutants, (sandbox, mutant) =>
    testMutant(runContext, sandbox, mutant),
  );
  return completedReport(options.mutants, outcomes, baseline.durationMs);
}

/**
 * Tests every mutant against its related tests in parallel, isolated sandboxes.
 *
 * Measures the baseline runtime `T_base` on unmodified code first and aborts
 * when the baseline fails. Each mutant then runs with a timeout of
 * `Math.max(2000, T_base * 3)`; once `maxRuntimeSeconds` has elapsed no new
 * mutant starts and the rest are reported as `untested`.
 */
export async function executeMutants(options: ExecutorOptions): Promise<ExecutionReport> {
  const now = options.now ?? ((): number => performance.now());
  const deadline = now() + options.maxRuntimeSeconds * 1000;
  const testsByFile = await relatedTestsByFile(options);
  const hasTests = [...testsByFile.values()].some((tests) => tests.length > 0);
  if (!hasTests) {
    const survivors = options.mutants.map((mutant): MutantResult => ({ mutant, status: "survived", durationMs: 0 }));
    return completedReport(options.mutants, survivors, null);
  }
  const factory = options.createSandbox ?? createSandbox;
  const sandboxes: [Sandbox, ...Sandbox[]] = [await factory(options.repoDir)];
  try {
    const context = { runner: options.runner, sources: options.sources, testsByFile, deadline, now };
    return await runInSandboxes(options, factory, sandboxes, context);
  } finally {
    await Promise.all(sandboxes.map((sandbox) => sandbox.dispose()));
  }
}
