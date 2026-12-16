import { describe, expect, it } from "vitest";
import { extractPyErrorHandlers, extractPyTestCases } from "../../../src/ast/py-queries.js";

const MODULE = [
  "def helper():",
  "    assert True",
  "",
  "@pytest.mark.skip(reason='slow')",
  "def test_add():",
  "    assert add(1, 2) == 3",
  "    assert isinstance(add(1, 2), int)",
  "    assert 3 in results",
  "    assert result is not None",
  "    assert not failed",
  "",
  "class TestParse:",
  "    def test_invalid(self, mocker):",
  "        with pytest.raises(ValueError):",
  "            parse('')",
  "        mocker.log.assert_called_once()",
].join("\n");

describe("extractPyTestCases", () => {
  const tests = extractPyTestCases(MODULE);
  const [add, invalid] = tests;

  it("finds test functions and methods, but not helpers", () => {
    expect(tests.map((t) => [t.name, t.suites])).toEqual([
      ["test_add", []],
      ["test_invalid", ["TestParse"]],
    ]);
  });

  it("starts a decorated test at its decorator and reads skip markers", () => {
    expect(add).toMatchObject({ startLine: 4, endLine: 10, isSkipped: true, isFocused: false });
    expect(invalid).toMatchObject({ startLine: 13, endLine: 16, isSkipped: false });
  });

  it("classifies assert statements", () => {
    expect(add?.assertions.map((a) => a.matcher)).toEqual(["==", "isinstance", "in", "is not None", "falsy"]);
    expect(add?.hasErrorExpectation).toBe(false);
  });

  it("collects pytest.raises and mock assertions", () => {
    expect(invalid?.assertions).toEqual([
      { line: 14, matcher: "pytest.raises", isNegated: false, isMock: false, isTautological: false },
      { line: 16, matcher: "assert_called_once", isNegated: false, isMock: true, isTautological: false },
    ]);
    expect(invalid?.hasErrorExpectation).toBe(true);
  });
});

describe("extractPyErrorHandlers", () => {
  it("flags empty, comment-only and logging-only except clauses", () => {
    const source = [
      "try:\n    a()\nexcept:\n    pass",
      "try:\n    a()\nexcept OSError:\n    # gone\n    pass",
      "try:\n    a()\nexcept Exception as e:\n    logger.exception(e)",
      "try:\n    a()\nexcept Exception as e:\n    logger.exception(e)\n    raise",
    ].join("\n");
    const flags = extractPyErrorHandlers(source).map((h) => [h.startLine, h.isEmpty, h.isCommentOnly, h.isLoggingOnly]);
    expect(flags).toEqual([
      [3, true, false, false],
      [7, false, true, false],
      [12, false, false, true],
      [16, false, false, false],
    ]);
  });
});
