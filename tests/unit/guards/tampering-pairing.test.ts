import { describe, expect, it } from "vitest";
import { code, PY_TEST_PATH, tamperingFindings, TS_TEST_PATH } from "./fixtures.js";

const ADDS = code('it("adds", () => {', "  expect(add(1, 2)).toEqual(3);", "});");
const SUBTRACTS = code('it("subtracts", () => {', "  expect(sub(3, 1)).toEqual(2);", "});");
const WEAK_SUBTRACTS = code('it("subtracts", () => {', "  expect(sub(3, 1)).toBeTruthy();", "});");

describe("detectTampering – refactored test order (TypeScript)", () => {
  it("reports nothing when tests only move within the file", () => {
    const base = code(ADDS, SUBTRACTS);
    const head = code("// helpers moved up", "", SUBTRACTS, "", ADDS);
    expect(tamperingFindings(TS_TEST_PATH, base, head)).toEqual([]);
  });

  it("still reports a weakened test after it was moved, at its new line", () => {
    const base = code(ADDS, SUBTRACTS);
    const head = code(WEAK_SUBTRACTS, ADDS);
    const findings = tamperingFindings(TS_TEST_PATH, base, head);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH001", line: 1 });
    expect(findings[0]?.message).toContain('"subtracts"');
  });

  it("pairs same-named tests by their describe path", () => {
    const suite = (name: string, body: string) => code(`describe("${name}", () => {`, body, "});");
    const base = code(suite("ints", ADDS), suite("floats", ADDS));
    const head = code(suite("floats", ADDS), suite("ints", ADDS.replace("toEqual", "toBeTruthy")));
    const findings = tamperingFindings(TS_TEST_PATH, base, head);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('"ints > adds"');
  });

  it("pairs duplicate names in order of appearance", () => {
    const base = code(ADDS, ADDS);
    expect(tamperingFindings(TS_TEST_PATH, base, base)).toEqual([]);
  });
});

const PY_ADD = code("def test_add():", "    assert add(1, 2) == 3", "");
const PY_SUB = code("def test_sub():", "    assert sub(3, 1) == 2", "");

describe("detectTampering – refactored test order (Python)", () => {
  it("reports nothing when test functions are reordered", () => {
    const base = code(PY_ADD, PY_SUB);
    const head = code("import math", "", PY_SUB, PY_ADD);
    expect(tamperingFindings(PY_TEST_PATH, base, head)).toEqual([]);
  });

  it("reports a moved and weakened test function", () => {
    const base = code(PY_ADD, PY_SUB);
    const head = code(PY_SUB, PY_ADD.replace("== 3", "is not None"));
    const findings = tamperingFindings(PY_TEST_PATH, base, head);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ line: 4 });
    expect(findings[0]?.message).toContain('"test_add" weakened its strictest assertion (rank 3 → 1)');
  });
});
