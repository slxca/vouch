import { describe, expect, it } from "vitest";
import { describeMutants, mutantsOf } from "./helpers.js";

const TS = "src/math.ts";
const PY = "pkg/math.py";

describe("comparison_boundary", () => {
  it.each([
    ["a < b", "< -> <="],
    ["a <= b", "<= -> <"],
    ["a > b", "> -> >="],
    ["a >= b", ">= -> >"],
  ])("mutates %s", (expression, expected) => {
    const mutants = mutantsOf(TS, `const r = ${expression};`, { operators: ["comparison_boundary"] });
    expect(describeMutants(mutants)).toEqual([expected]);
  });

  it("mutates every operator of a chained Python comparison", () => {
    const mutants = mutantsOf(PY, "r = a < b <= c", { operators: ["comparison_boundary"] });
    expect(describeMutants(mutants)).toEqual(["< -> <=", "<= -> <"]);
  });

  it("ignores generic brackets and arrow functions", () => {
    const source = "const xs: Array<number> = []; const f = (x: number) => x; const m = new Map<string, number>();";
    expect(mutantsOf(TS, source, { operators: ["comparison_boundary"] })).toEqual([]);
  });
});

describe("equality_flip", () => {
  it.each([
    ["a === b", "=== -> !=="],
    ["a !== b", "!== -> ==="],
    ["a == b", "== -> !="],
    ["a != b", "!= -> =="],
  ])("mutates %s", (expression, expected) => {
    const mutants = mutantsOf(TS, `const r = ${expression};`, { operators: ["equality_flip"] });
    expect(describeMutants(mutants)).toEqual([expected]);
  });

  it("flips Python equality but leaves `is not` alone", () => {
    const mutants = mutantsOf(PY, "r = a == b or c is not None", { operators: ["equality_flip"] });
    expect(describeMutants(mutants)).toEqual(["== -> !="]);
  });
});

describe("arithmetic_shift", () => {
  it("swaps + with - and * with /", () => {
    const mutants = mutantsOf(TS, "const r = a + b - c * d / e;", { operators: ["arithmetic_shift"] });
    expect(describeMutants(mutants)).toEqual(["+ -> -", "- -> +", "* -> /", "/ -> *"]);
  });

  it("skips string concatenation with string or template literals", () => {
    const source = 'const r = "a" + b; const s = `${x}` + y; const t = a + b;';
    expect(describeMutants(mutantsOf(TS, source, { operators: ["arithmetic_shift"] }))).toEqual(["+ -> -"]);
  });

  it("skips every + of a concatenation chain but keeps numeric sub-expressions", () => {
    const source = 'const r = "a" + b + c; const s = (x + "y") + z; const t = a + b + "c";';
    expect(describeMutants(mutantsOf(TS, source, { operators: ["arithmetic_shift"] }))).toEqual(["+ -> -"]);
    expect(mutantsOf(TS, source, { operators: ["arithmetic_shift"] })[0]?.column).toBe(source.indexOf("a + b") + 3);
  });

  it("skips Python string concatenation and leaves unary minus alone", () => {
    const mutants = mutantsOf(PY, 'r = "a" + b + c\ns = -x * 2', { operators: ["arithmetic_shift"] });
    expect(describeMutants(mutants)).toEqual(["* -> /"]);
  });
});
