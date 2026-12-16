import type { TestCase } from "../ast/types.js";

/** The base and head version of the same test. */
export interface TestPair {
  readonly base: TestCase;
  readonly head: TestCase;
}

/** Result of matching the tests of a file's base and head versions. */
export interface TestPairing {
  /** Matched tests, ordered by their head start line. */
  readonly pairs: readonly TestPair[];
  /** Head tests without a base counterpart (new or renamed tests). */
  readonly unpairedHead: readonly TestCase[];
}

/**
 * Keys tests by suite path plus name. Repeated names get an occurrence suffix
 * (`adds #2`) so every key is unique and pairing stays deterministic.
 */
function keyTests(tests: readonly TestCase[]): Map<string, TestCase> {
  const keyed = new Map<string, TestCase>();
  for (const test of tests) {
    const baseKey = [...test.suites, test.name].join("\u0000");
    let key = baseKey;
    for (let occurrence = 2; keyed.has(key); occurrence += 1) key = `${baseKey}#${String(occurrence)}`;
    keyed.set(key, test);
  }
  return keyed;
}

function countByName(tests: readonly TestCase[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const test of tests) counts.set(test.name, (counts.get(test.name) ?? 0) + 1);
  return counts;
}

/**
 * Second pass for tests whose suite path changed (e.g. wrapped in a new
 * `describe.skip`): pairs by bare name when it is unique on both sides.
 */
function pairByUniqueName(base: readonly TestCase[], head: readonly TestCase[]): TestPair[] {
  const baseCounts = countByName(base);
  const headCounts = countByName(head);
  return head
    .filter((test) => headCounts.get(test.name) === 1 && baseCounts.get(test.name) === 1)
    .map((test) => ({ base: base.find((candidate) => candidate.name === test.name), head: test }))
    .filter((pair): pair is TestPair => pair.base !== undefined);
}

/**
 * Pairs base and head tests of one file by suite path and name, so moving a
 * test within the file never breaks the pairing.
 */
export function pairTestCases(base: readonly TestCase[], head: readonly TestCase[]): TestPairing {
  const baseByKey = keyTests(base);
  const exact: TestPair[] = [];
  const headLeft: TestCase[] = [];
  for (const [key, headTest] of keyTests(head)) {
    const baseTest = baseByKey.get(key);
    if (baseTest === undefined) headLeft.push(headTest);
    else exact.push({ base: baseTest, head: headTest });
  }
  const pairedBase = new Set(exact.map((pair) => pair.base));
  const byName = pairByUniqueName(base.filter((test) => !pairedBase.has(test)), headLeft);
  const pairedHead = new Set(byName.map((pair) => pair.head));
  const pairs = [...exact, ...byName].sort((a, b) => a.head.startLine - b.head.startLine);
  return { pairs, unpairedHead: headLeft.filter((test) => !pairedHead.has(test)) };
}
