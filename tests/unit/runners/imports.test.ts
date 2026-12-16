import { describe, expect, it } from "vitest";
import { pyImportMatcher, pythonModulePath } from "../../../src/runners/py-imports.js";
import { importSpecifiers, moduleKey, tsImportMatcher } from "../../../src/runners/ts-imports.js";

function importsTsFile(testPath: string, source: string, prodPath: string): boolean {
  return tsImportMatcher(testPath, source)(prodPath);
}

function importsPyFile(testPath: string, source: string, prodPath: string): boolean {
  return pyImportMatcher(testPath, source)(prodPath);
}

describe("TS/JS imports", () => {
  it("normalises extensions and index files in module keys", () => {
    expect(moduleKey("src/math.js")).toBe("src/math");
    expect(moduleKey("src/math.mts")).toBe("src/math");
    expect(moduleKey("src/lib/index.tsx")).toBe("src/lib");
  });

  it("collects static, re-export, dynamic and require specifiers", () => {
    const source = [
      'import a from "./a.js";',
      'import "./side-effect";',
      'export { b } from "./b";',
      'const c = await import("./c.js");',
      'const d = require("d");',
      "const e = import(name);",
    ].join("\n");
    expect(importSpecifiers("x.test.ts", source)).toEqual(["./a.js", "./side-effect", "./b", "./c.js", "d"]);
  });

  it("ignores package imports and imports of other files", () => {
    expect(importsTsFile("src/a.test.ts", 'import "math";', "src/math.ts")).toBe(false);
    expect(importsTsFile("src/a.test.ts", 'import "./mathx.js";', "src/math.ts")).toBe(false);
    expect(importsTsFile("src/a.test.ts", 'import "./math.js";', "src/math.ts")).toBe(true);
  });
});

describe("Python imports", () => {
  it("maps files to module paths", () => {
    expect(pythonModulePath("src/pkg/mod.py")).toBe("src/pkg/mod");
    expect(pythonModulePath("pkg/__init__.py")).toBe("pkg");
  });

  it.each([
    ["import pkg.mod", true],
    ["import pkg.mod as m", true],
    ["from pkg.mod import f", true],
    ["from pkg import mod", true],
    ["from pkg import other", false],
    ["import mod_extra", false],
  ])("`%s` imports src/pkg/mod.py: %s", (source, expected) => {
    expect(importsPyFile("tests/test_x.py", source, "src/pkg/mod.py")).toBe(expected);
  });

  it("resolves relative imports against the test's directory", () => {
    expect(importsPyFile("pkg/tests/test_x.py", "from ..mod import f", "pkg/mod.py")).toBe(true);
    expect(importsPyFile("pkg/tests/test_x.py", "from . import mod", "pkg/tests/mod.py")).toBe(true);
    expect(importsPyFile("pkg/tests/test_x.py", "from .mod import f", "pkg/mod.py")).toBe(false);
  });
});
