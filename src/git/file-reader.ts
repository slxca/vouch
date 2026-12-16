import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** Reads repository content. Injected so core logic never touches git or the disk directly. */
export interface GitReader {
  /** Returns `git diff -U0` output (added/modified files only) between `baseRef` and the working tree. */
  getDiff(baseRef: string): Promise<string>;
  /** Returns the file contents at `ref`, or `null` when it does not exist there (e.g. a new file). */
  readFileAtRef(ref: string, filePath: string): Promise<string | null>;
  /** Returns the file contents on disk, or `null` when it does not exist. */
  readWorkingFile(filePath: string): Promise<string | null>;
}

/** Runs git with the given arguments and returns stdout; throws on a non-zero exit. */
export type GitRunner = (args: readonly string[]) => string;

/** Options for {@link createGitReader}. */
export interface GitReaderOptions {
  /** Repository root; defaults to the current working directory. */
  readonly cwd?: string;
  /** Git runner; defaults to `execFileSync("git", ...)` in `cwd`. */
  readonly runGit?: GitRunner;
}

const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;
const MISSING_PATH_MESSAGES = ["does not exist in", "exists on disk, but not in"] as const;

function createDefaultRunner(cwd: string): GitRunner {
  return (args) =>
    execFileSync("git", [...args], {
      cwd,
      encoding: "utf8",
      maxBuffer: MAX_OUTPUT_BYTES,
      stdio: ["ignore", "pipe", "pipe"],
    });
}

/** Refs starting with `-` would be parsed by git as options. */
function assertSafeRef(ref: string): void {
  if (ref === "" || ref.startsWith("-")) throw new Error(`Invalid git ref: "${ref}"`);
}

function errorText(error: unknown): string {
  if (typeof error !== "object" || error === null) return String(error);
  const stderr = "stderr" in error ? String(error.stderr) : "";
  return `${stderr}\n${error instanceof Error ? error.message : ""}`;
}

/** True when `git show` failed only because the path is absent at that ref. */
function isMissingPathError(error: unknown): boolean {
  const text = errorText(error);
  return MISSING_PATH_MESSAGES.some((message) => text.includes(message));
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Creates the production {@link GitReader}, backed by the `git` CLI and the file system. */
export function createGitReader(options: GitReaderOptions = {}): GitReader {
  const cwd = options.cwd ?? process.cwd();
  const runGit = options.runGit ?? createDefaultRunner(cwd);
  return {
    async getDiff(baseRef) {
      assertSafeRef(baseRef);
      const args = [
        "-c", "core.quotepath=false",
        "diff", "-U0", "--diff-filter=AM", "--no-renames", "--no-color", "--no-ext-diff",
        baseRef, "--",
      ];
      return await Promise.resolve(runGit(args));
    },
    async readFileAtRef(ref, filePath) {
      assertSafeRef(ref);
      try {
        return await Promise.resolve(runGit(["show", `${ref}:${filePath}`]));
      } catch (error) {
        if (isMissingPathError(error)) return null;
        throw error;
      }
    },
    async readWorkingFile(filePath) {
      try {
        return await readFile(path.resolve(cwd, filePath), "utf8");
      } catch (error) {
        if (isMissingFileError(error)) return null;
        throw error;
      }
    },
  };
}
