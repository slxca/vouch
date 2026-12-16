#!/usr/bin/env node
import { initParser } from "../ast/parser.js";
import { createCliDeps, runCli } from "./program.js";
import { EXIT_CODES } from "./exit-codes.js";

try {
  await initParser();
  process.exitCode = await runCli(process.argv.slice(2), createCliDeps(process.cwd()));
} catch (error) {
  process.stderr.write(`vouch: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = EXIT_CODES.error;
}
