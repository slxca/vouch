import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { commitOnBranch, mutationOf, ruleIdsOf, runVouch, useRepo } from "./support.js";

const TIMEOUT = 120_000;
const PYTEST_AVAILABLE = spawnSync("pytest", ["--version"], { stdio: "ignore" }).status === 0;
const SKIP_NOTE = PYTEST_AVAILABLE ? "" : " (SKIPPED: `pytest` was not found on PATH)";

const BASELINE_TEST = [
  "from mathx import add",
  "",
  "",
  "def test_add():",
  "    assert add(1, 2) == 3",
  "",
].join("\n");

const BASELINE = {
  "pytest.ini": "[pytest]\n",
  "src/mathx.py": "def add(a, b):\n    return a + b\n",
  "tests/test_mathx.py": BASELINE_TEST,
};

const DISCOUNT_SOURCE = [
  "def discount_rate(amount):",
  "    if amount >= 100:",
  "        return 10",
  "    return 0",
  "",
].join("\n");

function discountTest(amounts: readonly number[]): string {
  const cases = amounts.map((amount) => `    assert discount_rate(${amount}) == ${amount >= 100 ? 10 : 0}`);
  return ["from discount import discount_rate", "", "", "def test_discount_rate():", ...cases, ""].join("\n");
}

describe.skipIf(!PYTEST_AVAILABLE)(`vouch check on Python + pytest: pass and tampering${SKIP_NOTE}`, () => {
  const repoPath = useRepo(BASELINE, { linkNodeModules: false });

  it("passes a clean PR whose tests cover the boundary", { timeout: TIMEOUT }, () => {
    commitOnBranch(repoPath(), "clean", {
      "src/discount.py": DISCOUNT_SOURCE,
      "tests/test_discount.py": discountTest([99, 100, 150]),
    });
    const run = runVouch(repoPath());
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(mutationOf(run).evaluated).toBeGreaterThan(0);
    expect(mutationOf(run).survived).toBe(0);
  });

  it("fails VCH001 when an equality assertion is weakened to a truthiness check", { timeout: TIMEOUT }, () => {
    commitOnBranch(repoPath(), "tamper", {
      "tests/test_mathx.py": BASELINE_TEST.replace("assert add(1, 2) == 3", "assert add(1, 2)"),
    });
    const run = runVouch(repoPath(), ["--no-mutation"]);
    expect(run.status).toBe(1);
    expect(ruleIdsOf(run)).toContain("VCH001");
  });

});

describe.skipIf(!PYTEST_AVAILABLE)(`vouch check on Python + pytest: oracle and mutation${SKIP_NOTE}`, () => {
  const repoPath = useRepo(BASELINE, { linkNodeModules: false });

  it("fails VCH003 for a test without any assertion", { timeout: TIMEOUT }, () => {
    commitOnBranch(repoPath(), "oracle-less", {
      "tests/test_runs.py": "from mathx import add\n\n\ndef test_runs():\n    add(1, 2)\n",
    });
    const run = runVouch(repoPath(), ["--no-mutation"]);
    expect(run.status).toBe(1);
    expect(ruleIdsOf(run)).toContain("VCH003");
  });

  it("fails VCH006 when the boundary value is untested", { timeout: TIMEOUT }, () => {
    commitOnBranch(repoPath(), "no-boundary", {
      "src/discount.py": DISCOUNT_SOURCE,
      "tests/test_discount.py": discountTest([150]),
    });
    const run = runVouch(repoPath());
    expect(run.status).toBe(1);
    expect(ruleIdsOf(run)).toContain("VCH006");
  });
});
