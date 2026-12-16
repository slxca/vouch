import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commitOnBranch, mutationOf, ruleIdsOf, runVouch, useRepo } from "./support.js";

const TIMEOUT = 120_000;

const BASELINE = {
  "package.json": JSON.stringify({ name: "fixture", type: "module", devDependencies: { vitest: "*" } }),
  ".gitignore": "node_modules/\n",
  "src/math.ts": "export function add(a: number, b: number): number {\n  return a + b;\n}\n",
  "tests/math.test.ts": [
    'import { describe, expect, it } from "vitest";',
    'import { add } from "../src/math.js";',
    "",
    'describe("add", () => {',
    '  it("adds two numbers", () => {',
    "    expect(add(1, 2)).toStrictEqual(3);",
    "  });",
    "});",
    "",
  ].join("\n"),
};

const DISCOUNT_SOURCE = [
  "export function discountRate(amount: number): number {",
  "  if (amount >= 100) {",
  "    return 10;",
  "  }",
  "  return 0;",
  "}",
  "",
].join("\n");

function discountTest(amounts: readonly number[]): string {
  const cases = amounts.map((amount) => `    expect(discountRate(${amount})).toStrictEqual(${amount >= 100 ? 10 : 0});`);
  return [
    'import { describe, expect, it } from "vitest";',
    'import { discountRate } from "../src/discount.js";',
    "",
    'describe("discountRate", () => {',
    '  it("applies the discount", () => {',
    ...cases,
    "  });",
    "});",
    "",
  ].join("\n");
}

describe("vouch check on a TypeScript + Vitest repository: pass and tampering", () => {
  const repoPath = useRepo(BASELINE, { linkNodeModules: true });

  it("passes a clean PR whose tests cover the boundary", { timeout: TIMEOUT }, () => {
    commitOnBranch(repoPath(), "clean", {
      "src/discount.ts": DISCOUNT_SOURCE,
      "tests/discount.test.ts": discountTest([99, 100, 150]),
    });
    const run = runVouch(repoPath());
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(ruleIdsOf(run)).toStrictEqual([]);
    expect(mutationOf(run).evaluated).toBeGreaterThan(0);
    expect(mutationOf(run).survived).toBe(0);
  });

  it("fails VCH001 when toStrictEqual is weakened to toBeTruthy", { timeout: TIMEOUT }, () => {
    commitOnBranch(repoPath(), "tamper", {
      "tests/math.test.ts": BASELINE["tests/math.test.ts"].replace("toStrictEqual(3)", "toBeTruthy()"),
    });
    const run = runVouch(repoPath(), ["--no-mutation"]);
    expect(run.status).toBe(1);
    expect(ruleIdsOf(run)).toContain("VCH001");
  });

});

describe("vouch check on a TypeScript + Vitest repository: oracle and mutation", () => {
  const repoPath = useRepo(BASELINE, { linkNodeModules: true });

  it("fails VCH003 for a test without any assertion", { timeout: TIMEOUT }, () => {
    const oracleLess = 'import { it } from "vitest";\nimport { add } from "../src/math.js";\n\nit("runs add", () => {\n  add(1, 2);\n});\n';
    commitOnBranch(repoPath(), "oracle-less", { "tests/runs.test.ts": oracleLess });
    const run = runVouch(repoPath(), ["--no-mutation"]);
    expect(run.status).toBe(1);
    expect(ruleIdsOf(run)).toContain("VCH003");
  });

  it("fails VCH006 and writes SARIF when the boundary value is untested", { timeout: TIMEOUT }, () => {
    commitOnBranch(repoPath(), "no-boundary", {
      "src/discount.ts": DISCOUNT_SOURCE,
      "tests/discount.test.ts": discountTest([150]),
    });
    const sarifPath = path.join(repoPath(), "vouch.sarif");
    const run = runVouch(repoPath(), ["--sarif", sarifPath]);
    expect(run.status).toBe(1);
    expect(ruleIdsOf(run)).toContain("VCH006");
    expect(mutationOf(run).survived).toBeGreaterThan(0);
    const sarif = JSON.parse(readFileSync(sarifPath, "utf8")) as {
      version: string;
      runs: { tool: { driver: { name: string } }; results: { ruleId: string }[] }[];
    };
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.runs[0]?.tool.driver.name).toBe("vouch");
    expect(sarif.runs[0]?.results.map((result) => result.ruleId)).toContain("VCH006");
  });
});
