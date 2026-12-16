import { describe, expect, it } from "vitest";
import type { Assertion } from "../../../src/ast/types.js";
import {
  DEFAULT_ASSERTION_RANK,
  maxAssertionRank,
  rankAssertion,
  rankMatcher,
} from "../../../src/guards/assertion-rank.js";

describe("rankMatcher (TypeScript)", () => {
  it.each([
    ["toStrictEqual", 3],
    ["toEqual", 3],
    ["toBe", 2],
    ["toContain", 2],
    ["toMatch", 2],
    ["toThrow", 2],
    ["toBeTruthy", 1],
    ["toBeFalsy", 1],
    ["toBeDefined", 1],
    ["toBeInstanceOf", 1],
  ])("ranks %s as %i", (matcher, rank) => {
    expect(rankMatcher("typescript", matcher)).toBe(rank);
  });

  it("gives unlisted matchers the default rank", () => {
    expect(DEFAULT_ASSERTION_RANK).toBe(2);
    expect(rankMatcher("typescript", "toHaveLength")).toBe(DEFAULT_ASSERTION_RANK);
    expect(rankMatcher("typescript", "toHaveBeenCalledWith")).toBe(DEFAULT_ASSERTION_RANK);
  });
});

describe("rankMatcher (Python)", () => {
  it.each([
    ["==", 3],
    ["pytest.raises", 3],
    ["in", 2],
    ["isinstance", 2],
    ["is not None", 1],
    ["!=", 1],
    ["not in", 1],
    ["truthy", 1],
  ])("ranks %s as %i", (matcher, rank) => {
    expect(rankMatcher("python", matcher)).toBe(rank);
  });

  it("ranks matchers per language", () => {
    expect(rankMatcher("python", "toEqual")).toBe(DEFAULT_ASSERTION_RANK);
    expect(rankMatcher("python", "<")).toBe(DEFAULT_ASSERTION_RANK);
  });
});

describe("maxAssertionRank", () => {
  const assertion = (matcher: string, isNegated = false): Assertion => ({
    line: 1,
    matcher,
    isNegated,
    isMock: false,
    isTautological: false,
  });

  it("returns 0 for a test without assertions", () => {
    expect(maxAssertionRank("typescript", [])).toBe(0);
  });

  it("ranks negated matchers as weak as a truthiness check", () => {
    expect(rankAssertion("typescript", assertion("toEqual", true))).toBe(1);
    expect(maxAssertionRank("typescript", [assertion("toStrictEqual", true)])).toBe(1);
  });

  it("returns the strictest rank", () => {
    const assertions = [assertion("toBeTruthy"), assertion("toEqual"), assertion("toBe")];
    expect(maxAssertionRank("typescript", assertions)).toBe(3);
  });
});
