import { writeFile } from "node:fs/promises";
import path from "node:path";
import { CONFIG_FILE_NAME } from "../../config/loader.js";
import { EXIT_CODES, type ExitCode } from "../exit-codes.js";

/** Starter `.vouch.yml`; every value shown is the built-in default. */
export const CONFIG_TEMPLATE = `# vouch configuration. Every value below is the default; delete what you don't need.
# Suppress a single finding in source with a reason:
#   TS/JS:  // vouch-allow: <reason>
#   Python: # vouch-allow: <reason>

# Git ref the PR diff is computed against.
base_ref: origin/main

# Languages to analyse (typescript also covers JavaScript).
languages:
  - typescript
  - python

# Static guards (VCH001-VCH005). Set one to false to disable it.
guards:
  test_tampering: true # VCH001: weakened, skipped or focused tests
  error_masking: true # VCH002: swallowed errors
  oracle_less_tests: true # VCH003: tests without assertions
  tautological_assertions: true # VCH004: assertions that cannot fail
  mock_only_tests: true # VCH005: tests that only check mock calls

# Diff-scoped mutation testing (VCH006).
mutation:
  enabled: true
  # Minimum share of mutants the tests must kill (0-1).
  min_kill_rate: 0.8
  # Wall-clock budget for the whole mutation run.
  max_runtime_seconds: 50
  # Parallel workers; defaults to CPU count - 1.
  # concurrency: 3
  operators:
    - comparison_boundary
    - equality_flip
    - logical_negation
    - arithmetic_shift
    - boolean_literal
`;

/** Side effects of `vouch init`. */
export interface InitDeps {
  readonly cwd: string;
  /** Writes the file only if it does not exist; returns `false` when it already exists. */
  writeIfAbsent(filePath: string, text: string): Promise<boolean>;
  log(message: string): void;
}

/** Real implementation: exclusive create (`wx`), so an existing file is never overwritten. */
export async function writeIfAbsent(filePath: string, text: string): Promise<boolean> {
  try {
    await writeFile(filePath, text, { flag: "wx" });
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") return false;
    throw error;
  }
}

/** `vouch init`: writes a commented `.vouch.yml` unless one already exists. */
export async function runInit(deps: InitDeps): Promise<ExitCode> {
  const target = path.join(deps.cwd, CONFIG_FILE_NAME);
  const created = await deps.writeIfAbsent(target, CONFIG_TEMPLATE);
  deps.log(created ? `Created ${CONFIG_FILE_NAME}` : `${CONFIG_FILE_NAME} already exists; left unchanged`);
  return EXIT_CODES.pass;
}
