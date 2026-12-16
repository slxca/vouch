import { describe, expect, it } from "vitest";
import { classifyFile } from "../../../src/git/classifier.js";
import type { FileClass } from "../../../src/types/domain.js";

type Case = readonly [path: string, expected: FileClass];

const TS_CASES: readonly Case[] = [
  ["src/app.ts", "ts-prod"],
  ["src/view.tsx", "ts-prod"],
  ["lib/util.js", "ts-prod"],
  ["lib/util.mjs", "ts-prod"],
  ["src/app.test.ts", "ts-test"],
  ["src/app.spec.ts", "ts-test"],
  ["src/view.test.tsx", "ts-test"],
  ["src/view.spec.tsx", "ts-test"],
  ["lib/util.test.js", "ts-test"],
  ["lib/util.spec.js", "ts-test"],
  ["src/__tests__/helper.ts", "ts-test"],
  ["src/a/__tests__/b/deep.js", "ts-test"],
  ["src/types.d.ts", "ignored"],
  ["public/app.min.js", "ignored"],
];

const PY_CASES: readonly Case[] = [
  ["pkg/core.py", "py-prod"],
  ["pkg/test_core.py", "py-test"],
  ["pkg/core_test.py", "py-test"],
  ["tests/test_core.py", "py-test"],
  ["tests/unit/deep/test_core.py", "py-test"],
  ["pkg/testing.py", "py-prod"],
  ["pkg/contest.py", "py-prod"],
  ["pkg/latest.py", "py-prod"],
];

describe.each([
  ["TypeScript/JavaScript", TS_CASES],
  ["Python", PY_CASES],
])("classifyFile %s", (_label, cases) => {
  it.each(cases)("%s -> %s", (path, expected) => {
    expect(classifyFile(path)).toBe(expected);
  });
});
