import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { isIgnoredDirectory } from "../git/classifier.js";
import type { RepoFiles } from "./runner-interface.js";

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");
}

/** Lists files below `relDir` (repository-relative), pruning ignored directories. */
async function walk(repoDir: string, relDir: string): Promise<readonly string[]> {
  const entries = await readdir(path.join(repoDir, relDir), { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const relPath = relDir === "" ? entry.name : `${relDir}/${entry.name}`;
      if (entry.isFile()) return [relPath];
      if (!entry.isDirectory() || isIgnoredDirectory(entry.name)) return [];
      return walk(repoDir, relPath);
    }),
  );
  return nested.flat();
}

/** Production {@link RepoFiles}, backed by the file system. */
export const nodeRepoFiles: RepoFiles = {
  async listFiles(repoDir) {
    const files = await walk(repoDir, "");
    return [...files].sort();
  },
  async readFile(repoDir, relPath) {
    try {
      return await readFile(path.join(repoDir, relPath), "utf8");
    } catch (error) {
      if (isMissingFileError(error)) return null;
      throw error;
    }
  },
  async exists(repoDir, relPath) {
    try {
      await access(path.join(repoDir, relPath));
      return true;
    } catch {
      return false;
    }
  },
};
