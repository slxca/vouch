import { describe, expect, it } from "vitest";
import { code, describeMutants, mutantsOf } from "./helpers.js";

describe("generateMutants exclusions (TS)", () => {
  it("never mutates comments or string literals", () => {
    const source = code("// if (a < b) return true;", "/* x === y */", 'const s = "a < b === true";');
    expect(mutantsOf("src/a.ts", source)).toEqual([]);
  });

  it("never mutates inside template substitutions", () => {
    expect(mutantsOf("src/a.ts", "const s = `${a + 1 < b}`;")).toEqual([]);
  });

  it("never mutates import statements", () => {
    expect(mutantsOf("src/a.ts", 'import { a } from "./a.js";')).toEqual([]);
  });

  it("never mutates type annotations, aliases, interfaces or literal types", () => {
    const source = code(
      "type Flag = true;",
      "interface Options { strict: false }",
      "function f(x: true): Array<false> { return x as true; }",
      "const g = new Map<string, true>();",
    );
    expect(describeMutants(mutantsOf("src/a.ts", source))).toEqual([]);
  });

  it("still mutates the value next to a type annotation", () => {
    const mutants = mutantsOf("src/a.ts", "const flag: boolean = true;");
    expect(describeMutants(mutants)).toEqual(["true -> false"]);
  });
});

describe("generateMutants exclusions (Python)", () => {
  it("never mutates comments, strings or f-string interpolations", () => {
    const source = code("# if a < b: return True", 'doc = "a < b"', 'msg = f"{a + 1}"');
    expect(mutantsOf("pkg/a.py", source)).toEqual([]);
  });

  it("never mutates imports or type hints but keeps parameter defaults", () => {
    const source = code("from a import b", "def f(x: Literal[True] = 1 + 2) -> bool:", "    return x");
    expect(describeMutants(mutantsOf("pkg/a.py", source))).toEqual(["+ -> -"]);
  });
});
