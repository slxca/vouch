import { describe, expect, it } from "vitest";
import { code, tamperingFindings, TS_TEST_PATH } from "./fixtures.js";

const BASE = code(
  'it("adds", () => {',
  "  expect(add(1, 2)).toEqual(3);",
  "  expect(add(0, 0)).toEqual(0);",
  "});",
);

function findingsFor(head: string) {
  return tamperingFindings(TS_TEST_PATH, BASE, head);
}

describe("detectTampering (TypeScript) – assertions", () => {
  it("reports nothing for an unchanged test", () => {
    expect(findingsFor(BASE)).toEqual([]);
  });

  it("reports a test that lost assertions", () => {
    const head = code('it("adds", () => {', "  expect(add(1, 2)).toEqual(3);", "});");
    const findings = findingsFor(head);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH001", severity: "error", line: 1 });
    expect(findings[0]?.message).toContain("lost assertions (2 → 1)");
  });

  it("reports a test whose strictest assertion got weaker", () => {
    const head = code(
      'it("adds", () => {',
      "  expect(add(1, 2)).toBeTruthy();",
      "  expect(add(0, 0)).toBeDefined();",
      "});",
    );
    const findings = findingsFor(head);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("rank 3 → 1");
  });

  it("reports equality weakened to a negated matcher", () => {
    const head = BASE.replaceAll("toEqual(", "not.toEqual(undefined, ");
    const findings = findingsFor(head);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("rank 3 → 1");
  });

  it("does not report a test that gained assertions", () => {
    const head = BASE.replace("});", "  expect(add(2, 2)).toEqual(4);\n});");
    expect(findingsFor(head)).toEqual([]);
  });
});

describe("detectTampering (TypeScript) – skip and focus", () => {
  it.each([
    ["it.skip", "is newly skipped"],
    ["xit", "is newly skipped"],
    ["it.only", "is newly focused"],
    ["fit", "is newly focused"],
    ["test.only", "is newly focused"],
  ])("reports a test changed to %s", (callee, message) => {
    const findings = findingsFor(BASE.replace("it(", `${callee}(`));
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain(message);
  });

  it("reports a test changed to a focused it.only.each table", () => {
    const head = code('it.only.each([[1]])("adds", (n) => {', "  expect(add(1, 2)).toEqual(3);", "  expect(add(0, 0)).toEqual(0);", "});");
    expect(findingsFor(head)[0]?.message).toContain('"adds" is newly focused');
  });

  it("reports a test wrapped in a new describe.skip block", () => {
    const head = code('describe.skip("math", () => {', BASE, "});");
    const findings = findingsFor(head);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ line: 2 });
    expect(findings[0]?.message).toContain('"math > adds" is newly skipped');
  });

  it("reports a brand-new focused test but not a brand-new skipped one", () => {
    const head = code(BASE, 'it.only("new", () => { expect(1).toBe(1); });', 'it.skip("todo", () => {});');
    const findings = findingsFor(head);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ line: 5 });
    expect(findings[0]?.message).toContain('New test "new" is focused');
  });
});

describe("detectTampering – file scope", () => {
  it("only inspects test files", () => {
    const head = BASE.replace("it(", "it.only(");
    expect(tamperingFindings("src/math.ts", BASE, head)).toEqual([]);
    expect(tamperingFindings("pkg/math.py", "def test_a():\n    assert a == 1", "def test_a():\n    pass")).toEqual([]);
  });
});
