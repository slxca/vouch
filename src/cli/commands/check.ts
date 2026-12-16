import { buildGateResult } from "../../check/gate.js";
import type { MutationOutcome, MutationStage } from "../../check/mutation-stage.js";
import { collectStaticFindings } from "../../check/static-guards.js";
import type { VouchConfig } from "../../config/schema.js";
import { ConfigError } from "../../config/loader.js";
import { parseUnifiedDiff } from "../../git/diff-parser.js";
import type { GitReader } from "../../git/file-reader.js";
import { formatJsonReport } from "../../reporters/json-reporter.js";
import { formatSarif } from "../../reporters/sarif-reporter.js";
import { formatTerminalReport } from "../../reporters/terminal-reporter.js";
import type { TestRunner } from "../../runners/runner-interface.js";
import { EXIT_CODES, type ExitCode } from "../exit-codes.js";

/** Parsed command-line options of `vouch check`. */
export interface CheckOptions {
  /** Overrides `base_ref` from the config. */
  readonly base?: string;
  /** `false` when `--no-mutation` was given. */
  readonly mutation: boolean;
  readonly json: boolean;
  /** Path of the SARIF file to write. */
  readonly sarif?: string;
}

/** Side effects of `vouch check`, injected so the command is unit-testable. */
export interface CheckDeps {
  readonly cwd: string;
  loadConfig(cwd: string): Promise<VouchConfig>;
  readonly git: GitReader;
  readonly runners: readonly TestRunner[];
  readonly mutate: MutationStage;
  writeFile(filePath: string, text: string): Promise<void>;
  stdout(text: string): void;
  stderr(text: string): void;
}

const SKIPPED: MutationOutcome = { kind: "completed", results: [], untested: 0 };

async function mutate(options: CheckOptions, deps: CheckDeps, config: VouchConfig, diffs: ReturnType<typeof parseUnifiedDiff>): Promise<MutationOutcome> {
  if (!options.mutation || !config.mutation.enabled) return SKIPPED;
  return deps.mutate({ diffs, git: deps.git, config, runners: deps.runners, repoDir: deps.cwd });
}

async function emit(options: CheckOptions, deps: CheckDeps, result: ReturnType<typeof buildGateResult>, minKillRate: number): Promise<void> {
  if (options.sarif !== undefined) await deps.writeFile(options.sarif, formatSarif(result));
  deps.stdout(options.json ? formatJsonReport(result) : formatTerminalReport(result, minKillRate));
}

async function evaluate(options: CheckOptions, deps: CheckDeps): Promise<ExitCode> {
  const config = await deps.loadConfig(deps.cwd);
  const baseRef = options.base ?? config.base_ref;
  const diffs = parseUnifiedDiff(await deps.git.getDiff(baseRef));
  const staticFindings = await collectStaticFindings({ diffs, git: deps.git, baseRef, config });
  const outcome = await mutate(options, deps, config, diffs);
  if (outcome.kind === "baseline_failed") {
    deps.stderr(`vouch: the ${outcome.runner} tests fail before any mutation:\n${outcome.output}\n`);
    return EXIT_CODES.violation;
  }
  const result = buildGateResult(staticFindings, outcome.results, config.mutation.min_kill_rate);
  await emit(options, deps, result, config.mutation.min_kill_rate);
  return result.passed ? EXIT_CODES.pass : EXIT_CODES.violation;
}

function describeError(error: unknown): string {
  if (error instanceof ConfigError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

/**
 * `vouch check`: config -> git diff -> static guards -> diff-scoped mutation ->
 * terminal/JSON output and optional SARIF file.
 *
 * @returns 0 when the gate passes, 1 on a gate violation or baseline test
 * failure, 2 on a config or runtime error.
 */
export async function runCheck(options: CheckOptions, deps: CheckDeps): Promise<ExitCode> {
  try {
    return await evaluate(options, deps);
  } catch (error) {
    deps.stderr(`vouch: ${describeError(error)}\n`);
    return EXIT_CODES.error;
  }
}
