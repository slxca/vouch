import {
  ancestorsOf,
  callArguments,
  isLoggingCallee,
  statementsOf,
  stripQuotes,
} from "./node-utils.js";
import { endLineOf, parseSource, startLineOf, type Grammar, type SyntaxNode } from "./parser.js";
import { collectTsAssertions } from "./ts-assertions.js";
import { describeTestCall, type TestCallInfo } from "./ts-callees.js";
import type { ErrorHandler, TestCase } from "./types.js";

/** A grammar that parses TypeScript/JavaScript. */
export type TsGrammar = Exclude<Grammar, "python">;

interface Declaration {
  readonly call: SyntaxNode;
  readonly info: TestCallInfo;
}

function nameOf(call: SyntaxNode): string {
  const first = callArguments(call)[0];
  return first === undefined ? "" : stripQuotes(first.text);
}

function asDeclaration(call: SyntaxNode): Declaration | null {
  const info = describeTestCall(call);
  return info === null ? null : { call, info };
}

/** Enclosing `describe` blocks of a test, outermost first. */
function enclosingSuites(call: SyntaxNode): readonly Declaration[] {
  return ancestorsOf(call)
    .filter((node) => node.type === "call_expression")
    .map(asDeclaration)
    .filter((found): found is Declaration => found?.info.kind === "suite")
    .reverse();
}

function toTestCase(test: Declaration): TestCase {
  const suites = enclosingSuites(test.call);
  const all = [...suites, test];
  const found = collectTsAssertions(test.call);
  return {
    name: nameOf(test.call),
    suites: suites.map((suite) => nameOf(suite.call)),
    startLine: startLineOf(test.call),
    endLine: endLineOf(test.call),
    isSkipped: all.some((declaration) => declaration.info.isSkipped),
    isFocused: all.some((declaration) => declaration.info.isFocused),
    assertions: found.map((entry) => entry.assertion),
    hasErrorExpectation: found.some((entry) => entry.expectsError),
  };
}

/** Extracts every `it`/`test` block (including `xit`, `fit`, `.skip`, `.only`) from TS/JS source. */
export function extractTsTestCases(source: string, grammar: TsGrammar): readonly TestCase[] {
  return parseSource(source, grammar)
    .descendantsOfType("call_expression")
    .map(asDeclaration)
    .filter((found): found is Declaration => found?.info.kind === "test")
    .map(toTestCase);
}

function unwrapAwait(node: SyntaxNode | undefined): SyntaxNode | undefined {
  return node?.type === "await_expression" ? node.namedChildren[0] : node;
}

/** True for `console.error(e);` or `await logger.warn(e);`. */
function isLoggingStatement(statement: SyntaxNode): boolean {
  if (statement.type !== "expression_statement") return false;
  const expression = unwrapAwait(statement.namedChildren[0]);
  return expression?.type === "call_expression" && isLoggingCallee(expression.childForFieldName("function"));
}

function toErrorHandler(clause: SyntaxNode): ErrorHandler {
  const body = clause.childForFieldName("body");
  const statements = statementsOf(body);
  const commentCount = body?.descendantsOfType("comment").length ?? 0;
  return {
    startLine: startLineOf(clause),
    endLine: endLineOf(clause),
    isEmpty: statements.length === 0 && commentCount === 0,
    isCommentOnly: statements.length === 0 && commentCount > 0,
    isLoggingOnly: statements.length > 0 && statements.every(isLoggingStatement),
  };
}

/** Extracts every `catch` clause from TS/JS source. */
export function extractTsErrorHandlers(source: string, grammar: TsGrammar): readonly ErrorHandler[] {
  return parseSource(source, grammar).descendantsOfType("catch_clause").map(toErrorHandler);
}
