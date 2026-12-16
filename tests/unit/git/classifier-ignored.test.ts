import { describe, expect, it } from "vitest";
import { classifyFile } from "../../../src/git/classifier.js";

describe("classifyFile ignored paths", () => {
  it.each([
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "poetry.lock",
    "README.md",
    "LICENSE",
    ".gitignore",
    "config.yml",
    "image.png",
    "script.sh",
    "",
  ])("ignores non-code file %j", (path) => {
    expect(classifyFile(path)).toBe("ignored");
  });

  it.each([
    "dist/cli/index.js",
    "node_modules/pkg/index.js",
    "node_modules/pkg/a.test.js",
    ".venv/lib/site.py",
    "packages/a/dist/index.js",
    "src/__pycache__/mod.py",
    "coverage/lcov.js",
  ])("ignores build artifacts and dependencies: %s", (path) => {
    expect(classifyFile(path)).toBe("ignored");
  });
});

describe("classifyFile edge-case filenames", () => {
  it("does not treat a directory named like a test file as a test", () => {
    expect(classifyFile("src/foo.test.ts/index.ts")).toBe("ts-prod");
  });

  it("treats a file literally named .test.ts as production code", () => {
    expect(classifyFile("src/.test.ts")).toBe("ts-prod");
  });

  it("is case sensitive for test markers", () => {
    expect(classifyFile("src/App.Test.ts")).toBe("ts-prod");
  });

  it("accepts Windows separators and leading ./", () => {
    expect(classifyFile("src\\app.test.ts")).toBe("ts-test");
    expect(classifyFile("./tests/test_core.py")).toBe("py-test");
  });

  it("uses the last extension only", () => {
    expect(classifyFile("src/app.test.ts.bak")).toBe("ignored");
    expect(classifyFile("src/app.config.ts")).toBe("ts-prod");
  });

  it("keeps spaces and unicode in names", () => {
    expect(classifyFile("src/my file.spec.ts")).toBe("ts-test");
    expect(classifyFile("pkg/tést_é.py")).toBe("py-prod");
  });
});
