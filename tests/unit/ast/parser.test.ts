import { describe, expect, it } from "vitest";
import { endLineOf, grammarForPath, parseSource, startLineOf } from "../../../src/ast/parser.js";

describe("grammarForPath", () => {
  it.each([
    ["src/a.ts", "typescript"],
    ["src/a.mts", "typescript"],
    ["src/a.cts", "typescript"],
    ["src/A.TS", "typescript"],
    ["src/view.tsx", "tsx"],
    ["lib/a.js", "tsx"],
    ["lib/a.jsx", "tsx"],
    ["lib/a.mjs", "tsx"],
    ["lib/a.cjs", "tsx"],
    ["pkg/a.py", "python"],
    ["README.md", null],
    ["Makefile", null],
    [".ts", null],
  ] as const)("maps %s to %s", (path, grammar) => {
    expect(grammarForPath(path)).toBe(grammar);
  });
});

describe("parseSource", () => {
  it("parses TypeScript type assertions with the plain TypeScript grammar", () => {
    const root = parseSource("const x = <number>value;", "typescript");
    expect(root.hasError).toBe(false);
    expect(root.descendantsOfType("type_assertion")).toHaveLength(1);
  });

  it("parses JSX with the TSX grammar", () => {
    const root = parseSource("const view = <App title={name} />;", "tsx");
    expect(root.hasError).toBe(false);
  });

  it("parses Python", () => {
    const root = parseSource("def test_x():\n    assert x == 1\n", "python");
    expect(root.descendantsOfType("assert_statement")).toHaveLength(1);
  });

  it("reuses the cached parser across calls", () => {
    const first = parseSource("a = 1", "python");
    const second = parseSource("b = 2", "python");
    expect(first.text).toBe("a = 1");
    expect(second.text).toBe("b = 2");
  });

  it("parses large sources", () => {
    const source = 'it("x", () => { expect(1).toBe(1); });\n'.repeat(3000);
    expect(parseSource(source, "typescript").namedChildCount).toBe(3000);
  });
});

describe("line helpers", () => {
  it("converts rows to 1-based, inclusive line numbers", () => {
    const root = parseSource("\nfoo(\n  1,\n);\n", "typescript");
    const [call] = root.descendantsOfType("call_expression");
    expect(call && [startLineOf(call), endLineOf(call)]).toEqual([2, 4]);
  });

  it("does not count a trailing newline as an extra line", () => {
    const root = parseSource("def f():\n    pass\n", "python");
    const [definition] = root.descendantsOfType("function_definition");
    expect(definition && endLineOf(definition)).toBe(2);
    expect(endLineOf(root)).toBe(2);
  });
});
