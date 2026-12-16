import path from "node:path";
import { parseSource, type SyntaxNode } from "../ast/parser.js";
import { dirName, type ImportMatcher } from "./related-tests.js";

/**
 * A module referenced by an import, as a slash-separated path without `.py`.
 * Absolute imports (`pkg.mod`) may live under any source root, so they match
 * by suffix; relative imports were resolved against the test's directory.
 */
interface ModuleReference {
  readonly path: string;
  readonly isRelative: boolean;
}

const PACKAGE_INIT_SUFFIX = /\/__init__$/;

/** `src/pkg/mod.py` → `src/pkg/mod`; `pkg/__init__.py` → `pkg`. */
export function pythonModulePath(filePath: string): string {
  return filePath.replace(/\.py$/, "").replace(PACKAGE_INIT_SUFFIX, "");
}

function dottedToPath(dotted: string): string {
  return dotted.replaceAll(".", "/");
}

/** The dotted module name of `import a.b` or `import a.b as c`. */
function importedName(node: SyntaxNode): string {
  if (node.type === "aliased_import") return node.childForFieldName("name")?.text ?? "";
  return node.text;
}

/** Resolves `.mod` / `..pkg.mod` against the directory of the importing file. */
function resolveRelative(testPath: string, relativeImport: SyntaxNode): string {
  const prefix = relativeImport.children.find((child) => child.type === "import_prefix")?.text ?? ".";
  const dotted = relativeImport.namedChildren.find((child) => child.type === "dotted_name")?.text ?? "";
  const parents = Array.from({ length: prefix.length - 1 }, () => "..");
  return path.posix.join(dirName(testPath), ...parents, dottedToPath(dotted));
}

function plainImportReferences(statement: SyntaxNode): readonly ModuleReference[] {
  return statement
    .childrenForFieldName("name")
    .map((name) => ({ path: dottedToPath(importedName(name)), isRelative: false }));
}

/** `from m import a, b` references `m`, `m/a` and `m/b` (a or b may be submodules). */
function fromImportReferences(testPath: string, statement: SyntaxNode): readonly ModuleReference[] {
  const moduleNode = statement.childForFieldName("module_name");
  if (moduleNode === null) return [];
  const isRelative = moduleNode.type === "relative_import";
  const base = isRelative ? resolveRelative(testPath, moduleNode) : dottedToPath(moduleNode.text);
  const names = statement.childrenForFieldName("name").map((name) => dottedToPath(importedName(name)));
  return [{ path: base, isRelative }, ...names.map((name) => ({ path: `${base}/${name}`, isRelative }))];
}

/** Every module a Python file imports. */
function moduleReferences(testPath: string, source: string): readonly ModuleReference[] {
  const root = parseSource(source, "python");
  const plain = root.descendantsOfType("import_statement").flatMap(plainImportReferences);
  const fromImports = root
    .descendantsOfType("import_from_statement")
    .flatMap((statement) => fromImportReferences(testPath, statement));
  return [...plain, ...fromImports];
}

function referencesModule(reference: ModuleReference, target: string): boolean {
  if (reference.isRelative) return reference.path === target;
  return target === reference.path || target.endsWith(`/${reference.path}`);
}

/** Matches the Python modules (production files) a test source imports. */
export function pyImportMatcher(testPath: string, testSource: string): ImportMatcher {
  const references = moduleReferences(testPath, testSource);
  return (prodPath) => {
    const target = pythonModulePath(prodPath);
    return references.some((reference) => referencesModule(reference, target));
  };
}
