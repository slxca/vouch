import path from "node:path";
import { classifyFile } from "../git/classifier.js";
import { pyImportMatcher } from "./py-imports.js";
import { nodeRepoFiles } from "./repo-files.js";
import { baseName, findRelatedTestFiles, type ImportMatcherCache, type RelatedTestRules } from "./related-tests.js";
import { runCommand } from "./process.js";
import {
  toTestRunResult,
  type RunnerDeps,
  type TestRunner,
  type TestRunStatus,
} from "./runner-interface.js";

/** Files whose mere presence means the project uses pytest. */
const PYTEST_MARKER_FILES = ["pytest.ini", "conftest.py"] as const;
/** Config files that mention pytest when it is configured or required. */
const PYTEST_CONFIG_FILES = ["pyproject.toml", "setup.cfg", "tox.ini", "requirements-dev.txt", "requirements.txt"] as const;
/** Virtualenv-local pytest executables, preferred over a global `pytest`. */
const VENV_PYTEST_PATHS = [".venv/bin/pytest", "venv/bin/pytest", ".venv/Scripts/pytest.exe", "venv/Scripts/pytest.exe"] as const;

/** `mod.py`, `test_mod.py` and `mod_test.py` all reduce to `mod`. */
function conventionStem(filePath: string): string {
  return baseName(filePath).replace(/\.py$/, "").replace(/^test_/, "").replace(/_test$/, "");
}

/** Pairing rules for pytest: `test_*.py` / `*_test.py` files. */
export const PYTEST_RULES: RelatedTestRules = {
  isTestFile: (filePath) => classifyFile(filePath) === "py-test",
  matchesByName: (testPath, prodPath) => conventionStem(testPath) === conventionStem(prodPath),
  importMatcher: pyImportMatcher,
};

/**
 * pytest exit codes: 0 all passed, 1 tests failed, 2 interrupted (e.g. a
 * collection error from a mutant that breaks an import). Anything else (no
 * tests collected, usage or internal errors) means the run itself is broken.
 */
function classifyPytestExit(exitCode: number): TestRunStatus {
  if (exitCode === 0) return "passed";
  return exitCode === 1 || exitCode === 2 ? "failed" : "error";
}

async function usesPytest(deps: RunnerDeps, repoDir: string): Promise<boolean> {
  const markers = await Promise.all(PYTEST_MARKER_FILES.map((file) => deps.files.exists(repoDir, file)));
  if (markers.includes(true)) return true;
  const configs = await Promise.all(PYTEST_CONFIG_FILES.map((file) => deps.files.readFile(repoDir, file)));
  return configs.some((text) => text?.includes("pytest") === true);
}

async function pytestCommand(deps: RunnerDeps, workDir: string): Promise<string> {
  for (const candidate of VENV_PYTEST_PATHS) {
    if (await deps.files.exists(workDir, candidate)) return path.join(workDir, candidate);
  }
  return "pytest";
}

/**
 * Environment for isolated pytest runs: the sandbox comes first on the import
 * path (beating editable installs of the original checkout), and no bytecode
 * is written, so a same-size mutant can never hit a stale `.pyc`.
 */
function pytestEnv(workDir: string): Readonly<Record<string, string>> {
  const importPaths = [workDir, path.join(workDir, "src"), process.env.PYTHONPATH ?? ""];
  return {
    PYTHONPATH: importPaths.filter((entry) => entry !== "").join(path.delimiter),
    PYTHONDONTWRITEBYTECODE: "1",
  };
}

/** Creates the pytest {@link TestRunner}. Dependencies default to the real file system and processes. */
export function createPytestRunner(
  deps: RunnerDeps = { files: nodeRepoFiles, execute: runCommand },
): TestRunner {
  const importCache: ImportMatcherCache = new Map();
  return {
    name: "pytest",
    language: "python",
    detect: (repoDir) => usesPytest(deps, repoDir),
    findRelatedTests: (repoDir, prodFiles) =>
      findRelatedTestFiles({ files: deps.files, repoDir, rules: PYTEST_RULES, cache: importCache }, prodFiles),
    async runTests(workDir, testFiles, timeoutMs) {
      const outcome = await deps.execute({
        command: await pytestCommand(deps, workDir),
        args: ["-x", "-q", "-p", "no:cacheprovider", ...testFiles],
        cwd: workDir,
        timeoutMs,
        env: pytestEnv(workDir),
      });
      return toTestRunResult(outcome, classifyPytestExit);
    },
  };
}
