import { splitMemberChain } from "./node-utils.js";
import type { SyntaxNode } from "./parser.js";

/** What a Jest/Vitest/Mocha call such as `it.only(...)` or `xdescribe(...)` declares. */
export interface TestCallInfo {
  readonly kind: "test" | "suite";
  readonly isSkipped: boolean;
  readonly isFocused: boolean;
}

interface BaseInfo {
  readonly kind: "test" | "suite";
  readonly isSkipped?: boolean;
  readonly isFocused?: boolean;
}

/** Global test functions and what they declare on their own (before modifiers). */
const BASE_FUNCTIONS: Readonly<Record<string, BaseInfo>> = {
  it: { kind: "test" },
  test: { kind: "test" },
  xit: { kind: "test", isSkipped: true },
  xtest: { kind: "test", isSkipped: true },
  fit: { kind: "test", isFocused: true },
  describe: { kind: "suite" },
  suite: { kind: "suite" },
  xdescribe: { kind: "suite", isSkipped: true },
  fdescribe: { kind: "suite", isFocused: true },
};

const SKIP_MODIFIERS: ReadonlySet<string> = new Set(["skip", "todo"]);
const FOCUS_MODIFIER = "only";
/** `it.each(table)` returns the test function, which is then called with the name. */
const EACH_MODIFIER = "each";

/** Splits `it.concurrent.only` into base `it` and modifiers `concurrent`, `only`. */
function splitCallee(
  callee: SyntaxNode | null,
): { readonly base: string; readonly modifiers: readonly string[] } | null {
  const { root, properties } = splitMemberChain(callee);
  if (root?.type !== "identifier") return null;
  return { base: root.text, modifiers: properties };
}

/**
 * For `it.only.each(table)("name", fn)` the callee is itself a call: unwraps
 * it to `it.only.each`. The inner `it.only.each(table)` call is not a test,
 * because its argument is the data table, not the test name.
 */
function testCallee(call: SyntaxNode): SyntaxNode | null {
  const callee = call.childForFieldName("function");
  if (callee?.type !== "call_expression") return callee;
  const inner = callee.childForFieldName("function");
  return splitMemberChain(inner).properties.includes(EACH_MODIFIER) ? inner : null;
}

function isCurried(call: SyntaxNode): boolean {
  return call.childForFieldName("function")?.type === "call_expression";
}

/**
 * Describes a call expression as a test or suite declaration, or returns
 * `null` when the call is something else.
 */
export function describeTestCall(call: SyntaxNode): TestCallInfo | null {
  const parts = splitCallee(testCallee(call));
  if (parts === null || parts.modifiers.includes(EACH_MODIFIER) !== isCurried(call)) return null;
  const base = BASE_FUNCTIONS[parts.base];
  if (base === undefined) return null;
  return {
    kind: base.kind,
    isSkipped: base.isSkipped === true || parts.modifiers.some((m) => SKIP_MODIFIERS.has(m)),
    isFocused: base.isFocused === true || parts.modifiers.includes(FOCUS_MODIFIER),
  };
}
