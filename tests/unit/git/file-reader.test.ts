import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGitReader } from "../../../src/git/file-reader.js";
import { parseUnifiedDiff } from "../../../src/git/diff-parser.js";

function git(cwd: string, ...args: string[]): void {
  const identity = ["-c", "user.name=t", "-c", "user.email=t@e.com", "-c", "commit.gpgsign=false"];
  execFileSync("git", [...identity, ...args], { cwd, stdio: "ignore" });
}

describe("createGitReader against a real repository", () => {
  let repo = "";

  beforeEach(async () => {
    repo = await mkdtemp(path.join(os.tmpdir(), "vouch-git-"));
    git(repo, "init", "-q", "-b", "main");
    await writeFile(path.join(repo, "a.ts"), "one\ntwo\n");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "base");
    await writeFile(path.join(repo, "a.ts"), "one\nTWO\nthree\n");
    await writeFile(path.join(repo, "b.py"), "x\n");
    git(repo, "add", "-N", "b.py");
  });

  afterEach(async () => {
    await rm(repo, { recursive: true, force: true });
  });

  it("returns a diff the parser understands", async () => {
    const files = parseUnifiedDiff(await createGitReader({ cwd: repo }).getDiff("HEAD"));
    expect(files.map((f) => f.filePath)).toEqual(["a.ts", "b.py"]);
    expect(files[0]?.addedRanges).toEqual([{ start: 2, end: 3 }]);
  });

  it("reads a file at a ref and returns null for a file added later", async () => {
    const reader = createGitReader({ cwd: repo });
    expect(await reader.readFileAtRef("HEAD", "a.ts")).toBe("one\ntwo\n");
    expect(await reader.readFileAtRef("HEAD", "b.py")).toBeNull();
  });
});

describe("createGitReader working files and errors", () => {
  let repo = "";

  beforeEach(async () => {
    repo = await mkdtemp(path.join(os.tmpdir(), "vouch-git-"));
    git(repo, "init", "-q", "-b", "main");
    await writeFile(path.join(repo, "b.py"), "x\n");
  });

  afterEach(async () => {
    await rm(repo, { recursive: true, force: true });
  });

  it("reads working files and returns null when missing", async () => {
    const reader = createGitReader({ cwd: repo });
    expect(await reader.readWorkingFile("b.py")).toBe("x\n");
    expect(await reader.readWorkingFile("nope.py")).toBeNull();
  });

  it("rejects refs that look like options and rethrows other git errors", async () => {
    const reader = createGitReader({ cwd: repo });
    await expect(reader.getDiff("--output=x")).rejects.toThrow("Invalid git ref");
    await expect(reader.readFileAtRef("no-such-ref", "a.ts")).rejects.toThrow();
  });
});
