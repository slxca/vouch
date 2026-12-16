import type { FileClass } from "../types/domain.js";

const TYPESCRIPT_EXTENSIONS: ReadonlySet<string> = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts",
]);

/** Directories whose contents are never analysed (dependencies, build output, caches). */
const IGNORED_DIRECTORIES: ReadonlySet<string> = new Set([
  "node_modules", "dist", ".venv", "venv", "__pycache__", ".git", ".next", ".tox", "coverage",
]);

const TEST_DIRECTORY = "__tests__";
const TEST_STEM_SUFFIXES = [".test", ".spec"] as const;

/** Splits a path into segments, accepting `\` separators and ignoring `.` / empty segments. */
function toSegments(filePath: string): readonly string[] {
  return filePath.replaceAll("\\", "/").split("/").filter((s) => s !== "" && s !== ".");
}

/** Splits `foo.test.ts` into stem `foo.test` and extension `.ts`; dotfiles have no extension. */
function splitExtension(fileName: string): { readonly stem: string; readonly ext: string } {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) return { stem: fileName, ext: "" };
  return { stem: fileName.slice(0, dot), ext: fileName.slice(dot) };
}

/** True for directory names whose contents vouch never analyses (`node_modules`, `.git`, ...). */
export function isIgnoredDirectory(name: string): boolean {
  return IGNORED_DIRECTORIES.has(name);
}

function hasIgnoredDirectory(directories: readonly string[]): boolean {
  return directories.some(isIgnoredDirectory);
}

/** True for `foo.test` / `foo.spec` stems, but not for a file literally named `.test.ts`. */
function hasTestSuffix(stem: string): boolean {
  return TEST_STEM_SUFFIXES.some((suffix) => stem.endsWith(suffix) && stem.length > suffix.length);
}

function classifyTypeScript(stem: string, directories: readonly string[]): FileClass {
  // Type declarations and minified bundles are not hand-written code.
  if (stem.endsWith(".d") || stem.endsWith(".min")) return "ignored";
  const isTest = hasTestSuffix(stem) || directories.includes(TEST_DIRECTORY);
  return isTest ? "ts-test" : "ts-prod";
}

/** pytest collects `test_*.py` and `*_test.py`. */
function classifyPython(stem: string): FileClass {
  const isTest = stem.startsWith("test_") || stem.endsWith("_test");
  return isTest ? "py-test" : "py-prod";
}

/**
 * Classifies a repository path as test or production code per language, or
 * `"ignored"` for dependencies, build output, lockfiles and non-code files.
 */
export function classifyFile(filePath: string): FileClass {
  const segments = toSegments(filePath);
  const fileName = segments.at(-1);
  const directories = segments.slice(0, -1);
  if (fileName === undefined || hasIgnoredDirectory(directories)) return "ignored";
  const { stem, ext } = splitExtension(fileName);
  if (TYPESCRIPT_EXTENSIONS.has(ext)) return classifyTypeScript(stem, directories);
  if (ext === ".py") return classifyPython(stem);
  return "ignored";
}
