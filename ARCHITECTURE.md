# Architecture

`vouch check` is a pipeline of five stages. Stages 1–3 and 5 are cheap and deterministic; stage 4 runs your tests and is the only expensive one.

```
 .vouch.yml ─► [1 Config] ─► [2 Diff] ─► [3 Static guards] ─► [4 Mutation] ─► [5 Report]
                                │              │                   │               │
                           git diff -U0   AST of base+head    sandboxes + runner   terminal / JSON
                                          test files          (vitest, pytest)     / SARIF, exit code
```

## Data flow

1. **Config** (`src/config`). `.vouch.yml` is parsed and validated with a strict Zod schema; unknown keys are an error, every missing key gets its default. Canonical names (languages, guards, rule IDs, operators) live in `src/types/domain.ts`.
2. **Diff** (`src/git`). `git diff -U0 <base>` against the working tree yields, per added or modified file, the changed line ranges. Files are classified as `ts-test`, `ts-prod`, `py-test`, `py-prod` or `ignored` (dependencies, build output, caches). All git access goes through the injectable `GitReader`.
3. **Static guards** (`src/check/static-guards.ts`, `src/guards`). For each changed test file, the base and head versions are parsed with tree-sitter (`src/ast`) into `TestCase` records (name, suites, assertions, skip/focus flags). The guards then work on those records and on error handlers, producing `Finding`s for `VCH001`–`VCH005`. A `vouch-allow: <reason>` comment turns a finding into a `suppressed` one.
4. **Mutation** (`src/check/mutation-stage.ts`, `src/mutation`). Operators propose mutants only for changed lines of production files. Related tests are found per file, a baseline run proves they pass on unmodified code, then each mutant is tested in an isolated sandbox. Results are `killed`, `survived`, `timeout` or `error`.
5. **Report** (`src/check/gate.ts`, `src/reporters`). `buildGateResult` merges static findings with mutation results. If the kill rate is below `min_kill_rate`, survivors become `VCH006` findings. The result is rendered as a terminal summary or JSON, optionally also as SARIF 2.1.0, and mapped to the exit code (`0` pass, `1` violation, `2` error).

## AST pairing

`VCH001` has to answer "is this the same test as before, but weaker?". `src/guards/test-pairing.ts` pairs base and head tests of one file:

- **Key:** suite path plus test name. Repeated names get an occurrence suffix (`adds #2`), so keys are unique and pairing is deterministic. Moving a test within a file does not break the pairing.
- **Second pass:** tests whose suite path changed (for example wrapped in a new `describe.skip`) are paired by bare name, but only if the name is unique on both sides.
- **Unpaired head tests** are new (or renamed) and are only checked by the other guards.

For each pair the guard compares the number of assertions and the rank of the strictest assertion (for example `toStrictEqual` outranks `toBeTruthy`; `assert x == 3` outranks `assert x`), and whether the test became skipped or focused. Pairing by name rather than by line number keeps the guard stable across unrelated edits.

## Worker sandbox isolation

Mutants must never touch your working tree and must not influence each other.

- **Sandbox per worker** (`src/mutation/sandbox.ts`): a temp directory under `os.tmpdir()` holding a copy of the repository. `.git` and caches (`__pycache__`, `.pytest_cache`, `coverage`, ...) are not copied. `.venv`/`venv` are linked as a whole. `node_modules` becomes a real directory of symlinks, with tool caches such as `.vite` kept private, so parallel Vitest workers do not collide on shared cache files.
- **Pool** (`src/mutation/worker-pool.ts`): `concurrency` sandboxes, each handling one mutant at a time from a shared queue. A worker writes the mutated file into its own sandbox, runs only the related tests, then restores the original file.
- **Runners** (`src/runners`): `vitest run --bail=1` or `pytest -x`. Each command is spawned in its own process group so a timeout kills the whole process tree. For pytest the sandbox is first on `PYTHONPATH` and bytecode writing is disabled, so a mutant can never be shadowed by an installed copy or a stale `.pyc`.
- **Timeouts:** each mutant gets `max(2000 ms, 3 × baseline runtime)`. `mutation.max_runtime_seconds` is a global wall-clock budget; when it runs out, no new mutant starts and the rest are reported as untested.

All side effects (git, disk, child processes, CPU count) sit behind small injectable interfaces, so the core logic is unit-tested without them. `tests/integration` runs the built CLI end to end on real temporary git repositories.
