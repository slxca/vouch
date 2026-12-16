import type { SyntaxNode } from "../ast/parser.js";
import type { MutantOperator, SupportedLanguage } from "../types/domain.js";

/** A single mutation proposed by an operator: replace `node`'s text with `replacement`. */
export interface MutationEdit {
  readonly operator: MutantOperator;
  /** The node whose full source text is replaced. */
  readonly node: SyntaxNode;
  readonly replacement: string;
}

/** A pure function that proposes mutations for one syntax node (usually none). */
export type MutationOperatorFn = (node: SyntaxNode, language: SupportedLanguage) => readonly MutationEdit[];

/**
 * Parents whose anonymous children are real binary operators. Restricting
 * mutations to these keeps generics (`Array<T>`), JSX tags, arrow tokens and
 * Python's `is not` out of reach.
 */
const BINARY_PARENT_TYPES: ReadonlySet<string> = new Set([
  "binary_expression",
  "comparison_operator",
  "binary_operator",
]);

const COMPARISON_BOUNDARY_SWAPS: ReadonlyMap<string, string> = new Map([
  ["<", "<="], ["<=", "<"], [">", ">="], [">=", ">"],
]);

const EQUALITY_SWAPS: ReadonlyMap<string, string> = new Map([
  ["===", "!=="], ["!==", "==="], ["==", "!="], ["!=", "=="],
]);

const ARITHMETIC_SWAPS: ReadonlyMap<string, string> = new Map([
  ["+", "-"], ["-", "+"], ["*", "/"], ["/", "*"],
]);

const BOOLEAN_SWAPS: ReadonlyMap<string, string> = new Map([
  ["true", "false"], ["false", "true"], ["True", "False"], ["False", "True"],
]);

const BOOLEAN_NODE_TYPES: ReadonlySet<string> = new Set(["true", "false"]);
const STRING_NODE_TYPES: ReadonlySet<string> = new Set(["string", "template_string", "concatenated_string"]);
const CONDITIONAL_NODE_TYPES: ReadonlySet<string> = new Set(["if_statement", "elif_clause"]);

function isBinaryOperatorToken(node: SyntaxNode): boolean {
  return !node.isNamed && node.parent !== null && BINARY_PARENT_TYPES.has(node.parent.type);
}

/** Swaps a binary operator token using `swaps`, or proposes nothing. */
function swapOperatorToken(
  operator: MutantOperator,
  swaps: ReadonlyMap<string, string>,
  node: SyntaxNode,
): readonly MutationEdit[] {
  if (!isBinaryOperatorToken(node)) return [];
  const replacement = swaps.get(node.type);
  return replacement === undefined ? [] : [{ operator, node, replacement }];
}

function isPlusExpression(node: SyntaxNode): boolean {
  return BINARY_PARENT_TYPES.has(node.type) && node.childForFieldName("operator")?.type === "+";
}

/** A string literal, or a `+` chain / parenthesized expression containing one (`"a" + b`). */
function isStringValued(node: SyntaxNode): boolean {
  if (STRING_NODE_TYPES.has(node.type)) return true;
  if (node.type === "parenthesized_expression") return node.namedChildren.some(isStringValued);
  return isPlusExpression(node) && node.namedChildren.some(isStringValued);
}

/**
 * `+` with a string-valued operand is concatenation; turning it into `-` is
 * noise. Chains count too: in `"a" + b + c` the outer `+` joins strings.
 */
function isStringConcatenation(token: SyntaxNode): boolean {
  if (token.type !== "+" || token.parent === null) return false;
  return token.parent.namedChildren.some(isStringValued);
}

/** `comparison_boundary`: `<` ↔ `<=`, `>` ↔ `>=`. */
export const comparisonBoundary: MutationOperatorFn = (node) =>
  swapOperatorToken("comparison_boundary", COMPARISON_BOUNDARY_SWAPS, node);

/** `equality_flip`: `===` ↔ `!==`, `==` ↔ `!=`. */
export const equalityFlip: MutationOperatorFn = (node) =>
  swapOperatorToken("equality_flip", EQUALITY_SWAPS, node);

/** `arithmetic_shift`: `+` ↔ `-`, `*` ↔ `/`, skipping string concatenation. */
export const arithmeticShift: MutationOperatorFn = (node) => {
  if (isStringConcatenation(node)) return [];
  return swapOperatorToken("arithmetic_shift", ARITHMETIC_SWAPS, node);
};

/** `boolean_literal`: `true` ↔ `false` (TS/JS), `True` ↔ `False` (Python). */
export const booleanLiteral: MutationOperatorFn = (node) => {
  if (!node.isNamed || !BOOLEAN_NODE_TYPES.has(node.type)) return [];
  const replacement = BOOLEAN_SWAPS.get(node.text);
  return replacement === undefined ? [] : [{ operator: "boolean_literal", node, replacement }];
};

/** The expression inside a TS `(cond)` condition, skipping comments. */
function innerExpression(parenthesized: SyntaxNode): SyntaxNode | null {
  return parenthesized.namedChildren.find((child) => child.type !== "comment") ?? null;
}

/**
 * `logical_negation`: negates the condition of an `if` (and Python `elif`).
 * TS/JS wraps the expression inside the parentheses (`if (!(cond))`);
 * Python rewrites the condition to `not (cond)`.
 */
export const logicalNegation: MutationOperatorFn = (node, language) => {
  if (!CONDITIONAL_NODE_TYPES.has(node.type)) return [];
  const condition = node.childForFieldName("condition");
  if (condition === null) return [];
  if (language === "python") {
    return [{ operator: "logical_negation", node: condition, replacement: `not (${condition.text})` }];
  }
  const inner = innerExpression(condition);
  if (inner === null) return [];
  return [{ operator: "logical_negation", node: inner, replacement: `!(${inner.text})` }];
};

/** Every mutation operator, keyed by its canonical name. */
export const MUTATION_OPERATORS: Readonly<Record<MutantOperator, MutationOperatorFn>> = {
  comparison_boundary: comparisonBoundary,
  equality_flip: equalityFlip,
  logical_negation: logicalNegation,
  arithmetic_shift: arithmeticShift,
  boolean_literal: booleanLiteral,
};
