import type { VouchConfig } from "../config/schema.js";
import type { GitReader } from "../git/file-reader.js";
import type { ParsedFileDiff } from "../git/diff-parser.js";
import { classifyFile } from "../git/classifier.js";
import { findAllowReason } from "../guards/allow-directive.js";
import { executeMutants } from "../mutation/executor.js";
import { generateMutants, type MutationTarget } from "../mutation/generator.js";
import type { TestRunner } from "../runners/runner-interface.js";
import type { Mutant, MutantResult } from "../types/domain.js";
import { languageOfPath } from "./languages.js";

/** Inputs of {@link runMutationStage}. */
export interface MutationStageInput {
  readonly diffs: readonly ParsedFileDiff[];
  readonly git: GitReader;
  readonly config: VouchConfig;
  readonly runners: readonly TestRunner[];
  readonly repoDir: string;
}

/** Outcome of the mutation stage. */
export type MutationOutcome =
  | { readonly kind: "baseline_failed"; readonly runner: string; readonly output: string }
  | { readonly kind: "completed"; readonly results: readonly MutantResult[]; readonly untested: number };

/** Runs the mutation stage; injectable so the CLI can be tested without real test runs. */
export type MutationStage = (input: MutationStageInput) => Promise<MutationOutcome>;

async function loadSources(input: MutationStageInput): Promise<ReadonlyMap<string, string>> {
  const prodDiffs = input.diffs.filter((diff) => {
    const fileClass = classifyFile(diff.filePath);
    const language = languageOfPath(diff.filePath);
    return (fileClass === "ts-prod" || fileClass === "py-prod") && language !== null && input.config.languages.includes(language);
  });
  const entries = await Promise.all(
    prodDiffs.map(async (diff) => [diff.filePath, await input.git.readWorkingFile(diff.filePath)] as const),
  );
  return new Map(entries.filter((entry): entry is readonly [string, string] => entry[1] !== null));
}

/** Mutants on a line carrying (or following) a `vouch-allow` comment are skipped. */
function isAllowed(mutant: Mutant, sources: ReadonlyMap<string, string>): boolean {
  const language = languageOfPath(mutant.path);
  const lines = sources.get(mutant.path)?.split(/\r?\n/) ?? [];
  const nearby = [lines[mutant.line - 1], lines[mutant.line - 2]];
  return language !== null && nearby.some((line) => line !== undefined && findAllowReason(line, language) !== null);
}

function toTargets(input: MutationStageInput, sources: ReadonlyMap<string, string>): readonly MutationTarget[] {
  return input.diffs.flatMap((diff) => {
    const source = sources.get(diff.filePath);
    return source === undefined ? [] : [{ path: diff.filePath, source, addedRanges: diff.addedRanges }];
  });
}

/** Generates diff-scoped mutants and tests them with every detected runner. */
export const runMutationStage: MutationStage = async (input) => {
  const sources = await loadSources(input);
  const mutants = generateMutants(toTargets(input, sources), input.config.mutation.operators).filter(
    (mutant) => !isAllowed(mutant, sources),
  );
  const jobs = input.runners.map((runner) => ({
    runner,
    mutants: mutants.filter((mutant) => languageOfPath(mutant.path) === runner.language),
  }));
  const active = jobs.filter((job) => job.mutants.length > 0);
  const results: MutantResult[] = [];
  let untested = 0;
  for (const { runner, mutants: runnerMutants } of active) {
    if (!(await runner.detect(input.repoDir))) continue;
    const report = await executeMutants({
      repoDir: input.repoDir,
      mutants: runnerMutants,
      sources,
      runner,
      concurrency: input.config.mutation.concurrency,
      maxRuntimeSeconds: Math.max(1, Math.floor(input.config.mutation.max_runtime_seconds / active.length)),
    });
    if (report.kind === "baseline_failed") return { kind: "baseline_failed", runner: runner.name, output: report.baseline.output };
    results.push(...report.results);
    untested += report.untested.length;
  }
  return { kind: "completed", results, untested };
};
