import { extractErrorHandlers, extractTestCases } from "../../../src/ast/extract.js";
import { detectErrorMasking } from "../../../src/guards/error-masking.js";
import { detectTampering } from "../../../src/guards/tampering-guard.js";
import { detectTestSmells } from "../../../src/guards/test-smells.js";
import type { Finding, LineRange, SupportedLanguage } from "../../../src/types/domain.js";

/** Joins source lines with `\n`, so fixtures read like the code they model. */
export function code(...lines: readonly string[]): string {
  return lines.join("\n");
}

/** Treats every line of the head file as added. */
export const WHOLE_FILE: readonly LineRange[] = [{ start: 1, end: 100_000 }];

export const TS_TEST_PATH = "src/math.test.ts";
export const PY_TEST_PATH = "tests/test_math.py";

function languageOf(path: string): SupportedLanguage {
  return path.endsWith(".py") ? "python" : "typescript";
}

/** Runs VCH001 on the base and head source of one test file. */
export function tamperingFindings(path: string, base: string, head: string): readonly Finding[] {
  return detectTampering({
    path,
    language: languageOf(path),
    baseTests: extractTestCases(base, path),
    headTests: extractTestCases(head, path),
  });
}

/** Runs VCH002 on the head source of one file. */
export function maskingFindings(
  path: string,
  head: string,
  added: readonly LineRange[] = WHOLE_FILE,
): readonly Finding[] {
  return detectErrorMasking(path, extractErrorHandlers(head, path), added);
}

/** Runs VCH003–VCH005 on the head source of one test file. */
export function smellFindings(
  path: string,
  head: string,
  added: readonly LineRange[] = WHOLE_FILE,
): readonly Finding[] {
  return detectTestSmells(path, extractTestCases(head, path), added);
}

/** The rule IDs of a list of findings, for compact assertions. */
export function ruleIds(findings: readonly Finding[]): readonly string[] {
  return findings.map((finding) => finding.ruleId);
}
