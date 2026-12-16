import { writeFile } from "node:fs/promises";
import { Command, CommanderError } from "commander";
import { runMutationStage } from "../check/mutation-stage.js";
import { loadConfig } from "../config/loader.js";
import { createGitReader } from "../git/file-reader.js";
import { createPytestRunner } from "../runners/pytest-runner.js";
import { createVitestRunner } from "../runners/vitest-runner.js";
import pkg from "../../package.json" with { type: "json" };
import { runCheck, type CheckDeps, type CheckOptions } from "./commands/check.js";
import { runInit, writeIfAbsent, type InitDeps } from "./commands/init.js";
import { EXIT_CODES, type ExitCode } from "./exit-codes.js";

/** Everything the CLI touches outside itself. */
export interface CliDeps {
  readonly check: CheckDeps;
  readonly init: InitDeps;
}

/** Real dependencies, rooted at `cwd`. */
export function createCliDeps(cwd: string): CliDeps {
  const stdout = (text: string): void => void process.stdout.write(text);
  return {
    check: {
      cwd,
      loadConfig: (dir) => loadConfig({ cwd: dir }),
      git: createGitReader({ cwd }),
      runners: [createVitestRunner(), createPytestRunner()],
      mutate: runMutationStage,
      writeFile: (filePath, text) => writeFile(filePath, text, "utf8"),
      stdout,
      stderr: (text) => void process.stderr.write(text),
    },
    init: { cwd, writeIfAbsent, log: (message) => stdout(`${message}\n`) },
  };
}

/** Maps a commander parse error to an exit code: help/version are 0, usage errors 2. */
function exitCodeOfParseError(error: CommanderError): ExitCode {
  return error.exitCode === 0 ? EXIT_CODES.pass : EXIT_CODES.error;
}

/**
 * Runs the CLI with the given arguments (without `node` and the script path).
 *
 * @returns the process exit code: 0 pass, 1 gate violation, 2 error.
 */
export async function runCli(args: readonly string[], deps: CliDeps): Promise<ExitCode> {
  let exitCode: ExitCode = EXIT_CODES.pass;
  const program = new Command("vouch")
    .description("Deterministic PR quality gate for TypeScript/JavaScript and Python.")
    .version(pkg.version)
    .exitOverride();
  program
    .command("init")
    .description("Write a commented .vouch.yml template")
    .action(async () => {
      exitCode = await runInit(deps.init);
    });
  program
    .command("check")
    .description("Run the quality gate against the current diff")
    .option("--base <ref>", "git ref to diff against (default: base_ref from .vouch.yml)")
    .option("--no-mutation", "skip diff-scoped mutation testing")
    .option("--json", "print a JSON report instead of the terminal summary", false)
    .option("--sarif <path>", "also write a SARIF 2.1.0 report to this path")
    .action(async (options: CheckOptions) => {
      exitCode = await runCheck(options, deps.check);
    });
  try {
    await program.parseAsync(args, { from: "user" });
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    return exitCodeOfParseError(error);
  }
  return exitCode;
}
