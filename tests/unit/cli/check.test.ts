import { describe, expect, it } from "vitest";
import type { MutationOutcome } from "../../../src/check/mutation-stage.js";
import { runCheck, type CheckDeps, type CheckOptions } from "../../../src/cli/commands/check.js";
import { ConfigError, parseConfig } from "../../../src/config/loader.js";
import type { GitReader } from "../../../src/git/file-reader.js";
import type { MutantResult } from "../../../src/types/domain.js";

const config = parseConfig("", { filePath: ".vouch.yml", cpuCount: 4 });
const options: CheckOptions = { mutation: true, json: false };

const HEAD_TEST = `import { it } from "vitest";\nit("does nothing", () => {});\n`;
const DIFF = `diff --git a/tests/a.test.ts b/tests/a.test.ts
--- /dev/null
+++ b/tests/a.test.ts
@@ -0,0 +1,2 @@
+import { it } from "vitest";
+it("does nothing", () => {});
`;

function gitWith(diff: string, files: Record<string, string> = {}): GitReader {
  return {
    getDiff: () => Promise.resolve(diff),
    readFileAtRef: () => Promise.resolve(null),
    readWorkingFile: (path) => Promise.resolve(files[path] ?? null),
  };
}

interface Harness {
  readonly deps: CheckDeps;
  readonly out: string[];
  readonly err: string[];
  readonly written: Map<string, string>;
}

function harness(overrides: Partial<CheckDeps> = {}, outcome?: MutationOutcome): Harness {
  const out: string[] = [];
  const err: string[] = [];
  const written = new Map<string, string>();
  const deps: CheckDeps = {
    cwd: "/repo",
    loadConfig: () => Promise.resolve(config),
    git: gitWith(""),
    runners: [],
    mutate: () => Promise.resolve(outcome ?? { kind: "completed", results: [], untested: 0 }),
    writeFile: (path, text) => {
      written.set(path, text);
      return Promise.resolve();
    },
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
    ...overrides,
  };
  return { deps, out, err, written };
}

function survivor(): MutantResult {
  const mutant = {
    id: "m1", operator: "equality_flip", path: "src/a.ts", line: 1, column: 1,
    original: "===", replacement: "!==", startOffset: 0, endOffset: 3,
  } as const;
  return { mutant, status: "survived", durationMs: 1 };
}

describe("runCheck exit codes", () => {
  it("returns 0 when the diff has no findings", async () => {
    const h = harness();
    expect(await runCheck(options, h.deps)).toBe(0);
    expect(h.out.join("")).toContain("PASSED");
  });

  it("returns 1 on a static guard violation and writes SARIF", async () => {
    const h = harness({ git: gitWith(DIFF, { "tests/a.test.ts": HEAD_TEST }) });
    expect(await runCheck({ ...options, sarif: "out.sarif" }, h.deps)).toBe(1);
    expect(h.out.join("")).toContain("VCH003");
    expect(JSON.parse(h.written.get("out.sarif") ?? "{}")).toMatchObject({ version: "2.1.0" });
  });

  it("returns 1 when the kill rate is below the threshold", async () => {
    const h = harness({}, { kind: "completed", results: [survivor()], untested: 0 });
    expect(await runCheck(options, h.deps)).toBe(1);
    expect(h.out.join("")).toContain("0/1");
  });

  it("returns 1 when the baseline tests fail", async () => {
    const h = harness({}, { kind: "baseline_failed", runner: "vitest", output: "boom" });
    expect(await runCheck(options, h.deps)).toBe(1);
    expect(h.err.join("")).toContain("vitest");
  });

  it("returns 2 on a config error", async () => {
    const failing = () => Promise.reject(new ConfigError(".vouch.yml", ["bad key"]));
    const h = harness({ loadConfig: failing });
    expect(await runCheck(options, h.deps)).toBe(2);
    expect(h.err.join("")).toContain("bad key");
  });

  it("returns 2 on a runtime error such as a failing git diff", async () => {
    const git = { ...gitWith(""), getDiff: () => Promise.reject(new Error("bad ref")) };
    const h = harness({ git });
    expect(await runCheck(options, h.deps)).toBe(2);
  });
});

describe("runCheck options", () => {
  it("skips mutation with --no-mutation", async () => {
    const h = harness({ mutate: () => Promise.reject(new Error("must not run")) });
    expect(await runCheck({ ...options, mutation: false }, h.deps)).toBe(0);
  });

  it("prints JSON with --json", async () => {
    const h = harness();
    await runCheck({ ...options, json: true }, h.deps);
    expect(JSON.parse(h.out.join(""))).toMatchObject({ passed: true, findings: [] });
  });

  it("diffs against --base", async () => {
    const refs: string[] = [];
    const git = { ...gitWith(""), getDiff: (ref: string) => (refs.push(ref), Promise.resolve("")) };
    await runCheck({ ...options, base: "origin/dev" }, harness({ git }).deps);
    expect(refs).toEqual(["origin/dev"]);
  });
});
