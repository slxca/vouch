import { describe, expect, it } from "vitest";
import { code, PY_TEST_PATH, ruleIds, smellFindings } from "./fixtures.js";

function testWith(...body: readonly string[]): string {
  return code("def test_works(mocker):", ...body.map((line) => `    ${line}`));
}

function smellsOf(...body: readonly string[]) {
  return smellFindings(PY_TEST_PATH, testWith(...body));
}

describe("detectTestSmells (Python) – VCH003 oracle-less", () => {
  it("reports a test function without assertions", () => {
    const findings = smellsOf("result = add(1, 2)");
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH003", line: 1 });
  });

  it.each([
    ["with pytest.raises", ["with pytest.raises(ValueError):", "    parse('')"]],
    ["a pytest.raises call", ["pytest.raises(ValueError, parse, '')"]],
    ["an assert statement", ["assert add(1, 2) == 3"]],
    ["a helper assertion", ["assert_frame_equal(left, right)"]],
  ])("does not report a test with %s", (_label, body) => {
    expect(smellsOf(...body)).toEqual([]);
  });

  it("reports a test that is decorated but still has no assertions", () => {
    const source = code('@pytest.mark.parametrize("x", [1])', "def test_x(x):", "    run(x)");
    expect(smellFindings(PY_TEST_PATH, source)[0]).toMatchObject({ ruleId: "VCH003", line: 1 });
  });
});

describe("detectTestSmells (Python) – VCH004 tautological", () => {
  it.each([
    "assert True",
    "assert 1",
    "assert x == x",
    "assert x is x",
    'assert (x == 2, "tuple is always truthy")',
    "self.assertEqual(x, x)",
    "self.assertTrue(True)",
  ])("reports %s at the assertion line", (line) => {
    const findings = smellsOf("x = 1", line);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH004", line: 3 });
  });

  it.each(["assert x == y", "assert roll() == roll()", "assert False", "assert x != x"])(
    "does not report %s",
    (line) => {
      expect(ruleIds(smellsOf(line))).not.toContain("VCH004");
    },
  );
});

describe("detectTestSmells (Python) – VCH005 mock-only", () => {
  it("reports a test that only checks mock calls", () => {
    const findings = smellsOf("save(repo)", "repo.insert.assert_called_once_with(1)", "log.assert_not_called()");
    expect(ruleIds(findings)).toEqual(["VCH005"]);
  });

  it("does not report a mock check combined with a state assertion", () => {
    expect(smellsOf("repo.insert.assert_called_once()", "assert repo.count == 1")).toEqual([]);
  });

  it("does not inspect skipped tests", () => {
    const source = code("@pytest.mark.skip", testWith("run()"));
    expect(smellFindings(PY_TEST_PATH, source)).toEqual([]);
  });
});

describe("detectTestSmells – file scope", () => {
  it("ignores test-like functions in production files", () => {
    const source = code("def test_connection():", "    connect()");
    expect(smellFindings("pkg/health.py", source)).toEqual([]);
    expect(smellFindings("src/health.ts", 'it("x", () => {});')).toEqual([]);
  });
});
