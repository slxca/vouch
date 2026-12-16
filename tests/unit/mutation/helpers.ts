import { generateFileMutants } from "../../../src/mutation/generator.js";
import type { LineRange, Mutant, MutantOperator } from "../../../src/types/domain.js";

/** Joins source lines with `\n`, so fixtures read like the code they model. */
export function code(...lines: readonly string[]): string {
  return lines.join("\n");
}

/** Treats every line of the file as added. */
export const WHOLE_FILE: readonly LineRange[] = [{ start: 1, end: 100_000 }];

/** Generates the mutants of one file. */
export function mutantsOf(
  path: string,
  source: string,
  options: { readonly added?: readonly LineRange[]; readonly operators?: readonly MutantOperator[] } = {},
): readonly Mutant[] {
  return generateFileMutants({ path, source, addedRanges: options.added ?? WHOLE_FILE }, options.operators);
}

/** Compact `original -> replacement` descriptions, in document order. */
export function describeMutants(mutants: readonly Mutant[]): readonly string[] {
  return mutants.map((mutant) => `${mutant.original} -> ${mutant.replacement}`);
}

/** Builds a mutant descriptor for executor tests. */
export function fakeMutant(path: string, original: string, replacement: string, startOffset = 0): Mutant {
  return {
    id: `${path}:1:${String(startOffset + 1)}:arithmetic_shift`,
    operator: "arithmetic_shift",
    path,
    line: 1,
    column: startOffset + 1,
    original,
    replacement,
    startOffset,
    endOffset: startOffset + original.length,
  };
}
