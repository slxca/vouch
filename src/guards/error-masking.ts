import { isSwallowing, type ErrorHandler } from "../ast/types.js";
import { GUARD_RULE_IDS, type Finding, type LineRange } from "../types/domain.js";
import { createFinding, overlapsAny } from "./finding.js";

const RULE_ID = GUARD_RULE_IDS.error_masking;

function describeHandler(handler: ErrorHandler): string {
  if (handler.isEmpty) return "is empty";
  if (handler.isCommentOnly) return "only contains comments";
  return "only logs the error without rethrowing or returning";
}

/**
 * VCH002: flags `catch`/`except` blocks touched by added lines that swallow
 * the error (empty, comment-only or logging-only).
 *
 * @param addedRanges - Added lines of the file, in head line numbers.
 */
export function detectErrorMasking(
  path: string,
  handlers: readonly ErrorHandler[],
  addedRanges: readonly LineRange[],
): readonly Finding[] {
  return handlers
    .filter((handler) => isSwallowing(handler))
    .filter((handler) => overlapsAny(handler.startLine, handler.endLine, addedRanges))
    .map((handler) =>
      createFinding(RULE_ID, path, handler.startLine, `Error handler ${describeHandler(handler)}, so failures are silently masked.`),
    );
}
