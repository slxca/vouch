import { argumentAt, fieldText, isSameExpression, stripQuotes } from "./node-utils.js";
import { startLineOf, type SyntaxNode } from "./parser.js";
import type { Assertion } from "./types.js";

/** An assertion plus whether it expects an exception to be raised. */
export interface PyAssertion {
  readonly assertion: Assertion;
  readonly expectsError: boolean;
}

interface Classification {
  readonly matcher: string;
  readonly isTautological: boolean;
}

/** `unittest.mock` assertion methods, e.g. `m.assert_called_once_with(...)`. */
const MOCK_ASSERTION = /^assert_(?:called|not_called|any_call|has_calls|awaited|not_awaited|any_await|has_awaits)/;
/** `unittest.TestCase` methods (`self.assertEqual`) and helpers such as `assert_frame_equal`. */
const ASSERTION_METHOD = /^assert(?:[A-Z]|_)/;
const RAISES = "pytest.raises";
/** `pytest.raises` may also be imported directly: `from pytest import raises`. */
const RAISES_CALLEES: ReadonlySet<string> = new Set([RAISES, "raises"]);
const ERROR_MATCHERS: ReadonlySet<string> = new Set([RAISES, "assertRaises", "assertRaisesRegex"]);
/** Operators that always hold when both sides are the same expression. */
const REFLEXIVE_OPERATORS: ReadonlySet<string> = new Set(["==", "is", ">=", "<="]);
/** `unittest` methods that always pass when both arguments are the same expression. */
const REFLEXIVE_METHODS: ReadonlySet<string> = new Set(["assertEqual", "assertEquals", "assertIs"]);

/** True for conditions that are truthy no matter what: `True`, `1`, `"x"` or a non-empty tuple. */
function isAlwaysTruthy(node: SyntaxNode): boolean {
  const checks: Readonly<Record<string, () => boolean>> = {
    true: () => true,
    integer: () => Number(node.text) !== 0,
    float: () => Number(node.text) !== 0,
    string: () => stripQuotes(node.text) !== "",
    tuple: () => node.namedChildCount > 0,
  };
  return checks[node.type]?.() ?? false;
}

/** The operator token of a comparison, e.g. `==`, `in` or `is not`. */
function operatorOf(comparison: SyntaxNode): string {
  return comparison.children.find((child) => !child.isNamed)?.text ?? "";
}

function namedChildAt(node: SyntaxNode, index: number): SyntaxNode | null {
  return node.namedChildren[index] ?? null;
}

function classifyComparison(node: SyntaxNode): Classification {
  const operator = operatorOf(node);
  const left = namedChildAt(node, 0);
  const right = namedChildAt(node, 1);
  if (operator === "is not" && right?.type === "none") {
    return { matcher: "is not None", isTautological: false };
  }
  const reflexive = REFLEXIVE_OPERATORS.has(operator) && isSameExpression(left, right);
  return { matcher: operator, isTautological: reflexive };
}

/** Classifies the condition of an `assert` statement. */
function classifyCondition(condition: SyntaxNode): Classification {
  if (condition.type === "comparison_operator") return classifyComparison(condition);
  if (condition.type === "not_operator") return { matcher: "falsy", isTautological: false };
  const callee = condition.childForFieldName("function")?.text;
  if (condition.type === "call" && callee === "isinstance") {
    return { matcher: "isinstance", isTautological: false };
  }
  return { matcher: "truthy", isTautological: isAlwaysTruthy(condition) };
}

function fromAssertStatement(statement: SyntaxNode): PyAssertion | null {
  const condition = statement.namedChildren.find((child) => child.type !== "comment");
  if (condition === undefined) return null;
  const { matcher, isTautological } = classifyCondition(condition);
  const assertion: Assertion = {
    line: startLineOf(statement),
    matcher,
    isNegated: false,
    isMock: false,
    isTautological,
  };
  return { assertion, expectsError: false };
}

function calleeName(callee: SyntaxNode): string {
  if (RAISES_CALLEES.has(callee.text)) return RAISES;
  return callee.type === "attribute" ? fieldText(callee, "attribute") : callee.text;
}

/** The assertion name of a call: `pytest.raises`, `assertEqual`, `assert_called_once`, ... */
function assertionNameOf(call: SyntaxNode): string | null {
  const callee = call.childForFieldName("function");
  if (callee === null) return null;
  const name = calleeName(callee);
  return name === RAISES || ASSERTION_METHOD.test(name) ? name : null;
}

function isReflexiveCall(name: string, call: SyntaxNode): boolean {
  const first = argumentAt(call, 0);
  if (name === "assertTrue") return first !== null && isAlwaysTruthy(first);
  return REFLEXIVE_METHODS.has(name) && isSameExpression(first, argumentAt(call, 1));
}

function fromAssertionCall(call: SyntaxNode): PyAssertion | null {
  const name = assertionNameOf(call);
  if (name === null) return null;
  const assertion: Assertion = {
    line: startLineOf(call),
    matcher: name,
    isNegated: false,
    isMock: MOCK_ASSERTION.test(name),
    isTautological: isReflexiveCall(name, call),
  };
  return { assertion, expectsError: ERROR_MATCHERS.has(name) };
}

/**
 * Collects every assertion below a node, in source order: `assert` statements,
 * `pytest.raises`, `unittest` assertion methods and `unittest.mock` assertions.
 */
export function collectPyAssertions(root: SyntaxNode): readonly PyAssertion[] {
  return root
    .descendantsOfType(["assert_statement", "call"])
    .map((node) => (node.type === "call" ? fromAssertionCall(node) : fromAssertStatement(node)))
    .filter((found): found is PyAssertion => found !== null);
}
