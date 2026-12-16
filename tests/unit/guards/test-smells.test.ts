import { describe, expect, it } from "vitest";
import { code, ruleIds, smellFindings, TS_TEST_PATH } from "./fixtures.js";

function testWith(...body: readonly string[]): string {
  return code('it("works", async () => {', ...body.map((line) => `  ${line}`), "});");
}

function smellsOf(...body: readonly string[]) {
  return smellFindings(TS_TEST_PATH, testWith(...body));
}

describe("detectTestSmells (TypeScript) – VCH003 oracle-less", () => {
  it("reports a test without assertions", () => {
    const findings = smellsOf("const result = add(1, 2);");
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH003", line: 1 });
  });

  it("does not count expect.assertions() or expect.hasAssertions() as assertions", () => {
    expect(ruleIds(smellsOf("expect.assertions(1);", "expect.hasAssertions();"))).toEqual(["VCH003"]);
  });

  it.each([
    ["toThrow", "expect(() => parse('')).toThrow(SyntaxError);"],
    ["rejects.toThrow", "await expect(load()).rejects.toThrow('missing');"],
  ])("does not report a test that expects an error via %s", (_label, line) => {
    expect(smellsOf(line)).toEqual([]);
  });

  it("does not report a test with a value assertion", () => {
    expect(smellsOf("expect(add(1, 2)).toBe(3);")).toEqual([]);
  });
});

describe("detectTestSmells (TypeScript) – VCH004 tautological", () => {
  it.each([
    "expect(true).toBe(true);",
    "expect(x).toBe(x);",
    "expect(user.name).toEqual(user.name);",
    "expect(true).toBeTruthy();",
  ])("reports %s at the assertion line", (line) => {
    const findings = smellsOf("const x = 1;", line);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH004", line: 3 });
  });

  it.each([
    "expect(x).not.toBe(x);",
    "expect(roll()).toEqual(roll());",
    "expect(x).toBe(y);",
  ])("does not report %s", (line) => {
    expect(smellsOf(line)).toEqual([]);
  });
});

describe("detectTestSmells (TypeScript) – VCH005 mock-only", () => {
  it("reports a test that only checks mock calls", () => {
    const findings = smellsOf("save(repo);", "expect(repo.insert).toHaveBeenCalledWith(1);", "expect(log).toHaveBeenCalledTimes(1);");
    expect(ruleIds(findings)).toEqual(["VCH005"]);
    expect(findings[0]).toMatchObject({ line: 1 });
  });

  it("does not report a mock check combined with a value assertion", () => {
    expect(smellsOf("expect(repo.insert).toHaveBeenCalled();", "expect(save(repo)).toBe(true);")).toEqual([]);
  });
});

describe("detectTestSmells (TypeScript) – scope", () => {
  const SOURCE = code(testWith("run();"), 'it.skip("later", () => {});', 'test.todo("someday");');

  it("only inspects tests that overlap the added lines", () => {
    expect(smellFindings(TS_TEST_PATH, SOURCE, [{ start: 10, end: 12 }])).toEqual([]);
    expect(ruleIds(smellFindings(TS_TEST_PATH, SOURCE, [{ start: 2, end: 2 }]))).toEqual(["VCH003"]);
  });

  it("does not inspect skipped or todo tests", () => {
    expect(smellFindings(TS_TEST_PATH, SOURCE, [{ start: 4, end: 5 }])).toEqual([]);
  });
});
