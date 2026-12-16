import { ancestorsOf, fieldText, isLoggingCallee, statementsOf } from "./node-utils.js";
import { endLineOf, parseSource, startLineOf, type SyntaxNode } from "./parser.js";
import { collectPyAssertions } from "./py-assertions.js";
import type { ErrorHandler, TestCase } from "./types.js";

/** pytest collects functions whose name starts with `test`. */
const TEST_FUNCTION_PREFIX = "test";
/** `@pytest.mark.skip`, `@pytest.mark.skipif(...)`, `@unittest.skip(...)`, `@skipIf(...)`, ... */
const SKIP_DECORATOR = /^(?:(?:pytest\.)?mark\.skip(?:if)?|(?:unittest\.)?skip(?:If|Unless)?)$/;

function nameOf(definition: SyntaxNode): string {
  return definition.childForFieldName("name")?.text ?? "";
}

/** The `decorated_definition` wrapping a function/class, or the definition itself. */
function outerNodeOf(definition: SyntaxNode): SyntaxNode {
  const parent = definition.parent;
  return parent?.type === "decorated_definition" ? parent : definition;
}

/** The decorator's target without arguments: `@pytest.mark.skip(reason=...)` → `pytest.mark.skip`. */
function decoratorTarget(decorator: SyntaxNode): string {
  const expression = decorator.namedChildren.find((child) => child.type !== "comment");
  if (expression === undefined) return "";
  return expression.type === "call" ? fieldText(expression, "function") : expression.text;
}

function hasSkipDecorator(definition: SyntaxNode): boolean {
  return outerNodeOf(definition)
    .namedChildren.filter((child) => child.type === "decorator")
    .some((decorator) => SKIP_DECORATOR.test(decoratorTarget(decorator)));
}

function isTestFunction(definition: SyntaxNode): boolean {
  return nameOf(definition).startsWith(TEST_FUNCTION_PREFIX);
}

function toTestCase(definition: SyntaxNode): TestCase {
  const classes = ancestorsOf(definition)
    .filter((node) => node.type === "class_definition")
    .reverse();
  const outer = outerNodeOf(definition);
  const found = collectPyAssertions(definition);
  return {
    name: nameOf(definition),
    suites: classes.map(nameOf),
    startLine: startLineOf(outer),
    endLine: endLineOf(outer),
    isSkipped: [...classes, definition].some(hasSkipDecorator),
    isFocused: false,
    assertions: found.map((entry) => entry.assertion),
    hasErrorExpectation: found.some((entry) => entry.expectsError),
  };
}

/** Extracts every `def test*` function (top-level or in a class) from Python source. */
export function extractPyTestCases(source: string): readonly TestCase[] {
  return parseSource(source, "python")
    .descendantsOfType("function_definition")
    .filter(isTestFunction)
    .map(toTestCase);
}

/** `pass` and `...` are placeholders, not real statements. */
function isPlaceholder(statement: SyntaxNode): boolean {
  if (statement.type === "pass_statement") return true;
  const only = statement.namedChildren;
  return statement.type === "expression_statement" && only.length === 1 && only[0]?.type === "ellipsis";
}

function isLoggingStatement(statement: SyntaxNode): boolean {
  const expression = statement.namedChildren[0];
  if (statement.type !== "expression_statement" || expression?.type !== "call") return false;
  return isLoggingCallee(expression.childForFieldName("function"));
}

function toErrorHandler(clause: SyntaxNode): ErrorHandler {
  const block = clause.namedChildren.find((child) => child.type === "block") ?? null;
  const statements = statementsOf(block).filter((statement) => !isPlaceholder(statement));
  // Comments may sit directly in the except clause (before its block), not just inside it.
  const commentCount = clause.descendantsOfType("comment").length;
  return {
    startLine: startLineOf(clause),
    endLine: endLineOf(clause),
    isEmpty: statements.length === 0 && commentCount === 0,
    isCommentOnly: statements.length === 0 && commentCount > 0,
    isLoggingOnly: statements.length > 0 && statements.every(isLoggingStatement),
  };
}

/** Extracts every `except` / `except*` clause from Python source. */
export function extractPyErrorHandlers(source: string): readonly ErrorHandler[] {
  return parseSource(source, "python").descendantsOfType("except_clause").map(toErrorHandler);
}
