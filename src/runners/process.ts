import { spawn, type ChildProcess } from "node:child_process";
import { performance } from "node:perf_hooks";
import type { CommandExecutor, CommandOutcome, CommandRequest } from "./runner-interface.js";

/** Only the tail of the output is kept; failures are reported at the end. */
const MAX_OUTPUT_CHARS = 64 * 1024;

/** On POSIX the child leads its own process group so a timeout can kill its whole tree. */
const USE_PROCESS_GROUP = process.platform !== "win32";

function appendTail(current: string, chunk: string): string {
  const combined = current + chunk;
  return combined.length > MAX_OUTPUT_CHARS ? combined.slice(-MAX_OUTPUT_CHARS) : combined;
}

/**
 * Kills the child and, on POSIX, every process it started. Test runners spawn
 * worker processes that would otherwise keep the output pipes open forever.
 */
function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  try {
    if (USE_PROCESS_GROUP) process.kill(-child.pid, "SIGKILL");
    else child.kill("SIGKILL");
  } catch {
    // The process already exited between the timeout firing and the kill.
  }
}

function spawnChild(request: CommandRequest): ChildProcess {
  return spawn(request.command, [...request.args], {
    cwd: request.cwd,
    env: { ...process.env, ...request.env },
    detached: USE_PROCESS_GROUP,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/**
 * Production {@link CommandExecutor}: spawns the command, captures the tail of
 * stdout/stderr, and kills the process tree once `timeoutMs` has elapsed.
 */
export const runCommand: CommandExecutor = (request) =>
  new Promise<CommandOutcome>((resolve) => {
    const startedAt = performance.now();
    const child = spawnChild(request);
    let output = "";
    let timedOut = false;
    const append = (chunk: Buffer): void => {
      output = appendTail(output, chunk.toString("utf8"));
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, request.timeoutMs);
    const finish = (exitCode: number | null, spawnError?: string): void => {
      clearTimeout(timer);
      const durationMs = performance.now() - startedAt;
      resolve({ exitCode, timedOut, durationMs, output, ...(spawnError === undefined ? {} : { spawnError }) });
    };
    child.once("error", (error) => {
      finish(null, error.message);
    });
    child.once("close", (exitCode) => {
      finish(exitCode);
    });
  });
