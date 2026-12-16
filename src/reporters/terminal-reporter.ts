import { mutationStats } from "../check/mutation-stats.js";
import { RULE_IDS, type Finding, type GateResult, type RuleId } from "../types/domain.js";
import { RULE_METADATA } from "./rule-metadata.js";

function location(finding: Finding): string {
  return `${finding.path}:${String(finding.line)}`;
}

function ruleSection(ruleId: RuleId, findings: readonly Finding[]): readonly string[] {
  if (findings.length === 0) return [];
  const title = `${ruleId} ${RULE_METADATA[ruleId].name} (${String(findings.length)})`;
  return ["", title, ...findings.map((f) => `  ${location(f)}  ${f.message}`)];
}

function suppressedSection(suppressed: readonly Finding[]): readonly string[] {
  if (suppressed.length === 0) return [];
  const lines = suppressed.map(
    (f) => `  ${f.ruleId} ${location(f)}  allowed: ${f.suppressionReason ?? "(no reason)"}`,
  );
  return ["", `Suppressed by vouch-allow (${String(suppressed.length)})`, ...lines];
}

function percent(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

/** The diff-scoped mutation summary line, e.g. `Mutation kill rate: 8/10 (80.0%, required 80.0%)`. */
export function formatMutationLine(result: GateResult, minKillRate: number): string {
  const { killed, evaluated } = mutationStats(result.mutantResults);
  const rate = result.killRate;
  if (rate === null) return "Mutation kill rate: n/a (no mutants evaluated)";
  const counts = `${String(killed)}/${String(evaluated)}`;
  return `Mutation kill rate: ${counts} (${percent(rate)}, required ${percent(minKillRate)})`;
}

/**
 * Formats a plain-text summary: findings grouped by rule, suppressed findings
 * with their reasons, and the diff-scoped mutation kill rate.
 */
export function formatTerminalReport(result: GateResult, minKillRate: number): string {
  const errors = result.findings.filter((f) => f.severity === "error");
  const suppressed = result.findings.filter((f) => f.severity === "suppressed");
  const verdict = result.passed ? "PASSED" : "FAILED";
  const counts = `${String(errors.length)} finding(s), ${String(suppressed.length)} suppressed`;
  const sections = RULE_IDS.flatMap((id) => ruleSection(id, errors.filter((f) => f.ruleId === id)));
  const lines = [
    `vouch: ${verdict} (${counts})`,
    ...sections,
    ...suppressedSection(suppressed),
    "",
    formatMutationLine(result, minKillRate),
  ];
  return `${lines.join("\n")}\n`;
}
