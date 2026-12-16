import path from "node:path";
import { describe, expect, it } from "vitest";
import { createPytestRunner } from "../../../src/runners/pytest-runner.js";
import { outcome, recordingDeps } from "./fakes.js";

const REPO = {
  "pyproject.toml": "[tool.pytest.ini_options]\n",
  "src/shop/cart.py": "def total(items): return sum(items)",
  "src/shop/__init__.py": "",
  "tests/test_cart.py": "",
  "tests/cart_test.py": "",
  "tests/test_checkout.py": "from shop.cart import total",
  "tests/test_module_import.py": "import shop.cart as c",
  "tests/test_from_package.py": "from shop import cart",
  "src/shop/test_relative.py": "from .cart import total",
  "tests/test_other.py": "import os\nfrom shop import other",
};

describe("pytest runner detect", () => {
  it("detects pytest configured in pyproject.toml", async () => {
    expect(await createPytestRunner(recordingDeps(REPO).deps).detect("/repo")).toBe(true);
  });

  it("detects a conftest.py", async () => {
    expect(await createPytestRunner(recordingDeps({ "conftest.py": "" }).deps).detect("/repo")).toBe(true);
  });

  it("returns false without any pytest marker", async () => {
    const { deps } = recordingDeps({ "pyproject.toml": "[tool.ruff]\n", "setup.py": "" });
    expect(await createPytestRunner(deps).detect("/repo")).toBe(false);
  });
});

describe("pytest runner findRelatedTests", () => {
  it("finds tests by file name, absolute imports and relative imports", async () => {
    const runner = createPytestRunner(recordingDeps(REPO).deps);
    expect(await runner.findRelatedTests("/repo", ["src/shop/cart.py"])).toEqual([
      "src/shop/test_relative.py",
      "tests/cart_test.py",
      "tests/test_cart.py",
      "tests/test_checkout.py",
      "tests/test_from_package.py",
      "tests/test_module_import.py",
    ]);
  });

  it("matches a package's __init__.py by its package import", async () => {
    const runner = createPytestRunner(recordingDeps(REPO).deps);
    expect(await runner.findRelatedTests("/repo", ["src/shop/__init__.py"])).toContain("tests/test_other.py");
  });
});

describe("pytest runner runTests", () => {
  it("runs `pytest -x` without bytecode and with the sandbox first on PYTHONPATH", async () => {
    const { deps, requests } = recordingDeps(REPO);
    await createPytestRunner(deps).runTests("/work", ["tests/test_cart.py"], 3000);
    expect(requests[0]).toMatchObject({
      command: "pytest",
      args: ["-x", "-q", "-p", "no:cacheprovider", "tests/test_cart.py"],
      cwd: "/work",
      timeoutMs: 3000,
      env: { PYTHONDONTWRITEBYTECODE: "1" },
    });
    const importPaths = (requests[0]?.env?.PYTHONPATH ?? "").split(path.delimiter);
    expect(importPaths.slice(0, 2)).toEqual(["/work", path.join("/work", "src")]);
  });

  it("prefers the virtualenv's pytest", async () => {
    const { deps, requests } = recordingDeps({ ...REPO, ".venv/bin/pytest": "" });
    await createPytestRunner(deps).runTests("/work", ["tests/test_cart.py"], 3000);
    expect(requests[0]?.command).toBe(path.join("/work", ".venv/bin/pytest"));
  });

  it.each([
    [0, "passed"],
    [1, "failed"],
    [2, "failed"],
    [5, "error"],
  ] as const)("maps exit code %i to %s", async (exitCode, status) => {
    const { deps } = recordingDeps(REPO, outcome({ exitCode }));
    expect((await createPytestRunner(deps).runTests("/work", ["t.py"], 1000)).status).toBe(status);
  });
});
