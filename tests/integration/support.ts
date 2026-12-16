import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll } from "vitest";

/** Repository root of vouch itself. */
export const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const CLI_PATH = path.join(REPO_ROOT, "dist/cli/index.js");

/** Files to write, keyed by repository-relative path. */
export type FileMap = Readonly<Record<string, string>>;

/** Result of one `vouch` CLI invocation. */
export interface VouchRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs git in `cwd` and returns stdout. */
export function git(cwd: string, ...args: readonly string[]): string {
  return execFileSync("git", [...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function writeFiles(repo: string, files: FileMap): void {
  for (const [relPath, content] of Object.entries(files)) {
    const target = path.join(repo, relPath);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content, "utf8");
  }
}

/** Creates a temp Git repo with `files` committed on `main`; links root `node_modules` when asked. */
export function createRepo(files: FileMap, options: { linkNodeModules: boolean }): string {
  const repo = mkdtempSync(path.join(os.tmpdir(), "vouch-it-"));
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.email", "it@example.com");
  git(repo, "config", "user.name", "Integration Test");
  git(repo, "config", "commit.gpgsign", "false");
  if (options.linkNodeModules) symlinkSync(path.join(REPO_ROOT, "node_modules"), path.join(repo, "node_modules"), "dir");
  writeFiles(repo, files);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "baseline");
  return repo;
}

/** Starts a PR branch from `main` and commits `files` on it. */
export function commitOnBranch(repo: string, branch: string, files: FileMap): void {
  git(repo, "checkout", "-q", "-B", branch, "main");
  writeFiles(repo, files);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", `change ${branch}`);
}

/** Runs the built `vouch` CLI against `repo`, diffing against `main`. */
export function runVouch(repo: string, extraArgs: readonly string[] = [], env: Readonly<Record<string, string>> = {}): VouchRun {
  const result = spawnSync("node", [CLI_PATH, "check", "--base", "main", "--json", ...extraArgs], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, ...env },
    timeout: 110_000,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Rule IDs of all error findings in a `--json` report. */
export function ruleIdsOf(run: VouchRun): readonly string[] {
  const report = JSON.parse(run.stdout) as { findings: readonly { ruleId: string; severity: string }[] };
  return report.findings.filter((finding) => finding.severity === "error").map((finding) => finding.ruleId);
}

/** Mutation counts of a `--json` report. */
export function mutationOf(run: VouchRun): { killed: number; survived: number; evaluated: number } {
  return (JSON.parse(run.stdout) as { mutation: { killed: number; survived: number; evaluated: number } }).mutation;
}

/** Deletes a temp repo. */
export function removeRepo(repo: string): void {
  rmSync(repo, { recursive: true, force: true });
}

/** Registers hooks that create a fixture repo for the enclosing `describe`; returns its path getter. */
export function useRepo(files: FileMap, options: { linkNodeModules: boolean }): () => string {
  let repo = "";
  beforeAll(() => {
    repo = createRepo(files, options);
  });
  afterAll(() => {
    removeRepo(repo);
  });
  return () => repo;
}
