import type { Assertion } from "../ast/types.js";
import type { SupportedLanguage } from "../types/domain.js";

/** How strictly an assertion pins down a value: 1 = weak (truthiness) … 3 = exact equality. */
export type AssertionRank = 1 | 2 | 3;

/**
 * Rank for matchers not listed below (`toHaveLength`, `toBeNull`, `<`, mock
 * assertions, ...): they check something specific but not a full value.
 */
export const DEFAULT_ASSERTION_RANK: AssertionRank = 2;

const NEGATED_RANK: AssertionRank = 1;

const TYPESCRIPT_RANKS: Readonly<Record<string, AssertionRank>> = {
  toStrictEqual: 3,
  toEqual: 3,
  toBe: 2,
  toContain: 2,
  toMatch: 2,
  toThrow: 2,
  toBeTruthy: 1,
  toBeFalsy: 1,
  toBeDefined: 1,
  toBeInstanceOf: 1,
};

const PYTHON_RANKS: Readonly<Record<string, AssertionRank>> = {
  "==": 3,
  "pytest.raises": 3,
  assertEqual: 3,
  assertRaises: 3,
  in: 2,
  isinstance: 2,
  assertIn: 2,
  assertIsInstance: 2,
  "is not None": 1,
  "!=": 1,
  "not in": 1,
  "is not": 1,
  truthy: 1,
  falsy: 1,
  assertTrue: 1,
  assertFalse: 1,
  assertIsNotNone: 1,
};

const RANKS_BY_LANGUAGE: Readonly<Record<SupportedLanguage, Readonly<Record<string, AssertionRank>>>> = {
  typescript: TYPESCRIPT_RANKS,
  python: PYTHON_RANKS,
};

/** Returns the deterministic strictness rank (1–3) of an assertion's matcher. */
export function rankMatcher(language: SupportedLanguage, matcher: string): AssertionRank {
  return RANKS_BY_LANGUAGE[language][matcher] ?? DEFAULT_ASSERTION_RANK;
}

/**
 * Rank of one assertion. A negated matcher (`.not.toEqual(x)`) only rules out
 * a single value, so it is as weak as a truthiness check.
 */
export function rankAssertion(language: SupportedLanguage, assertion: Assertion): AssertionRank {
  return assertion.isNegated ? NEGATED_RANK : rankMatcher(language, assertion.matcher);
}

/** Returns the highest rank among a test's assertions, or 0 when it has none. */
export function maxAssertionRank(
  language: SupportedLanguage,
  assertions: readonly Assertion[],
): number {
  return Math.max(0, ...assertions.map((assertion) => rankAssertion(language, assertion)));
}
