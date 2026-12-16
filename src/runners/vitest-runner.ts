import { classifyFile } from "../git/classifier.js";
import { nodeRepoFiles } from "./repo-files.js";
import { baseName, findRelatedTestFiles, type ImportMatcherCache, type RelatedTestRules } from "./related-tests.js";
import { runCommand } from "./process.js";
import {
  toTestRunResult,
  type RunnerDeps,
  type TestRunner,
  type TestRunStatus,
} from "./runner-interface.js";
import { tsImportMatcher } from "./ts-imports.js";

const VITEST_CONFIG_FILES = [
  "vitest.config.ts", "vitest.config.mts", "vitest.config.cts",
  "vitest.config.js", "vitest.config.mjs", "vitest.config.cjs",
] as const;

const VITEST_DEPENDENCY = /"vitest"\s*:/;
const MODULE_EXTENSION = /\.[cm]?[jt]sx?$/;
const TEST_SUFFIX = /\.(?:test|spec)$/;

/** `src/math.ts` and `tests/math.test.ts` both reduce to `math`. */
function conventionStem(filePath: string): string {
  return baseName(filePath).replace(MODULE_EXTENSION, "").replace(TEST_SUFFIX, "");
}

/** Pairing rules for Vitest: `*.test.*` / `*.spec.*` (and `__tests__`) files. */
export const VITEST_RULES: RelatedTestRules = {
  isTestFile: (path) => classifyFile(path) === "ts-test",
  matchesByName: (testPath, prodPath) => conventionStem(testPath) === conventionStem(prodPath),
  importMatcher: tsImportMatcher,
};

/** Vitest exits with 0 when every test passed and 1 when a test (or collection) failed. */
function classifyVitestExit(exitCode: number): TestRunStatus {
  if (exitCode === 0) return "passed";
  return exitCode === 1 ? "failed" : "error";
}

async function usesVitest(deps: RunnerDeps, repoDir: string): Promise<boolean> {
  const packageJson = await deps.files.readFile(repoDir, "package.json");
  if (packageJson !== null && VITEST_DEPENDENCY.test(packageJson)) return true;
  const configChecks = await Promise.all(VITEST_CONFIG_FILES.map((file) => deps.files.exists(repoDir, file)));
  return configChecks.includes(true);
}

/** Creates the Vitest {@link TestRunner}. Dependencies default to the real file system and processes. */
export function createVitestRunner(
  deps: RunnerDeps = { files: nodeRepoFiles, execute: runCommand },
): TestRunner {
  const importCache: ImportMatcherCache = new Map();
  return {
    name: "vitest",
    language: "typescript",
    detect: (repoDir) => usesVitest(deps, repoDir),
    findRelatedTests: (repoDir, prodFiles) =>
      findRelatedTestFiles({ files: deps.files, repoDir, rules: VITEST_RULES, cache: importCache }, prodFiles),
    async runTests(workDir, testFiles, timeoutMs) {
      const outcome = await deps.execute({
        command: "npx",
        // Test files outside Vitest's `include` are not collected; without
        // `--passWithNoTests` that exits 1 and every mutant would look killed.
        args: ["vitest", "run", "--bail=1", "--passWithNoTests", ...testFiles],
        cwd: workDir,
        timeoutMs,
        env: { CI: "true" },
      });
      return toTestRunResult(outcome, classifyVitestExit);
    },
  };
}
