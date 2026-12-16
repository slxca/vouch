import { describe, expect, it } from "vitest";
import { code, maskingFindings } from "./fixtures.js";

const TS_PATH = "src/service.ts";
const PY_PATH = "pkg/service.py";

function tsHandler(...body: readonly string[]): string {
  return code("try {", "  run();", "} catch (error) {", ...body.map((line) => `  ${line}`), "}");
}

function pyHandler(...body: readonly string[]): string {
  return code("try:", "    run()", "except Exception as error:", ...body.map((line) => `    ${line}`));
}

describe("detectErrorMasking (TypeScript)", () => {
  it.each([
    ["an empty catch", [], "is empty"],
    ["a comment-only catch", ["// ignore"], "only contains comments"],
    ["a logging-only catch", ["console.error(error);"], "only logs the error"],
    ["a logger-only catch", ["this.logger.warn(error);", "await log.info('x');"], "only logs the error"],
  ])("reports %s", (_label, body, message) => {
    const findings = maskingFindings(TS_PATH, tsHandler(...body));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH002", severity: "error", line: 3 });
    expect(findings[0]?.message).toContain(message);
  });

  it.each([
    ["rethrows", ["console.error(error);", "throw error;"]],
    ["returns", ["logger.error(error);", "return null;"]],
    ["handles the error", ["retry();"]],
  ])("does not report a catch that %s", (_label, body) => {
    expect(maskingFindings(TS_PATH, tsHandler(...body))).toEqual([]);
  });

  it("reports an empty optional-binding catch in a .tsx file", () => {
    const findings = maskingFindings("src/view.tsx", "try { render(<App />); } catch {}");
    expect(findings).toHaveLength(1);
  });

  it("ignores swallowing catches outside the added lines", () => {
    const source = code(tsHandler(), "export const changed = 1;");
    expect(maskingFindings(TS_PATH, source, [{ start: 6, end: 6 }])).toEqual([]);
    expect(maskingFindings(TS_PATH, source, [{ start: 4, end: 4 }])).toHaveLength(1);
  });
});

describe("detectErrorMasking (Python)", () => {
  it.each([
    ["except: pass", ["pass"], "is empty"],
    ["except: ...", ["..."], "is empty"],
    ["a comment-only except", ["# ignore", "pass"], "only contains comments"],
    ["a logging-only except", ["logging.exception(error)"], "only logs the error"],
    ["a print-only except", ["print(error)", "self.logger.warning('x')"], "only logs the error"],
  ])("reports %s", (_label, body, message) => {
    const findings = maskingFindings(PY_PATH, pyHandler(...body));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ ruleId: "VCH002", line: 3 });
    expect(findings[0]?.message).toContain(message);
  });

  it("reports a comment placed right after the except colon", () => {
    const source = code("try:", "    run()", "except ValueError:  # expected", "    pass");
    expect(maskingFindings(PY_PATH, source)[0]?.message).toContain("only contains comments");
  });

  it.each([
    ["re-raises", ["logger.error(error)", "raise"]],
    ["returns", ["print(error)", "return None"]],
    ["handles the error", ["retry()"]],
  ])("does not report an except that %s", (_label, body) => {
    expect(maskingFindings(PY_PATH, pyHandler(...body))).toEqual([]);
  });

  it("ignores files that vouch cannot parse", () => {
    expect(maskingFindings("README.md", "try {} catch {}")).toEqual([]);
  });
});
