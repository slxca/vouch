import { killRateOf, mutationStats } from "../check/mutation-stats.js";
import type { GateResult } from "../types/domain.js";

/** Machine-readable report for `vouch check --json`. */
export function formatJsonReport(result: GateResult): string {
  const mutation = mutationStats(result.mutantResults);
  const report = {
    passed: result.passed,
    killRate: killRateOf(mutation),
    mutation,
    findings: result.findings,
  };
  return `${JSON.stringify(report, null, 2)}\n`;
}
