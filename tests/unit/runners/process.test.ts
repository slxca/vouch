import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCommand } from "../../../src/runners/process.js";
import { nodeRepoFiles } from "../../../src/runners/repo-files.js";
import { toTestRunResult } from "../../../src/runners/runner-interface.js";

const NODE = process.execPath;

function runNode(script: string, timeoutMs = 10_000) {
  return runCommand({ command: NODE, args: ["-e", script], cwd: os.tmpdir(), timeoutMs });
}

describe("runCommand", () => {
  it("captures the exit code and combined output", async () => {
    const result = await runNode("console.log('out'); console.error('err'); process.exit(3)");
    expect(result).toMatchObject({ exitCode: 3, timedOut: false });
    expect(result.output).toContain("out");
    expect(result.output).toContain("err");
  });

  it("passes extra environment variables", async () => {
    const result = await runCommand({
      command: NODE, args: ["-e", "console.log(process.env.VOUCH_PROBE)"], cwd: os.tmpdir(), timeoutMs: 10_000,
      env: { VOUCH_PROBE: "hello" },
    });
    expect(result.output.trim()).toBe("hello");
  });

  it("kills the whole process tree on timeout", async () => {
    const grandchild = "require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'inherit' })";
    const started = Date.now();
    const result = await runNode(`${grandchild}; setTimeout(() => {}, 20000)`, 300);
    expect(result).toMatchObject({ exitCode: null, timedOut: true });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("reports commands that cannot be started", async () => {
    const result = await runCommand({ command: "vouch-no-such-binary", args: [], cwd: os.tmpdir(), timeoutMs: 1000 });
    expect(result.spawnError).toContain("ENOENT");
    expect(toTestRunResult(result, () => "passed").status).toBe("error");
  });
});

describe("nodeRepoFiles", () => {
  it("lists files sorted, pruning dependency folders, and reads or probes them", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "vouch-repo-files-"));
    try {
      await mkdir(path.join(root, "src"));
      await mkdir(path.join(root, "node_modules/pkg"), { recursive: true });
      await writeFile(path.join(root, "src/b.ts"), "b");
      await writeFile(path.join(root, "a.py"), "a");
      await writeFile(path.join(root, "node_modules/pkg/index.js"), "");
      expect(await nodeRepoFiles.listFiles(root)).toEqual(["a.py", "src/b.ts"]);
      expect(await nodeRepoFiles.readFile(root, "src/b.ts")).toBe("b");
      expect(await nodeRepoFiles.readFile(root, "missing.ts")).toBeNull();
      expect(await nodeRepoFiles.exists(root, "src")).toBe(true);
      expect(await nodeRepoFiles.exists(root, "nope")).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
