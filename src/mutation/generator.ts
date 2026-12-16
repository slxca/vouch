import { endLineOf, grammarForPath, parseSource, startLineOf, type SyntaxNode } from "../ast/parser.js";
import { classifyFile } from "../git/classifier.js";
import { overlapsAny } from "../guards/finding.js";
import {
  MUTANT_OPERATORS,
  type LineRange,
  type Mutant,
  type MutantOperator,
  type SupportedLanguage,
} from "../types/domain.js";
import { MUTATION_OPERATORS, type MutationEdit, type MutationOperatorFn } from "./operators.js";

/** A changed file to mutate: its head source and the lines the PR added. */
export interface MutationTarget {
  /** Repository-relative path, using forward slashes. */
  readonly path: string;
  /** Head (working tree) source text of the file. */
  readonly source: string;
  /** Added or modified lines (new-file numbering), e.g. `ParsedFileDiff.addedRanges`. */
  readonly addedRanges: readonly LineRange[];
}

/**
 * Subtrees that are never mutated: comments, string literals (including
 * template substitutions and f-string interpolations), imports, and type
 * positions (TS annotations, type declarations, `as` literal types, Python hints).
 */
const EXCLUDED_NODE_TYPES: ReadonlySet<string> = new Set([
  "comment",
  "string",
  "template_string",
  "concatenated_string",
  "regex",
  "import_statement",
  "import_from_statement",
  "future_import_statement",
  "type_annotation",
  "opting_type_annotation",
  "omitting_type_annotation",
  "asserts_annotation",
  "type_predicate_annotation",
  "type_alias_declaration",
  "interface_declaration",
  "ambient_declaration",
  "type_arguments",
  "type_parameters",
  "literal_type",
  "type",
]);

function languageOfPath(path: string): SupportedLanguage | null {
  const fileClass = classifyFile(path);
  if (fileClass === "ts-prod") return "typescript";
  return fileClass === "py-prod" ? "python" : null;
}

/** Collects edits in document order, skipping excluded subtrees. */
function collectEdits(
  node: SyntaxNode,
  language: SupportedLanguage,
  operators: readonly MutationOperatorFn[],
  edits: MutationEdit[],
): void {
  if (EXCLUDED_NODE_TYPES.has(node.type)) return;
  for (const operator of operators) edits.push(...operator(node, language));
  for (const child of node.children) collectEdits(child, language, operators, edits);
}

/** 1-based column computed from the string offset (tree-sitter columns count bytes). */
function columnAt(source: string, offset: number): number {
  const lineStart = offset === 0 ? 0 : source.lastIndexOf("\n", offset - 1) + 1;
  return offset - lineStart + 1;
}

function toMutant(target: MutationTarget, edit: MutationEdit): Mutant {
  const { node } = edit;
  const line = startLineOf(node);
  const column = columnAt(target.source, node.startIndex);
  return {
    id: `${target.path}:${String(line)}:${String(column)}:${edit.operator}`,
    operator: edit.operator,
    path: target.path,
    line,
    column,
    original: node.text,
    replacement: edit.replacement,
    startOffset: node.startIndex,
    endOffset: node.endIndex,
  };
}

/** Generates the mutants of one file, limited to nodes on added lines. */
export function generateFileMutants(
  target: MutationTarget,
  operators: readonly MutantOperator[] = MUTANT_OPERATORS,
): readonly Mutant[] {
  const language = languageOfPath(target.path);
  const grammar = grammarForPath(target.path);
  if (language === null || grammar === null || target.addedRanges.length === 0) return [];
  const edits: MutationEdit[] = [];
  const operatorFns = operators.map((name) => MUTATION_OPERATORS[name]);
  collectEdits(parseSource(target.source, grammar), language, operatorFns, edits);
  return edits
    .filter((edit) => overlapsAny(startLineOf(edit.node), endLineOf(edit.node), target.addedRanges))
    .map((edit) => toMutant(target, edit));
}

/**
 * Generates diff-scoped mutants for changed production files. Test files,
 * ignored files and unparseable files produce no mutants.
 *
 * @param targets - Changed files with their head source and added line ranges.
 * @param operators - Enabled operators (`mutation.operators` in `.vouch.yml`).
 */
export function generateMutants(
  targets: readonly MutationTarget[],
  operators: readonly MutantOperator[] = MUTANT_OPERATORS,
): readonly Mutant[] {
  return targets.flatMap((target) => generateFileMutants(target, operators));
}
