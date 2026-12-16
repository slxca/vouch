import type { Dirent } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, readlink, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/** An isolated copy of the repository that one worker may freely modify. */
export interface Sandbox {
  /** Absolute path of the sandbox root. */
  readonly dir: string;
  /** Overwrites a repository-relative file inside the sandbox. */
  writeFile(relPath: string, content: string): Promise<void>;
  /** Deletes the sandbox. Safe to call more than once. */
  dispose(): Promise<void>;
}

/** Creates a sandbox for a repository. Injected so the executor can be tested without disk I/O. */
export type SandboxFactory = (repoDir: string) => Promise<Sandbox>;

/** Python virtualenvs are linked as a whole: they are large and never written to. */
const LINKED_DIRECTORIES: ReadonlySet<string> = new Set([".venv", "venv"]);

/**
 * `node_modules` becomes a real directory whose entries are links, so caches
 * that test tools write into it (Vite/Vitest transform and result caches) stay
 * private to each worker instead of colliding on the shared original.
 */
const SHALLOW_LINKED_DIRECTORY = "node_modules";
const PRIVATE_CACHE_ENTRIES: ReadonlySet<string> = new Set([".vite", ".vite-temp", ".vitest", ".vitest-cache", ".cache"]);

/** Never copied: VCS data and caches that could leak stale state into a run. */
const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set([
  ".git", "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", "coverage",
]);

const SANDBOX_PREFIX = "vouch-worker-";

/** Symlinks are recreated verbatim (relative links keep pointing inside the copy). */
async function copySymlink(source: string, target: string): Promise<void> {
  await symlink(await readlink(source), target);
}

async function linkDirectory(source: string, target: string): Promise<void> {
  await symlink(source, target, "junction");
}

async function shallowLinkDirectory(source: string, target: string): Promise<void> {
  await mkdir(target);
  const entries = await readdir(source);
  const shared = entries.filter((name) => !PRIVATE_CACHE_ENTRIES.has(name));
  await Promise.all(shared.map((name) => symlink(path.join(source, name), path.join(target, name))));
}

/** Directories handled specially, whether they are real folders or symlinks to one. */
function specialDirectoryHandler(name: string): ((source: string, target: string) => Promise<void>) | null {
  if (SKIPPED_DIRECTORIES.has(name)) return () => Promise.resolve();
  if (LINKED_DIRECTORIES.has(name)) return linkDirectory;
  return name === SHALLOW_LINKED_DIRECTORY ? shallowLinkDirectory : null;
}

async function copyDirectory(source: string, target: string): Promise<void> {
  await mkdir(target);
  await copyTree(source, target);
}

/** Sockets, FIFOs and devices are skipped. */
async function copyEntry(entry: Dirent, sourceDir: string, targetDir: string): Promise<void> {
  const source = path.join(sourceDir, entry.name);
  const target = path.join(targetDir, entry.name);
  const special = entry.isFile() ? null : specialDirectoryHandler(entry.name);
  if (special !== null) return special(source, target);
  if (entry.isSymbolicLink()) return copySymlink(source, target);
  if (entry.isFile()) return copyFile(source, target);
  if (entry.isDirectory()) return copyDirectory(source, target);
}

/** Copies `sourceDir` into the existing `targetDir`, linking dependency folders. */
export async function copyTree(sourceDir: string, targetDir: string): Promise<void> {
  const entries = await readdir(sourceDir, { withFileTypes: true });
  await Promise.all(entries.map((entry) => copyEntry(entry, sourceDir, targetDir)));
}

/** Resolves a repository-relative path inside `root`, rejecting paths that escape it. */
function resolveInside(root: string, relPath: string): string {
  const resolved = path.resolve(root, relPath);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error(`Path escapes the sandbox: ${relPath}`);
  }
  return resolved;
}

/**
 * Creates an isolated worker directory under `tmpRoot` (default `os.tmpdir()`)
 * holding a copy of `repoDir`. Source files are copied; `node_modules`,
 * `.venv` and `venv` are linked so setup takes milliseconds.
 */
export async function createSandbox(repoDir: string, tmpRoot: string = os.tmpdir()): Promise<Sandbox> {
  const dir = await mkdtemp(path.join(tmpRoot, SANDBOX_PREFIX));
  const dispose = (): Promise<void> => rm(dir, { recursive: true, force: true });
  try {
    await copyTree(path.resolve(repoDir), dir);
  } catch (error) {
    await dispose();
    throw error;
  }
  return {
    dir,
    writeFile: async (relPath, content) => {
      await writeFile(resolveInside(dir, relPath), content, "utf8");
    },
    dispose,
  };
}
