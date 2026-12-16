#!/usr/bin/env node
import { createCliDeps, runCli } from "./program.js";
import { EXIT_CODES } from "./exit-codes.js";

try {
  process.exitCode = await runCli(process.argv.slice(2), createCliDeps(process.cwd()));
} catch (error) {
  process.stderr.write(`vouch: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = EXIT_CODES.error;
}
