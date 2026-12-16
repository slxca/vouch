import type {
  CommandExecutor,
  CommandOutcome,
  CommandRequest,
  RepoFiles,
  RunnerDeps,
} from "../../../src/runners/runner-interface.js";

/** In-memory repository: paths map to file contents. */
export function fakeRepo(files: Readonly<Record<string, string>>): RepoFiles {
  const paths = Object.keys(files).sort();
  return {
    listFiles: () => Promise.resolve(paths),
    readFile: (_repoDir, relPath) => Promise.resolve(files[relPath] ?? null),
    exists: (_repoDir, relPath) =>
      Promise.resolve(paths.some((path) => path === relPath || path.startsWith(`${relPath}/`))),
  };
}

/** A successful process outcome, overridable per test. */
export function outcome(overrides: Partial<CommandOutcome> = {}): CommandOutcome {
  return { exitCode: 0, timedOut: false, durationMs: 42, output: "ok", ...overrides };
}

/** Runner dependencies whose executor records requests and returns `result`. */
export function recordingDeps(
  files: Readonly<Record<string, string>>,
  result: CommandOutcome = outcome(),
): { readonly deps: RunnerDeps; readonly requests: CommandRequest[] } {
  const requests: CommandRequest[] = [];
  const execute: CommandExecutor = (request) => {
    requests.push(request);
    return Promise.resolve(result);
  };
  return { deps: { files: fakeRepo(files), execute }, requests };
}
