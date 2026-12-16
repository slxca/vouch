import type { SupportedLanguage } from "../types/domain.js";

/** Outcome of one test run: all passed, a test failed, it ran too long, or it could not run. */
export type TestRunStatus = "passed" | "failed" | "timeout" | "error";

/** The result of running a set of test files once. */
export interface TestRunResult {
  readonly status: TestRunStatus;
  readonly durationMs: number;
  /** Combined stdout/stderr (tail only), for diagnostics. */
  readonly output: string;
}

/** Adapter for one test framework (Vitest, pytest, ...). */
export interface TestRunner {
  /** Short framework name, e.g. `vitest`. */
  readonly name: string;
  /** The language whose production files this runner tests. */
  readonly language: SupportedLanguage;
  /** True when the repository uses this test framework. */
  detect(repoDir: string): Promise<boolean>;
  /** Repository-relative test files that exercise any of `prodFiles` (sorted, distinct). */
  findRelatedTests(repoDir: string, prodFiles: readonly string[]): Promise<readonly string[]>;
  /** Runs `testFiles` inside `workDir`, stopping at the first failure or after `timeoutMs`. */
  runTests(workDir: string, testFiles: readonly string[], timeoutMs: number): Promise<TestRunResult>;
}

/** A child process to run. */
export interface CommandRequest {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly timeoutMs: number;
  /** Extra environment variables, merged over `process.env`. */
  readonly env?: Readonly<Record<string, string>>;
}

/** What happened when a child process ran. */
export interface CommandOutcome {
  /** Exit code, or `null` when the process was killed or never started. */
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  /** Set when the process could not be started at all. */
  readonly spawnError?: string;
  readonly durationMs: number;
  readonly output: string;
}

/** Runs a child process. Injected so runners stay unit-testable. */
export type CommandExecutor = (request: CommandRequest) => Promise<CommandOutcome>;

/** Read-only access to repository files. Injected so runners never touch the disk directly. */
export interface RepoFiles {
  /** Every repository-relative file path (forward slashes), skipping dependency and build folders. */
  listFiles(repoDir: string): Promise<readonly string[]>;
  /** File contents, or `null` when the file does not exist. */
  readFile(repoDir: string, relPath: string): Promise<string | null>;
  /** True when the file or directory exists. */
  exists(repoDir: string, relPath: string): Promise<boolean>;
}

/** The side effects a runner needs. */
export interface RunnerDeps {
  readonly files: RepoFiles;
  readonly execute: CommandExecutor;
}

/**
 * Converts a process outcome into a test run result. `classifyExit` maps a
 * normal exit code to `passed`, `failed` or `error` for the specific framework.
 */
export function toTestRunResult(
  outcome: CommandOutcome,
  classifyExit: (exitCode: number) => TestRunStatus,
): TestRunResult {
  const { durationMs, output } = outcome;
  if (outcome.timedOut) return { status: "timeout", durationMs, output };
  if (outcome.spawnError !== undefined || outcome.exitCode === null) {
    return { status: "error", durationMs, output: outcome.spawnError ?? output };
  }
  return { status: classifyExit(outcome.exitCode), durationMs, output };
}
