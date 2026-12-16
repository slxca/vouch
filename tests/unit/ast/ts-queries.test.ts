import { describe, expect, it } from "vitest";
import { extractTsErrorHandlers, extractTsTestCases } from "../../../src/ast/ts-queries.js";

const SUITE = [
  'describe("math", () => {',
  '  it("adds", () => {',
  "    expect(add(1, 2)).toEqual(3);",
  "    expect(spy).toHaveBeenCalled();",
  "  });",
  "  describe.only(`edge`, () => {",
  "    test.skip('overflow', async () => {",
  "      await expect(add(MAX, 1)).rejects.toThrow(RangeError);",
  "    });",
  "  });",
  "});",
].join("\n");

describe("extractTsTestCases – structure", () => {
  const [adds, overflow] = extractTsTestCases(SUITE, "typescript");

  it("finds every test with its name, suites and line range", () => {
    expect(extractTsTestCases(SUITE, "typescript")).toHaveLength(2);
    expect(adds).toMatchObject({ name: "adds", suites: ["math"], startLine: 2, endLine: 5 });
    expect(overflow).toMatchObject({ name: "overflow", suites: ["math", "edge"], startLine: 7 });
  });

  it("inherits focus from suites and reads skip from the test itself", () => {
    expect(adds).toMatchObject({ isSkipped: false, isFocused: false });
    expect(overflow).toMatchObject({ isSkipped: true, isFocused: true });
  });

  it("collects assertions with their matcher and mock flag", () => {
    expect(adds?.assertions).toEqual([
      { line: 3, matcher: "toEqual", isNegated: false, isMock: false, isTautological: false },
      { line: 4, matcher: "toHaveBeenCalled", isNegated: false, isMock: true, isTautological: false },
    ]);
    expect(adds?.hasErrorExpectation).toBe(false);
  });

  it("treats .rejects.toThrow as one error expectation", () => {
    expect(overflow?.assertions.map((a) => a.matcher)).toEqual(["toThrow"]);
    expect(overflow?.hasErrorExpectation).toBe(true);
  });
});

describe("extractTsTestCases – edge cases", () => {
  it("finds curried .each tests once, with their modifiers", () => {
    const source = 'it.only.each([[1]])("n=%i", (n) => {});\ndescribe.skip.each`a`("t", () => { test("x", () => {}); });';
    const tests = extractTsTestCases(source, "typescript");
    expect(tests.map((t) => [t.name, t.suites, t.isSkipped, t.isFocused])).toEqual([
      ["n=%i", [], false, true],
      ["x", ["t"], true, false],
    ]);
  });

  it("ignores non-test calls", () => {
    expect(extractTsTestCases('run("x", () => {});\nfoo()("y");', "typescript")).toEqual([]);
  });

  it("marks .not matchers as negated and .not.toThrow as no error expectation", () => {
    const [test] = extractTsTestCases('it("x", () => { expect(f).not.toThrow(); });', "typescript");
    expect(test?.assertions[0]).toMatchObject({ matcher: "toThrow", isNegated: true });
    expect(test?.hasErrorExpectation).toBe(false);
  });

  it("supports xdescribe, fdescribe and it.todo", () => {
    const source = 'xdescribe("a", () => { it("b", () => {}); });\nfdescribe("c", () => { it.todo("d"); });';
    const tests = extractTsTestCases(source, "typescript");
    expect(tests.map((t) => [t.name, t.isSkipped, t.isFocused])).toEqual([
      ["b", true, false],
      ["d", true, true],
    ]);
  });
});

describe("extractTsErrorHandlers", () => {
  it("flags empty, comment-only and logging-only catches", () => {
    const source = [
      "try { a(); } catch {}",
      "try { a(); } catch (e) { /* ignore */ }",
      "try { a(); } catch (e) { console.warn(e); }",
      "try { a(); } catch (e) { console.warn(e); throw e; }",
    ].join("\n");
    const flags = extractTsErrorHandlers(source, "typescript").map((h) => [h.startLine, h.isEmpty, h.isCommentOnly, h.isLoggingOnly]);
    expect(flags).toEqual([
      [1, true, false, false],
      [2, false, true, false],
      [3, false, false, true],
      [4, false, false, false],
    ]);
  });
});
