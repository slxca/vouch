import type { TestRunner, TestRunResult, TestRunStatus } from "../runners/runner-interface.js";
import type { Mutant, MutantResult, MutantStatus } from "../types/domain.js";
import type { Sandbox } from "./sandbox.js";

/** Shared, read-only state for testing mutants inside worker sandboxes. */
export interface MutantRunContext {
  readonly runner: TestRunner;
  /** Head source of every mutated file, keyed by repository-relative path. */
  readonly sources: ReadonlyMap<string, string>;
  /** Related test files per production file. */
  readonly testsByFile: ReadonlyMap<string, readonly string[]>;
  /** Clock value after which no new mutant may start. */
  readonly deadline: number;
  /** Per-mutant timeout, `Math.max(2000, T_base * 3)`. */
  readonly mutantTimeoutMs: number;
  readonly now: () => number;
}

/** Failing tests kill a mutant; passing tests let it survive. */
const MUTANT_STATUS_BY_RUN: Readonly<Record<TestRunStatus, MutantStatus>> = {
  failed: "killed",
  passed: "survived",
  timeout: "timeout",
  error: "error",
};

/** True when a mutant counts as detected for the kill rate (timeouts count as killed). */
export function isKilled(status: MutantStatus): boolean {
  return status === "killed" || status === "timeout";
}

/**
 * Applies a mutant's offset replacement to the original source. Returns
 * `null` when the source at the offsets no longer matches `mutant.original`.
 */
export function applyMutant(source: string, mutant: Mutant): string | null {
  if (source.slice(mutant.startOffset, mutant.endOffset) !== mutant.original) return null;
  return source.slice(0, mutant.startOffset) + mutant.replacement + source.slice(mutant.endOffset);
}

interface MutatedFile {
  readonly original: string;
  readonly mutated: string;
}

function mutatedFile(context: MutantRunContext, mutant: Mutant): MutatedFile | null {
  const original = context.sources.get(mutant.path);
  if (original === undefined) return null;
  const mutated = applyMutant(original, mutant);
  return mutated === null ? null : { original, mutated };
}

function testsFor(context: MutantRunContext, mutant: Mutant): readonly string[] {
  return context.testsByFile.get(mutant.path) ?? [];
}

/** Writes the mutant, runs the tests and always restores the original file. */
async function runMutated(
  context: MutantRunContext,
  sandbox: Sandbox,
  request: { readonly mutant: Mutant; readonly file: MutatedFile; readonly tests: readonly string[] },
  timeoutMs: number,
): Promise<TestRunResult> {
  const { mutant, file, tests } = request;
  try {
    await sandbox.writeFile(mutant.path, file.mutated);
    return await context.runner.runTests(sandbox.dir, tests, timeoutMs);
  } catch (error) {
    return { status: "error", durationMs: 0, output: String(error) };
  } finally {
    await sandbox.writeFile(mutant.path, file.original);
  }
}

/**
 * Tests one mutant inside `sandbox`. Returns `null` when the global budget
 * ran out before (or while) the mutant was tested, so it counts as untested.
 * Mutants without related tests survive without running anything.
 */
export async function testMutant(
  context: MutantRunContext,
  sandbox: Sandbox,
  mutant: Mutant,
): Promise<MutantResult | null> {
  const tests = testsFor(context, mutant);
  if (tests.length === 0) return { mutant, status: "survived", durationMs: 0 };
  const remainingMs = context.deadline - context.now();
  if (remainingMs <= 0) return null;
  const file = mutatedFile(context, mutant);
  if (file === null) return { mutant, status: "error", durationMs: 0 };
  const timeoutMs = Math.min(context.mutantTimeoutMs, remainingMs);
  const run = await runMutated(context, sandbox, { mutant, file, tests }, timeoutMs);
  // A run cut short by the global budget proves nothing about the mutant.
  if (run.status === "timeout" && timeoutMs < context.mutantTimeoutMs) return null;
  return { mutant, status: MUTANT_STATUS_BY_RUN[run.status], durationMs: run.durationMs };
}
