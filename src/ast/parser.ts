import Parser from "tree-sitter";
import Python from "tree-sitter-python";
import TypeScript from "tree-sitter-typescript";

/** A node of a Tree-sitter syntax tree. */
export type SyntaxNode = Parser.SyntaxNode;

/** The Tree-sitter grammars vouch parses with. */
export type Grammar = "typescript" | "tsx" | "python";

const GRAMMAR_LANGUAGES: Readonly<Record<Grammar, Parser.Language>> = {
  typescript: TypeScript.typescript,
  tsx: TypeScript.tsx,
  python: Python,
};

/**
 * `.ts`-family files use the plain TypeScript grammar because the TSX grammar
 * misreads `<T>value` type assertions as JSX. Every other JS/TS file may
 * contain JSX, so it uses the TSX grammar (a superset of JavaScript).
 */
const PLAIN_TYPESCRIPT_EXTENSIONS: ReadonlySet<string> = new Set([".ts", ".mts", ".cts"]);
const TSX_EXTENSIONS: ReadonlySet<string> = new Set([".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

/** Parsers are expensive to create, so one is cached per grammar. */
const parserCache = new Map<Grammar, Parser>();

function getParser(grammar: Grammar): Parser {
  const cached = parserCache.get(grammar);
  if (cached !== undefined) return cached;
  const parser = new Parser();
  parser.setLanguage(GRAMMAR_LANGUAGES[grammar]);
  parserCache.set(grammar, parser);
  return parser;
}

function extensionOf(filePath: string): string {
  const fileName = filePath.replaceAll("\\", "/").split("/").at(-1) ?? "";
  const dot = fileName.lastIndexOf(".");
  return dot <= 0 ? "" : fileName.slice(dot).toLowerCase();
}

/** Picks the grammar for a file path, or `null` when vouch cannot parse the file. */
export function grammarForPath(filePath: string): Grammar | null {
  const ext = extensionOf(filePath);
  if (PLAIN_TYPESCRIPT_EXTENSIONS.has(ext)) return "typescript";
  if (TSX_EXTENSIONS.has(ext)) return "tsx";
  return ext === ".py" ? "python" : null;
}

/** Parses source text with the given grammar and returns the root node of the syntax tree. */
export function parseSource(source: string, grammar: Grammar): SyntaxNode {
  return getParser(grammar).parse(source).rootNode;
}

/** Converts a node's 0-based start row to a 1-based line number. */
export function startLineOf(node: SyntaxNode): number {
  return node.startPosition.row + 1;
}

/**
 * Converts a node's end position to a 1-based, inclusive line number. A node
 * that ends at column 0 actually stopped at the end of the previous line.
 */
export function endLineOf(node: SyntaxNode): number {
  const { row, column } = node.endPosition;
  const endsOnPreviousLine = column === 0 && row > node.startPosition.row;
  return endsOnPreviousLine ? row : row + 1;
}
