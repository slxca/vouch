import type { TestCase } from "../ast/types.js";
import { GUARD_RULE_IDS, type Finding, type SupportedLanguage } from "../types/domain.js";
import { maxAssertionRank } from "./assertion-rank.js";
import { createFinding, displayName, isTestFile } from "./finding.js";
import { pairTestCases, type TestPair } from "./test-pairing.js";

const RULE_ID = GUARD_RULE_IDS.test_tampering;
const FOCUSED_PROBLEM = "focused, which skips every other test";

/** The base and head test cases of one test file. */
export interface TamperingInput {
  readonly path: string;
  readonly language: SupportedLanguage;
  /** Tests in the base version; empty when the file is new. */
  readonly baseTests: readonly TestCase[];
  readonly headTests: readonly TestCase[];
}

/** Problems with the number and strictness of a paired test's assertions. */
function assertionProblems(pair: TestPair, language: SupportedLanguage): readonly string[] {
  const { base, head } = pair;
  const problems: string[] = [];
  const baseCount = base.assertions.length;
  const headCount = head.assertions.length;
  if (headCount < baseCount) {
    problems.push(`lost assertions (${String(baseCount)} → ${String(headCount)})`);
  }
  const baseRank = maxAssertionRank(language, base.assertions);
  const headRank = maxAssertionRank(language, head.assertions);
  if (headRank < baseRank) {
    problems.push(`weakened its strictest assertion (rank ${String(baseRank)} → ${String(headRank)})`);
  }
  return problems;
}

/** Problems with a newly added skip or focus marker on a paired test. */
function markerProblems({ base, head }: TestPair): readonly string[] {
  const problems: string[] = [];
  if (head.isSkipped && !base.isSkipped) problems.push("is newly skipped");
  if (head.isFocused && !base.isFocused) problems.push(`is newly ${FOCUSED_PROBLEM}`);
  return problems;
}

function weakeningsOf(pair: TestPair, language: SupportedLanguage): readonly string[] {
  return [...assertionProblems(pair, language), ...markerProblems(pair)];
}

/**
 * VCH001 (test files only): flags tests that were weakened between base and head: fewer
 * assertions, a lower maximum assertion rank, or a newly added skip/focus.
 * New tests are only flagged when focused (`.only`), since that silently
 * disables the rest of the suite.
 */
export function detectTampering(input: TamperingInput): readonly Finding[] {
  if (!isTestFile(input.path)) return [];
  const { pairs, unpairedHead } = pairTestCases(input.baseTests, input.headTests);
  const weakened = pairs.flatMap((pair) =>
    weakeningsOf(pair, input.language).map((problem) =>
      createFinding(RULE_ID, input.path, pair.head.startLine, `Test "${displayName(pair.head)}" ${problem}.`),
    ),
  );
  const focused = unpairedHead
    .filter((test) => test.isFocused)
    .map((test) =>
      createFinding(RULE_ID, input.path, test.startLine, `New test "${displayName(test)}" is ${FOCUSED_PROBLEM}.`),
    );
  return [...weakened, ...focused].sort((a, b) => a.line - b.line);
}
