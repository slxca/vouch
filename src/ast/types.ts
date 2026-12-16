/** A single assertion found inside a test case. */
export interface Assertion {
  /** 1-based line of the assertion. */
  readonly line: number;
  /**
   * What the assertion checks: the Jest/Vitest matcher name (`toEqual`), the
   * Python comparison (`==`, `is not None`, `truthy`), or the called assertion
   * method (`assertEqual`, `assert_called_once_with`, `pytest.raises`).
   */
  readonly matcher: string;
  /**
   * True when a TS matcher is negated with `.not`. Python negations are part
   * of `matcher` instead (`!=`, `not in`, `is not None`).
   */
  readonly isNegated: boolean;
  /** True when the assertion only checks how a mock was called. */
  readonly isMock: boolean;
  /** True when the assertion can never fail, e.g. `expect(x).toBe(x)` or `assert True`. */
  readonly isTautological: boolean;
}

/** A test case (`it`/`test` block or `def test_*`) extracted from a source file. */
export interface TestCase {
  /** The test's own name, e.g. `adds` or `test_add`. */
  readonly name: string;
  /** Names of the enclosing `describe` blocks or test classes, outermost first. */
  readonly suites: readonly string[];
  readonly startLine: number;
  readonly endLine: number;
  /** Skipped directly or through an enclosing suite (`.skip`, `xit`, `@pytest.mark.skip`). */
  readonly isSkipped: boolean;
  /** Focused directly or through an enclosing suite (`.only`, `fit`). */
  readonly isFocused: boolean;
  readonly assertions: readonly Assertion[];
  /** True when the test expects an error (`toThrow`, `rejects`, `pytest.raises`). */
  readonly hasErrorExpectation: boolean;
}

/** A `catch` (TS) or `except` (Python) block. */
export interface ErrorHandler {
  readonly startLine: number;
  readonly endLine: number;
  /** No statements at all (Python: only `pass` or `...`), and no comments. */
  readonly isEmpty: boolean;
  /** No statements (Python: only `pass` or `...`), but at least one comment. */
  readonly isCommentOnly: boolean;
  /** Only logging calls, with no rethrow and no return. */
  readonly isLoggingOnly: boolean;
}

/** True when an error handler silently swallows the error. */
export function isSwallowing(handler: ErrorHandler): boolean {
  return handler.isEmpty || handler.isCommentOnly || handler.isLoggingOnly;
}
