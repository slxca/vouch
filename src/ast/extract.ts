import { grammarForPath } from "./parser.js";
import { extractPyErrorHandlers, extractPyTestCases } from "./py-queries.js";
import { extractTsErrorHandlers, extractTsTestCases } from "./ts-queries.js";
import type { ErrorHandler, TestCase } from "./types.js";

/** Extracts the test cases of a file, choosing the grammar from its path. Unknown files yield none. */
export function extractTestCases(source: string, filePath: string): readonly TestCase[] {
  const grammar = grammarForPath(filePath);
  if (grammar === null) return [];
  return grammar === "python" ? extractPyTestCases(source) : extractTsTestCases(source, grammar);
}

/** Extracts the `catch`/`except` blocks of a file, choosing the grammar from its path. */
export function extractErrorHandlers(source: string, filePath: string): readonly ErrorHandler[] {
  const grammar = grammarForPath(filePath);
  if (grammar === null) return [];
  return grammar === "python"
    ? extractPyErrorHandlers(source)
    : extractTsErrorHandlers(source, grammar);
}
