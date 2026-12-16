import type { LineRange } from "../types/domain.js";

/**
 * The raw line changes of one file, as read from a unified diff.
 *
 * Unlike the domain `FileDiff` (which carries a language and merged changed
 * lines), this keeps added and removed lines apart, straight from git.
 */
export interface ParsedFileDiff {
  /** Repository-relative path in the new version of the file. */
  readonly filePath: string;
  /** Added or modified lines, using new-file line numbers. */
  readonly addedRanges: readonly LineRange[];
  /** Removed or replaced lines, using old-file line numbers. */
  readonly removedRanges: readonly LineRange[];
}

/** Thrown when a hunk header cannot be understood. */
export class DiffParseError extends Error {
  override readonly name = "DiffParseError";
}

interface MutableFileDiff {
  readonly filePath: string;
  readonly addedRanges: LineRange[];
  readonly removedRanges: LineRange[];
}

interface ParserState {
  readonly files: MutableFileDiff[];
  current: MutableFileDiff | null;
  /** Hunk body lines still expected; header-like lines are content while > 0. */
  oldLeft: number;
  newLeft: number;
}

interface HunkSide {
  readonly start: number;
  readonly count: number;
}

const NULL_PATH = "/dev/null";

/** Converts a `start,count` range to inclusive lines, or `null` when it covers none. */
function toLineRange(side: HunkSide): LineRange | null {
  if (side.count === 0) return null;
  return { start: side.start, end: side.start + side.count - 1 };
}

function toNonNegativeInt(text: string | undefined): number | null {
  if (text === undefined || text === "") return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= 0 ? value : null;
}

/** Parses one side of a hunk header, e.g. `-10,0`, `+12,4` or `+5` (count defaults to 1). */
function parseHunkSide(token: string | undefined, sign: "-" | "+"): HunkSide {
  const malformed = new DiffParseError(`Malformed hunk header side: ${String(token)}`);
  if (token === undefined || !token.startsWith(sign)) throw malformed;
  const [startText, countText] = token.slice(1).split(",");
  const start = toNonNegativeInt(startText);
  const count = countText === undefined ? 1 : toNonNegativeInt(countText);
  if (start === null || count === null) throw malformed;
  return { start, count };
}

/** Turns the text after `+++ ` into a repository-relative path, or `null` for deletions. */
function parseNewPath(rawPath: string): string | null {
  // Git appends a tab after paths that contain spaces.
  const withoutTab = rawPath.split("\t")[0] ?? "";
  const unquoted = unquotePath(withoutTab);
  if (unquoted === NULL_PATH) return null;
  return unquoted.startsWith("b/") ? unquoted.slice(2) : unquoted;
}

const PATH_ESCAPES: Readonly<Record<string, string>> = { t: "\t", n: "\n", '"': '"', "\\": "\\" };

/** Undoes git's C-style quoting (used for paths with tabs, quotes or backslashes). */
function unquotePath(path: string): string {
  if (path.length < 2 || !path.startsWith('"') || !path.endsWith('"')) return path;
  return path
    .slice(1, -1)
    .replaceAll(/\\(["\\tn])/g, (_match, char: string) => PATH_ESCAPES[char] ?? char);
}

function startFile(state: ParserState, line: string): void {
  const filePath = parseNewPath(line.slice("+++ ".length));
  if (filePath === null) {
    state.current = null;
    return;
  }
  const file: MutableFileDiff = { filePath, addedRanges: [], removedRanges: [] };
  state.files.push(file);
  state.current = file;
}

function startHunk(state: ParserState, line: string): void {
  const [, oldToken, newToken] = line.split(" ");
  const oldSide = parseHunkSide(oldToken, "-");
  const newSide = parseHunkSide(newToken, "+");
  state.oldLeft = oldSide.count;
  state.newLeft = newSide.count;
  const removed = toLineRange(oldSide);
  const added = toLineRange(newSide);
  if (state.current === null) return;
  if (removed !== null) state.current.removedRanges.push(removed);
  if (added !== null) state.current.addedRanges.push(added);
}

/** Consumes one hunk body line, so `--- x` / `+++ x` content is not mistaken for a header. */
function consumeHunkLine(state: ParserState, line: string): void {
  if (line.startsWith("\\")) return; // "\ No newline at end of file"
  if (line.startsWith("-")) {
    state.oldLeft -= 1;
  } else if (line.startsWith("+")) {
    state.newLeft -= 1;
  } else {
    state.oldLeft -= 1;
    state.newLeft -= 1;
  }
}

function consumeHeaderLine(state: ParserState, line: string): void {
  if (line.startsWith("diff ")) state.current = null;
  else if (line.startsWith("+++ ")) startFile(state, line);
  else if (line.startsWith("@@ ")) startHunk(state, line);
}

/**
 * Parses the output of `git diff -U0` into per-file added and removed ranges.
 *
 * Files deleted in the diff (`+++ /dev/null`) are skipped. Hunks with a zero
 * count on one side (pure additions or pure deletions) only produce a range
 * for the other side.
 */
export function parseUnifiedDiff(diffText: string): readonly ParsedFileDiff[] {
  const state: ParserState = { files: [], current: null, oldLeft: 0, newLeft: 0 };
  for (const line of diffText.split("\n")) {
    const insideHunk = state.oldLeft > 0 || state.newLeft > 0;
    if (insideHunk) consumeHunkLine(state, line);
    else consumeHeaderLine(state, line);
  }
  return state.files;
}
