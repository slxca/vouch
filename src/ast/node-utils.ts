import type { SyntaxNode } from "./parser.js";

/** Node types that call code; expressions containing them may differ on each evaluation. */
const CALL_NODE_TYPES = ["call_expression", "new_expression", "await_expression", "call"];

/** Object names whose methods are treated as logging, e.g. `console.log` or `self.logger.warning`. */
const LOGGER_NAMES: ReadonlySet<string> = new Set([
  "console", "logger", "log", "logging", "traceback",
]);

/** Free functions treated as logging. */
const LOGGING_FUNCTIONS: ReadonlySet<string> = new Set(["print"]);

/** The named argument nodes of a call, without punctuation and comments. */
export function callArguments(call: SyntaxNode): readonly SyntaxNode[] {
  const args = call.childForFieldName("arguments");
  if (args === null) return [];
  return args.namedChildren.filter((child) => child.type !== "comment");
}

/** The argument at `index` of a call, or `null` when there is none. */
export function argumentAt(call: SyntaxNode, index: number): SyntaxNode | null {
  return callArguments(call)[index] ?? null;
}

/** The text of a node's field, or `""` when the field is missing. */
export function fieldText(node: SyntaxNode, field: string): string {
  return node.childForFieldName(field)?.text ?? "";
}

/** A member chain such as `expect(x).not.toBe` split into its root and property names. */
export interface MemberChain {
  /** The innermost object, e.g. the `expect(x)` call or the `it` identifier. */
  readonly root: SyntaxNode | null;
  /** Property names from the root outwards, e.g. `not`, `toBe`. */
  readonly properties: readonly string[];
}

/** Splits a (possibly nested) TS/JS `member_expression` into its root and properties. */
export function splitMemberChain(node: SyntaxNode | null): MemberChain {
  const properties: string[] = [];
  let current = node;
  while (current?.type === "member_expression") {
    properties.unshift(fieldText(current, "property"));
    current = current.childForFieldName("object");
  }
  return { root: current, properties };
}

/** Removes the surrounding quotes or backticks of a string literal. */
export function stripQuotes(text: string): string {
  const match = /^(?:[rbuf]{0,2})(["'`]{1,3})([\s\S]*)\1$/i.exec(text);
  return match?.[2] ?? text;
}

function hasCall(node: SyntaxNode): boolean {
  return node.descendantsOfType(CALL_NODE_TYPES).length > 0;
}

function normalized(node: SyntaxNode): string {
  return node.text.replaceAll(/\s+/g, "");
}

/**
 * True when two expressions are textually identical and free of calls, so
 * comparing them can never fail. Calls are excluded because `f() === f()`
 * legitimately checks determinism.
 */
export function isSameExpression(left: SyntaxNode | null, right: SyntaxNode | null): boolean {
  if (left === null || right === null) return false;
  if (hasCall(left) || hasCall(right)) return false;
  return normalized(left) === normalized(right);
}

/** The last segment of a dotted name: `this.logger` → `logger`. */
function lastSegment(text: string): string {
  return text.split(".").at(-1) ?? text;
}

/**
 * True when a callee expression is a logging function, e.g. `console.error`,
 * `this.logger.warn`, `logging.exception` or `print`.
 */
export function isLoggingCallee(callee: SyntaxNode | null): boolean {
  if (callee === null) return false;
  if (callee.type === "identifier") return LOGGING_FUNCTIONS.has(callee.text);
  const object = callee.childForFieldName("object");
  if (object === null) return false;
  return LOGGER_NAMES.has(lastSegment(object.text).toLowerCase());
}

/** The child statements of a block, ignoring comments. */
export function statementsOf(block: SyntaxNode | null): readonly SyntaxNode[] {
  if (block === null) return [];
  return block.namedChildren.filter((child) => child.type !== "comment");
}

/** Walks up the tree and returns every ancestor of a node, nearest first. */
export function ancestorsOf(node: SyntaxNode): readonly SyntaxNode[] {
  const ancestors: SyntaxNode[] = [];
  for (let current = node.parent; current !== null; current = current.parent) {
    ancestors.push(current);
  }
  return ancestors;
}
