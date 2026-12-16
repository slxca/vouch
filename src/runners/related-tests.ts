import type { RepoFiles } from "./runner-interface.js";

/** True when a test file directly imports the given production file. */
export type ImportMatcher = (prodPath: string) => boolean;

/**
 * Import matchers per test file. A runner keeps one for its lifetime so each
 * test file is read and parsed once, however many production files are queried.
 */
export type ImportMatcherCache = Map<string, ImportMatcher>;

/** Language-specific rules for pairing test files with production files. */
export interface RelatedTestRules {
  /** True for test files of this framework. */
  isTestFile(path: string): boolean;
  /** True when the test's file name pairs with the production file by convention. */
  matchesByName(testPath: string, prodPath: string): boolean;
  /** Parses a test source once and returns a matcher for the files it imports. */
  importMatcher(testPath: string, testSource: string): ImportMatcher;
}

/** Where and how to look for related tests. */
export interface DiscoveryContext {
  readonly files: RepoFiles;
  readonly repoDir: string;
  readonly rules: RelatedTestRules;
  readonly cache: ImportMatcherCache;
}

const NO_IMPORTS: ImportMatcher = () => false;

/** The final path segment, e.g. `src/math.ts` → `math.ts`. */
export function baseName(filePath: string): string {
  return filePath.split("/").at(-1) ?? filePath;
}

/** The directory part of a repository-relative path, or `""` at the root. */
export function dirName(filePath: string): string {
  const slash = filePath.lastIndexOf("/");
  return slash === -1 ? "" : filePath.slice(0, slash);
}

async function importMatcherFor(context: DiscoveryContext, testPath: string): Promise<ImportMatcher> {
  const key = `${context.repoDir}\u0000${testPath}`;
  const cached = context.cache.get(key);
  if (cached !== undefined) return cached;
  const source = await context.files.readFile(context.repoDir, testPath);
  const matcher = source === null ? NO_IMPORTS : context.rules.importMatcher(testPath, source);
  context.cache.set(key, matcher);
  return matcher;
}

async function isRelated(context: DiscoveryContext, testPath: string, prodFiles: readonly string[]): Promise<boolean> {
  if (prodFiles.some((prodPath) => context.rules.matchesByName(testPath, prodPath))) return true;
  const importsFile = await importMatcherFor(context, testPath);
  return prodFiles.some(importsFile);
}

/**
 * Finds the test files related to any of `prodFiles`, by file-name convention
 * or by a direct import. Returns sorted, distinct repository-relative paths.
 * Parsed imports are stored in `context.cache` and reused by later calls.
 */
export async function findRelatedTestFiles(
  context: DiscoveryContext,
  prodFiles: readonly string[],
): Promise<readonly string[]> {
  if (prodFiles.length === 0) return [];
  const allFiles = await context.files.listFiles(context.repoDir);
  const testFiles = allFiles.filter((path) => context.rules.isTestFile(path));
  const checks = await Promise.all(
    testFiles.map(async (testPath) => ({ testPath, related: await isRelated(context, testPath, prodFiles) })),
  );
  const related = checks.filter((check) => check.related).map((check) => check.testPath);
  return [...new Set(related)].sort();
}
