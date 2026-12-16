import { describe, expect, it } from "vitest";
import { DiffParseError, parseUnifiedDiff } from "../../../src/git/diff-parser.js";

const lines = (...parts: string[]): string => `${parts.join("\n")}\n`;

const header = (file: string, extra: readonly string[] = []): string[] => [
  `diff --git a/${file} b/${file}`,
  ...extra,
  `--- a/${file}`,
  `+++ b/${file}`,
];

describe("parseUnifiedDiff hunk headers", () => {
  it("parses a multi-line addition (-10,0 +12,4)", () => {
    const [file] = parseUnifiedDiff(
      lines(...header("src/a.ts"), "@@ -10,0 +12,4 @@", "+a", "+b", "+c", "+d"),
    );
    expect(file?.addedRanges).toEqual([{ start: 12, end: 15 }]);
    expect(file?.removedRanges).toEqual([]);
  });

  it("parses a single-line edit (-5 +5)", () => {
    const [file] = parseUnifiedDiff(lines(...header("a.py"), "@@ -5 +5 @@", "-old", "+new"));
    expect(file?.addedRanges).toEqual([{ start: 5, end: 5 }]);
    expect(file?.removedRanges).toEqual([{ start: 5, end: 5 }]);
  });

  it("records only removed lines for a pure deletion (+12,0)", () => {
    const [file] = parseUnifiedDiff(lines(...header("a.ts"), "@@ -13,2 +12,0 @@", "-x", "-y"));
    expect(file?.addedRanges).toEqual([]);
    expect(file?.removedRanges).toEqual([{ start: 13, end: 14 }]);
  });

  it("ignores the trailing section heading after the second @@", () => {
    const [file] = parseUnifiedDiff(
      lines(...header("a.ts"), "@@ -1,0 +2,2 @@ function foo(a, b) {", "+x", "+y"),
    );
    expect(file?.addedRanges).toEqual([{ start: 2, end: 3 }]);
  });

  it("throws DiffParseError on a malformed header", () => {
    const bad = lines(...header("a.ts"), "@@ -x +1 @@");
    expect(() => parseUnifiedDiff(bad)).toThrow(DiffParseError);
  });
});

describe("parseUnifiedDiff multiple hunks and files", () => {
  it("collects every hunk of one file in order", () => {
    const diff = lines(
      ...header("src/a.ts"),
      "@@ -3 +3,2 @@", "-a", "+b", "+c",
      "@@ -20,0 +21 @@", "+d",
    );
    const [file] = parseUnifiedDiff(diff);
    expect(file?.addedRanges).toEqual([{ start: 3, end: 4 }, { start: 21, end: 21 }]);
    expect(file?.removedRanges).toEqual([{ start: 3, end: 3 }]);
  });

  it("separates hunks of different files", () => {
    const diff = lines(
      ...header("a.ts"), "@@ -1,0 +1 @@", "+x",
      ...header("b.py"), "@@ -7 +7 @@", "-y", "+z",
    );
    const files = parseUnifiedDiff(diff);
    expect(files.map((f) => f.filePath)).toEqual(["a.ts", "b.py"]);
    expect(files[1]?.addedRanges).toEqual([{ start: 7, end: 7 }]);
  });

  it("returns an empty list for empty output", () => {
    expect(parseUnifiedDiff("")).toEqual([]);
  });
});
