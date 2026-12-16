import { describe, expect, it } from "vitest";
import { createVitestRunner } from "../../../src/runners/vitest-runner.js";
import { outcome, recordingDeps } from "./fakes.js";

const REPO = {
  "package.json": '{ "devDependencies": { "vitest": "^5.0.0" } }',
  "src/lib/math.ts": "export const add = (a: number, b: number) => a + b;",
  "src/lib/strings.ts": "export const up = (s: string) => s.toUpperCase();",
  "tests/unit/lib/math.test.ts": 'import { add } from "../../../src/lib/math.js";',
  "src/lib/math.spec.tsx": "",
  "tests/calc.test.ts": 'import { add } from "../src/lib/math.js";',
  "tests/dynamic.test.ts": 'const m = await import("../src/lib/math");',
  "tests/cjs.test.js": 'const m = require("../src/lib/index.js");',
  "src/lib/index.ts": "",
  "tests/strings.test.ts": 'import { up } from "../src/lib/strings.js";',
};

describe("vitest runner detect", () => {
  it("detects vitest in package.json", async () => {
    expect(await createVitestRunner(recordingDeps(REPO).deps).detect("/repo")).toBe(true);
  });

  it("detects a vitest config file", async () => {
    const { deps } = recordingDeps({ "package.json": "{}", "vitest.config.mts": "" });
    expect(await createVitestRunner(deps).detect("/repo")).toBe(true);
  });

  it("returns false for other projects", async () => {
    const { deps } = recordingDeps({ "package.json": '{ "devDependencies": { "jest": "^30" } }' });
    expect(await createVitestRunner(deps).detect("/repo")).toBe(false);
  });
});

describe("vitest runner findRelatedTests", () => {
  const runner = createVitestRunner(recordingDeps(REPO).deps);

  it("finds tests by file name and by relative import, sorted", async () => {
    expect(await runner.findRelatedTests("/repo", ["src/lib/math.ts"])).toEqual([
      "src/lib/math.spec.tsx",
      "tests/calc.test.ts",
      "tests/dynamic.test.ts",
      "tests/unit/lib/math.test.ts",
    ]);
  });

  it("resolves `index` imports and require() calls", async () => {
    expect(await runner.findRelatedTests("/repo", ["src/lib/index.ts"])).toEqual(["tests/cjs.test.js"]);
  });

  it("reads and parses each test file only once across calls", async () => {
    const { deps } = recordingDeps(REPO);
    const reads: string[] = [];
    const files = { ...deps.files, readFile: (repoDir: string, relPath: string) => {
      reads.push(relPath);
      return deps.files.readFile(repoDir, relPath);
    } };
    const cachedRunner = createVitestRunner({ ...deps, files });
    await cachedRunner.findRelatedTests("/repo", ["src/lib/math.ts"]);
    await cachedRunner.findRelatedTests("/repo", ["src/lib/strings.ts"]);
    expect(reads.length).toBe(new Set(reads).size);
  });

  it("returns nothing for no production files", async () => {
    expect(await runner.findRelatedTests("/repo", [])).toEqual([]);
  });
});

describe("vitest runner runTests", () => {
  it("runs `npx vitest run --bail=1 --passWithNoTests` on the test files in the work dir", async () => {
    const { deps, requests } = recordingDeps(REPO);
    const result = await createVitestRunner(deps).runTests("/work", ["a.test.ts", "b.test.ts"], 5000);
    expect(result).toEqual({ status: "passed", durationMs: 42, output: "ok" });
    expect(requests[0]).toMatchObject({
      command: "npx",
      args: ["vitest", "run", "--bail=1", "--passWithNoTests", "a.test.ts", "b.test.ts"],
      cwd: "/work",
      timeoutMs: 5000,
    });
  });

  it.each([
    [outcome({ exitCode: 1 }), "failed"],
    [outcome({ exitCode: 130 }), "error"],
    [outcome({ exitCode: null, timedOut: true }), "timeout"],
    [outcome({ exitCode: null, spawnError: "spawn npx ENOENT" }), "error"],
  ] as const)("maps %o to %s", async (processOutcome, status) => {
    const { deps } = recordingDeps(REPO, processOutcome);
    expect((await createVitestRunner(deps).runTests("/work", ["a.test.ts"], 1000)).status).toBe(status);
  });
});
