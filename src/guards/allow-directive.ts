import type { Finding, SupportedLanguage } from "../types/domain.js";

/** `// vouch-allow: <reason>` in TS/JS, `# vouch-allow: <reason>` in Python. */
const DIRECTIVE_PATTERNS: Readonly<Record<SupportedLanguage, RegExp>> = {
  typescript: /\/\/\s*vouch-allow:(.*)$/,
  python: /#\s*vouch-allow:(.*)$/,
};

/** Returns the trimmed reason of a `vouch-allow` comment on a line, or `null` if there is none. */
export function findAllowReason(line: string, language: SupportedLanguage): string | null {
  const reason = DIRECTIVE_PATTERNS[language].exec(line)?.[1]?.trim() ?? "";
  return reason === "" ? null : reason;
}

/**
 * Marks a finding as `suppressed` when its line, or the line right above it,
 * carries a `vouch-allow` comment with a non-empty reason.
 *
 * @param sourceLines - The lines of the file the finding points into (head version).
 */
export function applyAllowDirective(
  finding: Finding,
  sourceLines: readonly string[],
  language: SupportedLanguage,
): Finding {
  const candidates = [sourceLines[finding.line - 1], sourceLines[finding.line - 2]];
  for (const line of candidates) {
    const reason = line === undefined ? null : findAllowReason(line, language);
    if (reason !== null) return { ...finding, severity: "suppressed", suppressionReason: reason };
  }
  return finding;
}

/** Applies {@link applyAllowDirective} to every finding of one file. */
export function applyAllowDirectives(
  findings: readonly Finding[],
  source: string,
  language: SupportedLanguage,
): readonly Finding[] {
  const sourceLines = source.split(/\r?\n/);
  return findings.map((finding) => applyAllowDirective(finding, sourceLines, language));
}
