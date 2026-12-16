import { argumentAt, isSameExpression, splitMemberChain } from "./node-utils.js";
import { startLineOf, type SyntaxNode } from "./parser.js";
import type { Assertion } from "./types.js";

/** A parsed `expect(actual).<modifiers>.<matcher>(expected)` chain. */
interface ExpectChain {
  readonly matcher: string;
  /** Properties between `expect(...)` and the matcher, e.g. `not`, `rejects`. */
  readonly modifiers: readonly string[];
  readonly actual: SyntaxNode | null;
  readonly expected: SyntaxNode | null;
}

/** An assertion plus whether it expects an error to be thrown. */
export interface TsAssertion {
  readonly assertion: Assertion;
  readonly expectsError: boolean;
}

const EQUALITY_MATCHERS: ReadonlySet<string> = new Set(["toBe", "toEqual", "toStrictEqual"]);

/** Matchers that pass for a literal of the given node type no matter what. */
const ALWAYS_PASSING_LITERALS: Readonly<Record<string, string>> = {
  toBeTruthy: "true",
  toBeFalsy: "false",
};

function isExpectCall(node: SyntaxNode | null): node is SyntaxNode {
  if (node?.type !== "call_expression") return false;
  return node.childForFieldName("function")?.text === "expect";
}

/**
 * Parses the outermost call of an expect chain. Returns `null` for any other
 * call, including the inner `expect(x)` call and `expect.assertions(n)`.
 */
function parseExpectChain(call: SyntaxNode): ExpectChain | null {
  const { root, properties } = splitMemberChain(call.childForFieldName("function"));
  if (!isExpectCall(root)) return null;
  return {
    matcher: properties.at(-1) ?? "",
    modifiers: properties.slice(0, -1),
    actual: argumentAt(root, 0),
    expected: argumentAt(call, 0),
  };
}

function isTautological(chain: ExpectChain): boolean {
  if (isNegated(chain)) return false;
  if (EQUALITY_MATCHERS.has(chain.matcher)) return isSameExpression(chain.actual, chain.expected);
  const literalType = ALWAYS_PASSING_LITERALS[chain.matcher];
  return literalType !== undefined && chain.actual?.type === literalType;
}

function isNegated(chain: ExpectChain): boolean {
  return chain.modifiers.includes("not");
}

/** `.not.toThrow()` asserts that nothing is thrown, so it is not an error expectation. */
function expectsError(chain: ExpectChain): boolean {
  const throws = chain.matcher.startsWith("toThrow") || chain.modifiers.includes("rejects");
  return throws && !isNegated(chain);
}

/** Converts a call into an assertion when it ends an expect chain, else returns `null`. */
export function toTsAssertion(call: SyntaxNode): TsAssertion | null {
  const chain = parseExpectChain(call);
  if (chain === null) return null;
  const assertion: Assertion = {
    line: startLineOf(call),
    matcher: chain.matcher,
    isNegated: isNegated(chain),
    isMock: chain.matcher.includes("Called"),
    isTautological: isTautological(chain),
  };
  return { assertion, expectsError: expectsError(chain) };
}

/** Collects every expect-chain assertion below a node, in source order. */
export function collectTsAssertions(root: SyntaxNode): readonly TsAssertion[] {
  return root
    .descendantsOfType("call_expression")
    .map(toTsAssertion)
    .filter((found): found is TsAssertion => found !== null);
}
