import type { TestCase } from "../ast/types.js";
import { classifyFile } from "../git/classifier.js";
import type { Finding, LineRange, RuleId } from "../types/domain.js";

/** Builds an unsuppressed `error` finding. */
export function createFinding(ruleId: RuleId, path: string, line: number, message: string): Finding {
  return { ruleId, severity: "error", message, path, line };
}

/** A readable test name including its suites, e.g. `math > adds`. */
export function displayName(test: TestCase): string {
  return [...test.suites, test.name].join(" > ");
}

/** True when vouch classifies the path as a TS/JS or Python test file. */
export function isTestFile(path: string): boolean {
  const fileClass = classifyFile(path);
  return fileClass === "ts-test" || fileClass === "py-test";
}

/** True when the inclusive line span `[start, end]` overlaps any of the ranges. */
export function overlapsAny(start: number, end: number, ranges: readonly LineRange[]): boolean {
  return ranges.some((range) => range.start <= end && start <= range.end);
}
