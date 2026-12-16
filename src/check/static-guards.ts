import { extractErrorHandlers, extractTestCases } from "../ast/extract.js";
import type { VouchConfig } from "../config/schema.js";
import type { GitReader } from "../git/file-reader.js";
import type { ParsedFileDiff } from "../git/diff-parser.js";
import { applyAllowDirectives } from "../guards/allow-directive.js";
import { detectErrorMasking } from "../guards/error-masking.js";
import { isTestFile } from "../guards/finding.js";
import { detectTampering } from "../guards/tampering-guard.js";
import { detectTestSmells } from "../guards/test-smells.js";
import { GUARD_NAMES, GUARD_RULE_IDS, type Finding, type SupportedLanguage } from "../types/domain.js";
import { languageOfPath } from "./languages.js";

/** Inputs of {@link collectStaticFindings}. */
export interface StaticGuardsInput {
  readonly diffs: readonly ParsedFileDiff[];
  readonly git: GitReader;
  readonly baseRef: string;
  readonly config: VouchConfig;
}

interface FileContext {
  readonly diff: ParsedFileDiff;
  readonly language: SupportedLanguage;
  readonly source: string;
}

function enabledRuleIds(config: VouchConfig): ReadonlySet<string> {
  return new Set(GUARD_NAMES.filter((name) => config.guards[name]).map((name) => GUARD_RULE_IDS[name]));
}

async function testFileFindings(input: StaticGuardsInput, file: FileContext): Promise<readonly Finding[]> {
  const { filePath: path, addedRanges } = file.diff;
  const baseSource = await input.git.readFileAtRef(input.baseRef, path);
  const headTests = extractTestCases(file.source, path);
  const tampering = detectTampering({
    path,
    language: file.language,
    baseTests: baseSource === null ? [] : extractTestCases(baseSource, path),
    headTests,
  });
  return [...tampering, ...detectTestSmells(path, headTests, addedRanges)];
}

async function fileFindings(input: StaticGuardsInput, file: FileContext): Promise<readonly Finding[]> {
  const { filePath, addedRanges } = file.diff;
  const handlers = detectErrorMasking(filePath, extractErrorHandlers(file.source, filePath), addedRanges);
  const tests = isTestFile(filePath) ? await testFileFindings(input, file) : [];
  return applyAllowDirectives([...handlers, ...tests], file.source, file.language);
}

async function analyzeDiff(input: StaticGuardsInput, diff: ParsedFileDiff): Promise<readonly Finding[]> {
  const language = languageOfPath(diff.filePath);
  if (language === null || !input.config.languages.includes(language)) return [];
  const source = await input.git.readWorkingFile(diff.filePath);
  if (source === null) return [];
  return fileFindings(input, { diff, language, source });
}

/**
 * Runs the enabled static guards (VCH001–VCH005) over every changed file and
 * applies `vouch-allow` suppressions.
 */
export async function collectStaticFindings(input: StaticGuardsInput): Promise<readonly Finding[]> {
  const enabled = enabledRuleIds(input.config);
  const perFile = await Promise.all(input.diffs.map((diff) => analyzeDiff(input, diff)));
  return perFile.flat().filter((finding) => enabled.has(finding.ruleId));
}
