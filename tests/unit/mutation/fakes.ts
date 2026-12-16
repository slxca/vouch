import type { Sandbox, SandboxFactory } from "../../../src/mutation/sandbox.js";
import type { TestRunner, TestRunResult } from "../../../src/runners/runner-interface.js";

/** In-memory sandboxes: each has its own file map keyed by repository-relative path. */
export interface FakeSandboxes {
  readonly factory: SandboxFactory;
  /** Files written per sandbox dir. */
  readonly disks: Map<string, Map<string, string>>;
  readonly disposed: Set<string>;
}

/** Creates a sandbox factory that never touches the disk. */
export function fakeSandboxes(): FakeSandboxes {
  const disks = new Map<string, Map<string, string>>();
  const disposed = new Set<string>();
  const factory: SandboxFactory = (repoDir) => {
    const dir = `${repoDir}/sandbox-${String(disks.size)}`;
    const disk = new Map<string, string>();
    disks.set(dir, disk);
    const sandbox: Sandbox = {
      dir,
      writeFile: (relPath, content) => {
        disk.set(relPath, content);
        return Promise.resolve();
      },
      dispose: () => {
        disposed.add(dir);
        return Promise.resolve();
      },
    };
    return Promise.resolve(sandbox);
  };
  return { factory, disks, disposed };
}

/** One recorded `runTests` call. */
export interface RunCall {
  readonly workDir: string;
  readonly testFiles: readonly string[];
  readonly timeoutMs: number;
  /** Snapshot of the sandbox files written so far (empty for an untouched sandbox). */
  readonly files: ReadonlyMap<string, string>;
}

/** Builds a passing or failing run result. */
export function run(status: TestRunResult["status"], durationMs = 100): TestRunResult {
  return { status, durationMs, output: "" };
}

/** A mock runner whose results are decided per call; `related` maps prod files to tests. */
export function scriptedRunner(
  sandboxes: FakeSandboxes,
  related: Readonly<Record<string, readonly string[]>>,
  decide: (call: RunCall, index: number) => TestRunResult | Promise<TestRunResult>,
): { readonly runner: TestRunner; readonly calls: RunCall[] } {
  const calls: RunCall[] = [];
  const runner: TestRunner = {
    name: "fake",
    language: "typescript",
    detect: () => Promise.resolve(true),
    findRelatedTests: (_repoDir, prodFiles) => Promise.resolve(prodFiles.flatMap((file) => related[file] ?? [])),
    runTests: async (workDir, testFiles, timeoutMs) => {
      const files = new Map(sandboxes.disks.get(workDir));
      const call = { workDir, testFiles, timeoutMs, files };
      calls.push(call);
      return decide(call, calls.length - 1);
    },
  };
  return { runner, calls };
}
