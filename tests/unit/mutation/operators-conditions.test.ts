import { describe, expect, it } from "vitest";
import { code, describeMutants, mutantsOf } from "./helpers.js";

describe("logical_negation", () => {
  it("wraps a TS if condition inside its parentheses", () => {
    const mutants = mutantsOf("src/a.ts", "if (a && b) { run(); }", { operators: ["logical_negation"] });
    expect(describeMutants(mutants)).toEqual(["a && b -> !(a && b)"]);
  });

  it("negates `else if` conditions too", () => {
    const source = "if (a) { x(); } else if (b) { y(); }";
    expect(describeMutants(mutantsOf("src/a.ts", source, { operators: ["logical_negation"] }))).toEqual([
      "a -> !(a)",
      "b -> !(b)",
    ]);
  });

  it("rewrites Python if and elif conditions with `not`", () => {
    const source = code("if a and b:", "    x()", "elif (c):", "    y()");
    expect(describeMutants(mutantsOf("pkg/a.py", source, { operators: ["logical_negation"] }))).toEqual([
      "a and b -> not (a and b)",
      "(c) -> not ((c))",
    ]);
  });

  it("leaves loops and ternaries alone", () => {
    const source = "while (a) { b(); } const r = c ? 1 : 2;";
    expect(mutantsOf("src/a.ts", source, { operators: ["logical_negation"] })).toEqual([]);
  });
});

describe("boolean_literal", () => {
  it("flips TS booleans", () => {
    const mutants = mutantsOf("src/a.ts", "const a = true; const b = false;", { operators: ["boolean_literal"] });
    expect(describeMutants(mutants)).toEqual(["true -> false", "false -> true"]);
  });

  it("flips Python booleans with their capitalisation", () => {
    const mutants = mutantsOf("pkg/a.py", "a = True\nb = False", { operators: ["boolean_literal"] });
    expect(describeMutants(mutants)).toEqual(["True -> False", "False -> True"]);
  });
});
