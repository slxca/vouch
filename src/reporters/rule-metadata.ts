import type { RuleId } from "../types/domain.js";

/** Human-readable description of one vouch rule. */
export interface RuleMetadata {
  /** Short title, e.g. "Test tampering". */
  readonly name: string;
  readonly description: string;
  /** Advice on how to resolve a finding. */
  readonly help: string;
}

/** Display metadata for every rule ID, shared by all reporters. */
export const RULE_METADATA: Readonly<Record<RuleId, RuleMetadata>> = {
  VCH001: {
    name: "Test tampering",
    description: "A test was weakened: fewer or weaker assertions, or newly skipped or focused.",
    help: "Restore the assertions, or add `vouch-allow: <reason>` if the change is intentional.",
  },
  VCH002: {
    name: "Error masking",
    description: "An error handler swallows the error (empty, comment-only or logging-only).",
    help: "Rethrow, return or otherwise handle the error, or add `vouch-allow: <reason>`.",
  },
  VCH003: {
    name: "Oracle-less test",
    description: "A test has no assertions and expects no error, so it can never fail.",
    help: "Assert on the result of the code under test.",
  },
  VCH004: {
    name: "Tautological assertion",
    description: "An assertion can never fail.",
    help: "Compare against an independent expected value.",
  },
  VCH005: {
    name: "Mock-only test",
    description: "A test only verifies mock calls, never a returned value or resulting state.",
    help: "Also assert on the output or state produced by the code under test.",
  },
  VCH006: {
    name: "Surviving mutant",
    description: "A mutation of changed code was not detected by the related tests.",
    help: "Add or strengthen a test so it fails when this code is mutated.",
  },
};
