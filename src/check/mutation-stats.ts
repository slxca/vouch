import { isKilled } from "../mutation/mutant-task.js";
import type { MutantResult } from "../types/domain.js";

/** Counts of a mutation run. Mutants that errored are not evaluated. */
export interface MutationStats {
  readonly killed: number;
  readonly survived: number;
  /** Mutants that produced a verdict: killed + survived. */
  readonly evaluated: number;
}

/** Counts killed, survived and evaluated mutants. Timeouts count as killed. */
export function mutationStats(results: readonly MutantResult[]): MutationStats {
  const killed = results.filter((r) => isKilled(r.status)).length;
  const survived = results.filter((r) => r.status === "survived").length;
  return { killed, survived, evaluated: killed + survived };
}

/** `killed / evaluated`, or `null` when nothing was evaluated. */
export function killRateOf(stats: MutationStats): number | null {
  return stats.evaluated === 0 ? null : stats.killed / stats.evaluated;
}
