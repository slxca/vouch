import { describe, expect, it } from "vitest";
import { parseUnifiedDiff } from "../../../src/git/diff-parser.js";

const lines = (...parts: string[]): string => `${parts.join("\n")}\n`;

describe("parseUnifiedDiff new files and renames", () => {
  it("handles a new file (--- /dev/null)", () => {
    const diff = lines(
      "diff --git a/new.ts b/new.ts", "new file mode 100644", "index 0000000..e69de29",
      "--- /dev/null", "+++ b/new.ts", "@@ -0,0 +1,3 @@", "+a", "+b", "+c",
    );
    const [file] = parseUnifiedDiff(diff);
    expect(file).toEqual({
      filePath: "new.ts",
      addedRanges: [{ start: 1, end: 3 }],
      removedRanges: [],
    });
  });

  it("uses the new path for a renamed file with edits", () => {
    const diff = lines(
      "diff --git a/old.ts b/src/new.ts", "similarity index 80%",
      "rename from old.ts", "rename to src/new.ts",
      "--- a/old.ts", "+++ b/src/new.ts", "@@ -2 +2 @@", "-a", "+b",
    );
    expect(parseUnifiedDiff(diff).map((f) => f.filePath)).toEqual(["src/new.ts"]);
  });
});

describe("parseUnifiedDiff skipped files", () => {
  it("skips a pure rename without content changes", () => {
    const diff = lines(
      "diff --git a/old.ts b/new.ts", "similarity index 100%",
      "rename from old.ts", "rename to new.ts",
    );
    expect(parseUnifiedDiff(diff)).toEqual([]);
  });

  it("skips deleted files (+++ /dev/null)", () => {
    const diff = lines(
      "diff --git a/gone.ts b/gone.ts", "deleted file mode 100644",
      "--- a/gone.ts", "+++ /dev/null", "@@ -1,2 +0,0 @@", "-a", "-b",
    );
    expect(parseUnifiedDiff(diff)).toEqual([]);
  });

  it("skips binary files, which have no +++ line", () => {
    const diff = lines(
      "diff --git a/img.png b/img.png", "new file mode 100644",
      "Binary files /dev/null and b/img.png differ",
    );
    expect(parseUnifiedDiff(diff)).toEqual([]);
  });
});
