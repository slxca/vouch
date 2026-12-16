import { describe, expect, it } from "vitest";
import { parseUnifiedDiff } from "../../../src/git/diff-parser.js";

const lines = (...parts: string[]): string => `${parts.join("\n")}\n`;

describe("parseUnifiedDiff edge-case paths", () => {
  it("strips the tab git appends after paths with spaces", () => {
    const diff = lines("diff --git a/my file.ts b/my file.ts", "--- a/my file.ts\t", "+++ b/my file.ts\t", "@@ -0,0 +1 @@", "+x");
    expect(parseUnifiedDiff(diff).map((f) => f.filePath)).toEqual(["my file.ts"]);
  });

  it("unquotes C-style quoted paths", () => {
    const diff = lines('diff --git "a/we\\"ird.ts" "b/we\\"ird.ts"', '--- "a/we\\"ird.ts"', '+++ "b/we\\"ird.ts"', "@@ -0,0 +1 @@", "+x");
    expect(parseUnifiedDiff(diff).map((f) => f.filePath)).toEqual(['we"ird.ts']);
  });

  it("keeps non-ASCII and nested paths", () => {
    const diff = lines("diff --git a/src/ü/é.py b/src/ü/é.py", "--- a/src/ü/é.py", "+++ b/src/ü/é.py", "@@ -1 +1 @@", "-a", "+b");
    expect(parseUnifiedDiff(diff).map((f) => f.filePath)).toEqual(["src/ü/é.py"]);
  });
});

describe("parseUnifiedDiff hunk body content", () => {
  it("does not treat '+++ ' or '--- ' content lines as file headers", () => {
    const diff = lines(
      "diff --git a/a.py b/a.py", "--- a/a.py", "+++ b/a.py",
      "@@ -4 +4 @@", "--- not a header", "+++ not a header either",
      "@@ -9,0 +10 @@", "+z",
    );
    const files = parseUnifiedDiff(diff);
    expect(files).toHaveLength(1);
    expect(files[0]?.addedRanges).toEqual([{ start: 4, end: 4 }, { start: 10, end: 10 }]);
  });

  it("ignores '\\ No newline at end of file' markers", () => {
    const diff = lines(
      "diff --git a/a.ts b/a.ts", "--- a/a.ts", "+++ b/a.ts",
      "@@ -1 +1 @@", "-a", "\\ No newline at end of file", "+b", "\\ No newline at end of file",
      "@@ -5,0 +6 @@", "+c",
    );
    expect(parseUnifiedDiff(diff)[0]?.addedRanges).toEqual([{ start: 1, end: 1 }, { start: 6, end: 6 }]);
  });

  it("handles CRLF-free output without a trailing newline", () => {
    const diff = ["diff --git a/a.ts b/a.ts", "--- a/a.ts", "+++ b/a.ts", "@@ -0,0 +1 @@", "+x"].join("\n");
    expect(parseUnifiedDiff(diff)[0]?.addedRanges).toEqual([{ start: 1, end: 1 }]);
  });
});
