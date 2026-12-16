import { describe, expect, it } from "vitest";
import { generateMutants } from "../../../src/mutation/generator.js";
import { code, describeMutants, mutantsOf } from "./helpers.js";

describe("generateMutants diff scoping", () => {
  const source = code("const a = x + 1;", "const b = y - 2;", "const c = z * 3;");

  it("only mutates nodes on added lines", () => {
    const mutants = mutantsOf("src/a.ts", source, { added: [{ start: 2, end: 2 }] });
    expect(describeMutants(mutants)).toEqual(["- -> +"]);
    expect(mutants[0]?.line).toBe(2);
  });

  it("produces nothing when no lines were added", () => {
    expect(mutantsOf("src/a.ts", source, { added: [] })).toEqual([]);
  });

  it("mutates a multi-line condition when any of its lines was added", () => {
    const multiLine = code("if (", "  a &&", "  b", ") {}");
    const mutants = mutantsOf("src/a.ts", multiLine, { added: [{ start: 3, end: 3 }], operators: ["logical_negation"] });
    expect(mutants.map((mutant) => mutant.line)).toEqual([2]);
  });

  it("filters by the enabled operators", () => {
    const mutants = mutantsOf("src/a.ts", "const r = a < b && c === true;", { operators: ["equality_flip"] });
    expect(describeMutants(mutants)).toEqual(["=== -> !=="]);
  });
});

describe("generateMutants file selection", () => {
  const target = (path: string) => ({ path, source: "const r = a + b;\nr = a + b\n", addedRanges: [{ start: 1, end: 2 }] });

  it("mutates production files only", () => {
    const paths = ["src/a.test.ts", "tests/test_a.py", "node_modules/x/a.js", "README.md", "src/a.d.ts"];
    expect(generateMutants(paths.map(target))).toEqual([]);
  });

  it("concatenates mutants across files in input order", () => {
    const mutants = generateMutants([target("src/a.ts"), target("src/b.js")], ["arithmetic_shift"]);
    expect(mutants.map((mutant) => mutant.path)).toEqual(["src/a.ts", "src/a.ts", "src/b.js", "src/b.js"]);
  });
});

describe("generateMutants descriptors", () => {
  it("records 1-based position, offsets and a stable id", () => {
    const [mutant] = mutantsOf("src/a.ts", "const r = a + b;", { operators: ["arithmetic_shift"] });
    expect(mutant).toEqual({
      id: "src/a.ts:1:13:arithmetic_shift",
      operator: "arithmetic_shift",
      path: "src/a.ts",
      line: 1,
      column: 13,
      original: "+",
      replacement: "-",
      startOffset: 12,
      endOffset: 13,
    });
  });

  it("uses string offsets that survive non-ASCII text before the mutant", () => {
    const source = 'const s = "äöü😀"; const r = a < b;';
    const [mutant] = mutantsOf("src/a.ts", source, { operators: ["comparison_boundary"] });
    expect(mutant?.startOffset).toBe(source.indexOf("<"));
    expect(mutant?.column).toBe(source.indexOf("<") + 1);
  });
});
