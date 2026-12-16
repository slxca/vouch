import { describe, expect, it } from "vitest";
import { code, PY_TEST_PATH, tamperingFindings } from "./fixtures.js";

const BASE = code(
  "def test_add():",
  "    assert add(1, 2) == 3",
  "    assert add(0, 0) == 0",
);

function findingsFor(head: string, base = BASE) {
  return tamperingFindings(PY_TEST_PATH, base, head);
}

describe("detectTampering (Python) – assertions", () => {
  it("reports nothing for an unchanged test", () => {
    expect(findingsFor(BASE)).toEqual([]);
  });

  it("reports a test that lost assert statements", () => {
    const findings = findingsFor(code("def test_add():", "    assert add(1, 2) == 3"));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH001", line: 1 });
    expect(findings[0]?.message).toContain("lost assertions (2 → 1)");
  });

  it("reports equality weakened to a membership check", () => {
    const head = code("def test_add():", "    assert 3 in results", "    assert 0 in results");
    expect(findingsFor(head)[0]?.message).toContain("rank 3 → 2");
  });

  it("reports unittest assertEqual weakened to assertTrue", () => {
    const base = code("class TestMath(TestCase):", "    def test_add(self):", "        self.assertEqual(add(1, 2), 3)");
    const head = base.replace("assertEqual(add(1, 2), 3)", "assertTrue(add(1, 2))");
    const findings = findingsFor(head, base);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('"TestMath > test_add" weakened');
  });
});

describe("detectTampering (Python) – skip markers", () => {
  it.each([
    "@pytest.mark.skip",
    '@pytest.mark.skip(reason="flaky")',
    "@pytest.mark.skipif(sys.platform == 'win32', reason='x')",
    '@unittest.skip("later")',
  ])("reports a test newly decorated with %s, at the decorator line", (decorator) => {
    const findings = findingsFor(code(decorator, BASE));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ line: 1 });
    expect(findings[0]?.message).toContain("is newly skipped");
  });

  it("reports tests skipped through a decorated test class", () => {
    const base = code("class TestMath:", "    def test_add(self):", "        assert add(1, 2) == 3");
    const findings = findingsFor(code("@pytest.mark.skip", base), base);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('"TestMath > test_add" is newly skipped');
  });

  it("ignores unrelated decorators", () => {
    expect(findingsFor(code('@pytest.mark.parametrize("x", [1])', BASE))).toEqual([]);
  });
});
