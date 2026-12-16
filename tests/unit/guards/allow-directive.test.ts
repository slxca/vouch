import { describe, expect, it } from "vitest";
import {
  applyAllowDirective,
  applyAllowDirectives,
  findAllowReason,
} from "../../../src/guards/allow-directive.js";
import type { Finding } from "../../../src/types/domain.js";
import { code, maskingFindings, PY_TEST_PATH, smellFindings, tamperingFindings, TS_TEST_PATH } from "./fixtures.js";

describe("findAllowReason", () => {
  it.each([
    ["typescript", "} catch { // vouch-allow: best-effort cleanup", "best-effort cleanup"],
    ["typescript", "//vouch-allow:flaky upstream  ", "flaky upstream"],
    ["python", "except OSError:  # vouch-allow: file may be gone", "file may be gone"],
  ] as const)("reads the reason in %s", (language, line, reason) => {
    expect(findAllowReason(line, language)).toBe(reason);
  });

  it.each([
    ["typescript", "// vouch-allow:"],
    ["typescript", "// vouch-allow:    "],
    ["typescript", "# vouch-allow: wrong marker"],
    ["python", "// vouch-allow: wrong marker"],
    ["python", "# vouch-ignore: typo"],
  ] as const)("ignores %s line %j", (language, line) => {
    expect(findAllowReason(line, language)).toBeNull();
  });
});

describe("applyAllowDirective", () => {
  const finding: Finding = { ruleId: "VCH002", severity: "error", message: "m", path: "a.ts", line: 3 };

  it("suppresses a finding via the preceding line", () => {
    const lines = ["a", "// vouch-allow: reviewed", "c"];
    expect(applyAllowDirective(finding, lines, "typescript")).toEqual({
      ...finding,
      severity: "suppressed",
      suppressionReason: "reviewed",
    });
  });

  it("does not look further back than one line", () => {
    const lines = ["// vouch-allow: too far", "b", "c"];
    expect(applyAllowDirective(finding, lines, "typescript")).toBe(finding);
  });

  it("handles findings on the first line", () => {
    const firstLine: Finding = { ...finding, line: 1 };
    expect(applyAllowDirective(firstLine, ["x // vouch-allow: ok"], "typescript")).toMatchObject({
      severity: "suppressed",
      suppressionReason: "ok",
    });
    expect(applyAllowDirective(firstLine, ["x"], "typescript")).toBe(firstLine);
  });
});

describe("applyAllowDirectives with real guard findings (TypeScript)", () => {
  it("suppresses an empty catch with an inline reason", () => {
    const source = code("try {", "  cleanup();", "} catch { // vouch-allow: cleanup is best-effort", "}");
    const [finding] = applyAllowDirectives(maskingFindings("src/a.ts", source), source, "typescript");
    expect(finding).toMatchObject({ ruleId: "VCH002", severity: "suppressed", suppressionReason: "cleanup is best-effort" });
  });

  it("suppresses a newly skipped test with a comment above it", () => {
    const base = 'it("adds", () => { expect(add(1, 2)).toBe(3); });';
    const head = code("// vouch-allow: blocked by upstream bug #12", base.replace("it(", "it.skip("));
    const [finding] = applyAllowDirectives(tamperingFindings(TS_TEST_PATH, base, head), head, "typescript");
    expect(finding).toMatchObject({ ruleId: "VCH001", severity: "suppressed" });
  });
});

describe("applyAllowDirectives with real guard findings (Python)", () => {
  it("suppresses a newly skipped test with a comment above the decorator", () => {
    const base = code("def test_add():", "    assert add(1, 2) == 3");
    const head = code("# vouch-allow: flaky on CI, tracked in #7", "@pytest.mark.skip", base);
    const [finding] = applyAllowDirectives(tamperingFindings(PY_TEST_PATH, base, head), head, "python");
    expect(finding).toMatchObject({ ruleId: "VCH001", severity: "suppressed", suppressionReason: "flaky on CI, tracked in #7" });
  });

  it("suppresses a tautological assert with an inline reason", () => {
    const head = code("def test_import():", "    assert True  # vouch-allow: smoke test, import must not fail");
    const [finding] = applyAllowDirectives(smellFindings(PY_TEST_PATH, head), head, "python");
    expect(finding).toMatchObject({ ruleId: "VCH004", severity: "suppressed" });
  });

  it("keeps findings without a directive as errors", () => {
    const head = code("try:", "    run()", "except Exception:", "    pass");
    const findings = applyAllowDirectives(maskingFindings("pkg/a.py", head), head, "python");
    expect(findings).toEqual(maskingFindings("pkg/a.py", head));
  });
});
