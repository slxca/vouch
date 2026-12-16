import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSandbox, type Sandbox } from "../../../src/mutation/sandbox.js";

let root: string;
let repo: string;
let tmpRoot: string;

async function put(relPath: string, content = "x"): Promise<void> {
  const target = path.join(repo, relPath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "vouch-sandbox-test-"));
  repo = path.join(root, "repo");
  tmpRoot = path.join(root, "tmp");
  await mkdir(tmpRoot);
  await put("src/a.ts", "a + b");
  await put("node_modules/pkg/index.js");
  await put("node_modules/.vite/cache.json");
  await put(".venv/bin/pytest");
  await put(".git/HEAD");
  await put("pkg/__pycache__/a.cpython-312.pyc");
  await symlink("src/a.ts", path.join(repo, "link.ts"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("createSandbox layout", () => {
  it("copies source files as real files under tmpRoot", async () => {
    const sandbox = await createSandbox(repo, tmpRoot);
    expect(path.dirname(sandbox.dir)).toBe(tmpRoot);
    expect(await readFile(path.join(sandbox.dir, "src/a.ts"), "utf8")).toBe("a + b");
    expect((await lstat(path.join(sandbox.dir, "src/a.ts"))).isSymbolicLink()).toBe(false);
    expect((await lstat(path.join(sandbox.dir, "link.ts"))).isSymbolicLink()).toBe(true);
  });

  it("links virtualenvs and node_modules entries but keeps tool caches private", async () => {
    const sandbox = await createSandbox(repo, tmpRoot);
    expect((await lstat(path.join(sandbox.dir, ".venv"))).isSymbolicLink()).toBe(true);
    expect((await lstat(path.join(sandbox.dir, "node_modules"))).isDirectory()).toBe(true);
    expect((await lstat(path.join(sandbox.dir, "node_modules/pkg"))).isSymbolicLink()).toBe(true);
    expect(await readdir(path.join(sandbox.dir, "node_modules"))).toEqual(["pkg"]);
  });

  it("applies the same linking when node_modules is itself a symlink", async () => {
    await rm(path.join(repo, "node_modules"), { recursive: true });
    await put("../shared_modules/pkg/index.js");
    await put("../shared_modules/.vite/cache.json");
    await symlink(path.join(root, "shared_modules"), path.join(repo, "node_modules"));
    const sandbox = await createSandbox(repo, tmpRoot);
    expect((await lstat(path.join(sandbox.dir, "node_modules"))).isSymbolicLink()).toBe(false);
    expect(await readdir(path.join(sandbox.dir, "node_modules"))).toEqual(["pkg"]);
  });

  it("skips .git and __pycache__", async () => {
    const sandbox = await createSandbox(repo, tmpRoot);
    expect(await readdir(sandbox.dir)).not.toContain(".git");
    expect(await readdir(path.join(sandbox.dir, "pkg"))).toEqual([]);
  });
});

describe("createSandbox isolation", () => {
  it("writes into the sandbox without touching the repository", async () => {
    const sandbox = await createSandbox(repo, tmpRoot);
    await sandbox.writeFile("src/a.ts", "a - b");
    expect(await readFile(path.join(sandbox.dir, "src/a.ts"), "utf8")).toBe("a - b");
    expect(await readFile(path.join(repo, "src/a.ts"), "utf8")).toBe("a + b");
  });

  it("rejects paths that escape the sandbox", async () => {
    const sandbox = await createSandbox(repo, tmpRoot);
    await expect(sandbox.writeFile("../evil.ts", "x")).rejects.toThrow("escapes the sandbox");
  });

  it("gives parallel workers distinct directories", async () => {
    const sandboxes: Sandbox[] = await Promise.all([createSandbox(repo, tmpRoot), createSandbox(repo, tmpRoot)]);
    expect(sandboxes[0]?.dir).not.toBe(sandboxes[1]?.dir);
  });

  it("disposes the sandbox but leaves linked dependencies intact", async () => {
    const sandbox = await createSandbox(repo, tmpRoot);
    await sandbox.dispose();
    await sandbox.dispose();
    expect(await readdir(tmpRoot)).toEqual([]);
    expect(await readFile(path.join(repo, "node_modules/pkg/index.js"), "utf8")).toBe("x");
    expect(await readFile(path.join(repo, ".venv/bin/pytest"), "utf8")).toBe("x");
  });
});
