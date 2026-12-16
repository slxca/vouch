import { SURVIVING_MUTANT_RULE_ID, type Finding, type GateResult, type MutantResult } from "../types/domain.js";
import { killRateOf, mutationStats } from "./mutation-stats.js";

function survivorFinding({ mutant }: MutantResult): Finding {
  return {
    ruleId: SURVIVING_MUTANT_RULE_ID,
    severity: "error",
    message: `Mutant survived (${mutant.operator}): \`${mutant.original}\` → \`${mutant.replacement}\` was not caught by any test.`,
    path: mutant.path,
    line: mutant.line,
    column: mutant.column,
  };
}

/**
 * Combines static findings and mutation results into the final verdict.
 * Surviving mutants are reported as VCH006 findings only when the kill rate is
 * below `minKillRate`; otherwise they stay within the allowed budget.
 */
export function buildGateResult(
  staticFindings: readonly Finding[],
  mutantResults: readonly MutantResult[],
  minKillRate: number,
): GateResult {
  const killRate = killRateOf(mutationStats(mutantResults));
  const belowThreshold = killRate !== null && killRate < minKillRate;
  const survivors = belowThreshold ? mutantResults.filter((r) => r.status === "survived").map(survivorFinding) : [];
  const findings = [...staticFindings, ...survivors];
  const passed = !belowThreshold && !findings.some((finding) => finding.severity === "error");
  return { passed, findings, mutantResults, killRate };
}
