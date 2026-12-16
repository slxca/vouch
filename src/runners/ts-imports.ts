import path from "node:path";
import { argumentAt, stripQuotes } from "../ast/node-utils.js";
import { grammarForPath, parseSource, type SyntaxNode } from "../ast/parser.js";
import { dirName, type ImportMatcher } from "./related-tests.js";

/** `.js`, `.ts`, `.tsx`, `.mjs`, `.cts`, ... */
const MODULE_EXTENSION = /\.[cm]?[jt]sx?$/;
const INDEX_SUFFIX = /\/index$/;

/**
 * A path without its JS/TS extension or trailing `/index`, so `./math.js`
 * (NodeNext style), `./math` and `math.ts` all compare equal.
 */
export function moduleKey(filePath: string): string {
  return filePath.replace(MODULE_EXTENSION, "").replace(INDEX_SUFFIX, "");
}

function stringArgument(node: SyntaxNode | null): string | null {
  return node?.type === "string" ? stripQuotes(node.text) : null;
}

/** `import ... from "x"`, `export ... from "x"` and `import "x"`. */
function staticSpecifiers(root: SyntaxNode): readonly string[] {
  return root
    .descendantsOfType(["import_statement", "export_statement"])
    .map((statement) => stringArgument(statement.childForFieldName("source")))
    .filter((specifier) => specifier !== null);
}

/** `require("x")` and dynamic `import("x")`. */
function callSpecifiers(root: SyntaxNode): readonly string[] {
  return root
    .descendantsOfType("call_expression")
    .filter((call) => {
      const callee = call.childForFieldName("function");
      return callee?.type === "import" || callee?.text === "require";
    })
    .map((call) => stringArgument(argumentAt(call, 0)))
    .filter((specifier) => specifier !== null);
}

/** Every module specifier a TS/JS file imports, in source order per kind. */
export function importSpecifiers(filePath: string, source: string): readonly string[] {
  const grammar = grammarForPath(filePath);
  if (grammar === null || grammar === "python") return [];
  const root = parseSource(source, grammar);
  return [...staticSpecifiers(root), ...callSpecifiers(root)];
}

/** Matches the files a TS/JS test imports through relative specifiers (package imports are ignored). */
export function tsImportMatcher(testPath: string, testSource: string): ImportMatcher {
  const importedKeys = new Set(
    importSpecifiers(testPath, testSource)
      .filter((specifier) => specifier.startsWith("."))
      .map((specifier) => moduleKey(path.posix.join(dirName(testPath), specifier))),
  );
  return (prodPath) => importedKeys.has(moduleKey(prodPath));
}
