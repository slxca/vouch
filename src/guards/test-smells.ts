import type { TestCase } from "../ast/types.js";
import { GUARD_RULE_IDS, type Finding, type LineRange } from "../types/domain.js";
import { createFinding, displayName, isTestFile, overlapsAny } from "./finding.js";

function isOracleLess(test: TestCase): boolean {
  return test.assertions.length === 0 && !test.hasErrorExpectation;
}

function isMockOnly(test: TestCase): boolean {
  const { assertions } = test;
  return assertions.length > 0 && !test.hasErrorExpectation && assertions.every((a) => a.isMock);
}

function smellsOf(path: string, test: TestCase): readonly Finding[] {
  const name = displayName(test);
  const findings: Finding[] = [];
  if (isOracleLess(test)) {
    const message = `Test "${name}" has no assertions and expects no error, so it can never fail.`;
    findings.push(createFinding(GUARD_RULE_IDS.oracle_less_tests, path, test.startLine, message));
  }
  for (const assertion of test.assertions.filter((a) => a.isTautological)) {
    const message = `Test "${name}" has an assertion that can never fail.`;
    findings.push(createFinding(GUARD_RULE_IDS.tautological_assertions, path, assertion.line, message));
  }
  if (isMockOnly(test)) {
    const message = `Test "${name}" only checks mock calls, never a returned value or resulting state.`;
    findings.push(createFinding(GUARD_RULE_IDS.mock_only_tests, path, test.startLine, message));
  }
  return findings;
}

/**
 * VCH003–VCH005 (test files only): inspects new or modified test cases for oracle-less tests,
 * tautological assertions and mock-only tests. Skipped tests never run, so
 * they are not inspected (skipping itself is VCH001's concern).
 *
 * @param addedRanges - Added lines of the test file, in head line numbers.
 */
export function detectTestSmells(
  path: string,
  tests: readonly TestCase[],
  addedRanges: readonly LineRange[],
): readonly Finding[] {
  if (!isTestFile(path)) return [];
  return tests
    .filter((test) => !test.isSkipped)
    .filter((test) => overlapsAny(test.startLine, test.endLine, addedRanges))
    .flatMap((test) => smellsOf(path, test));
}
