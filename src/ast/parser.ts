import path from "node:path";
import { fileURLToPath } from "node:url";
import { Language, Parser, type Node } from "web-tree-sitter";

/** A node of a Tree-sitter syntax tree. */
export type SyntaxNode = Node;

/** The Tree-sitter grammars vouch parses with. */
export type Grammar = "typescript" | "tsx" | "python";

const GRAMMAR_FILES: Readonly<Record<Grammar, string>> = {
  typescript: "tree-sitter-typescript.wasm",
  tsx: "tree-sitter-tsx.wasm",
  python: "tree-sitter-python.wasm",
};

/** In the published bundle, `dist/cli/index.js` finds its grammars in `dist/wasm`. */
const BUNDLED_WASM_DIR = fileURLToPath(new URL("../wasm/", import.meta.url));

/**
 * `.ts`-family files use the plain TypeScript grammar because the TSX grammar
 * misreads `<T>value` type assertions as JSX. Every other JS/TS file may
 * contain JSX, so it uses the TSX grammar (a superset of JavaScript).
 */
const PLAIN_TYPESCRIPT_EXTENSIONS: ReadonlySet<string> = new Set([".ts", ".mts", ".cts"]);
const TSX_EXTENSIONS: ReadonlySet<string> = new Set([".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

/** Parsers are expensive to create, so one is cached per grammar once `initParser` ran. */
const parserCache = new Map<Grammar, Parser>();
let initPromise: Promise<void> | null = null;

async function loadParsers(wasmDir: string, runtimeDir: string): Promise<void> {
  await Parser.init({
    locateFile: (file: string) => path.join(runtimeDir, file),
  });
  for (const [grammar, file] of Object.entries(GRAMMAR_FILES) as [Grammar, string][]) {
    const parser = new Parser();
    parser.setLanguage(await Language.load(path.join(wasmDir, file)));
    parserCache.set(grammar, parser);
  }
}

/**
 * Initializes the WASM runtime and loads every grammar. Runs once; later calls
 * return the same promise. Must be awaited before `parseSource` is used.
 * The runtime `web-tree-sitter.wasm` is looked up in `runtimeDir`, which
 * defaults to the grammar directory (the published bundle keeps both together).
 */
export function initParser(
  wasmDir: string = BUNDLED_WASM_DIR,
  runtimeDir: string = wasmDir,
): Promise<void> {
  initPromise ??= loadParsers(wasmDir, runtimeDir);
  return initPromise;
}

function getParser(grammar: Grammar): Parser {
  const parser = parserCache.get(grammar);
  if (parser === undefined) throw new Error("Parser is not initialized: await initParser() first.");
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
  const tree = getParser(grammar).parse(source);
  if (tree === null) throw new Error("Tree-sitter failed to parse the source.");
  return tree.rootNode;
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
