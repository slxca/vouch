/**
 * Core domain types shared across vouch.
 *
 * The `as const` arrays below are the single source of truth for every
 * canonical name (languages, guards, rule IDs, mutation operators). Types
 * are derived from them so runtime validation and compile-time checks
 * can never drift apart.
 */

/** Languages vouch can analyse. `typescript` also covers JavaScript files. */
export const SUPPORTED_LANGUAGES = ["typescript", "python"] as const;

/** A language vouch can analyse. */
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/** SARIF rule IDs emitted by vouch. */
export const RULE_IDS = [
  "VCH001",
  "VCH002",
  "VCH003",
  "VCH004",
  "VCH005",
  "VCH006",
] as const;

/** A SARIF rule ID emitted by vouch. */
export type RuleId = (typeof RULE_IDS)[number];

/** Names of the static guards, as used in the `guards` section of `.vouch.yml`. */
export const GUARD_NAMES = [
  "test_tampering",
  "error_masking",
  "oracle_less_tests",
  "tautological_assertions",
  "mock_only_tests",
] as const;

/** The name of a static guard. */
export type GuardName = (typeof GUARD_NAMES)[number];

/** Maps each static guard to the rule ID it reports under. */
export const GUARD_RULE_IDS: Readonly<Record<GuardName, RuleId>> = {
  test_tampering: "VCH001",
  error_masking: "VCH002",
  oracle_less_tests: "VCH003",
  tautological_assertions: "VCH004",
  mock_only_tests: "VCH005",
};

/** Rule ID reported for mutants that survived the test suite. */
export const SURVIVING_MUTANT_RULE_ID: RuleId = "VCH006";

/** Mutation operators vouch can apply to changed lines. */
export const MUTANT_OPERATORS = [
  "comparison_boundary",
  "equality_flip",
  "logical_negation",
  "arithmetic_shift",
  "boolean_literal",
] as const;

/** A mutation operator. */
export type MutantOperator = (typeof MUTANT_OPERATORS)[number];

/** How vouch treats a changed file: test or production code per language, or skipped. */
export const FILE_CLASSES = [
  "ts-test",
  "ts-prod",
  "py-test",
  "py-prod",
  "ignored",
] as const;

/** The classification of a changed file. */
export type FileClass = (typeof FILE_CLASSES)[number];

/** An inclusive range of 1-based line numbers. */
export interface LineRange {
  readonly start: number;
  readonly end: number;
}

/** The changed lines of a single file in the PR diff. */
export interface FileDiff {
  /** Repository-relative path, using forward slashes. */
  readonly path: string;
  readonly language: SupportedLanguage;
  /** Lines added or modified relative to the base ref (new-file numbering). */
  readonly changedRanges: readonly LineRange[];
}

/**
 * `error` fails the gate; `suppressed` was silenced by a
 * `vouch-allow: <reason>` comment and is reported for transparency only.
 */
export type FindingSeverity = "error" | "suppressed";

/** A single problem reported by a guard or by mutation testing. */
export interface Finding {
  readonly ruleId: RuleId;
  readonly severity: FindingSeverity;
  readonly message: string;
  readonly path: string;
  /** 1-based line number. */
  readonly line: number;
  /** 1-based column number, when known. */
  readonly column?: number;
  /** The reason given in the `vouch-allow` comment, for suppressed findings. */
  readonly suppressionReason?: string;
}

/** A single source-code mutation applied to a changed line. */
export interface Mutant {
  /** Stable identifier, unique within one `vouch check` run. */
  readonly id: string;
  readonly operator: MutantOperator;
  readonly path: string;
  /** 1-based line number. */
  readonly line: number;
  /** 1-based column number. */
  readonly column: number;
  /** Source text before mutation. */
  readonly original: string;
  /** Source text after mutation. */
  readonly replacement: string;
  /**
   * Offset of the first replaced character in the file's source string
   * (UTF-16 code units, as used by `String.prototype.slice`).
   */
  readonly startOffset: number;
  /** Offset just past the last replaced character (exclusive). */
  readonly endOffset: number;
}

/** Outcome of running the test suite against one mutant. */
export type MutantStatus = "killed" | "survived" | "timeout" | "error";

/** The result of testing a single mutant. */
export interface MutantResult {
  readonly mutant: Mutant;
  readonly status: MutantStatus;
  readonly durationMs: number;
}

/** The final verdict of a `vouch check` run. */
export interface GateResult {
  /** True when there are no `error` findings and the kill rate meets the threshold. */
  readonly passed: boolean;
  readonly findings: readonly Finding[];
  readonly mutantResults: readonly MutantResult[];
  /** Killed / tested mutants, or `null` when no mutants were tested. */
  readonly killRate: number | null;
}
