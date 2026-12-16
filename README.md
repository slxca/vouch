# vouch

[![CI](https://github.com/slxca/vouch/actions/workflows/ci.yml/badge.svg)](https://github.com/slxca/vouch/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/slxca/vouch)](https://github.com/slxca/vouch/releases)
[![npm](https://img.shields.io/npm/v/%40slxca%2Fvouch)](https://www.npmjs.com/package/@slxca/vouch)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Sponsor](https://img.shields.io/github/sponsors/slxca?label=Sponsor&logo=github&color=ea4aaa)](https://github.com/sponsors/slxca)

A deterministic pull request quality gate for **TypeScript/JavaScript** and **Python**. It inspects only the lines changed in a PR and ensures your tests actually vouch for the code—without LLM calls, external servers, or randomness.

## Why `vouch`?

A green CI pipeline only proves that the test suite exited with `0`. It does not prove that the tests check anything meaningful. A pull request can pass CI after weakening an existing assertion, adding `.skip`, swallowing an exception in an empty `catch` block, or shipping AI-generated tests that execute code without asserting behavior.

`vouch` runs two deterministic checks on every PR diff:

1. **Static AST & Diff Guards (`VCH001`–`VCH005`):** Parses base and head files with Tree-sitter to catch weakened/deleted assertions, skipped tests, error-swallowing handlers, oracle-less tests, tautologies, and mock-only checks.
2. **Diff-Scoped Mutation Testing (`VCH006`):** Mutates *only* the changed production lines (such as `>=` to `>`) and runs related tests in isolated worker sandboxes to verify that the test suite catches injected faults.

### Example output

```text
$ npx @slxca/vouch check --base origin/main

vouch — PR quality gate (diff vs origin/main)

Static Guards (2 errors)
  src/auth/session.test.ts:42  [VCH001] Test "validates token expiry" weakened assertion (toStrictEqual -> toBeTruthy)
  src/billing/discount.test.ts:18 [VCH003] Test "handles enterprise tier" has no assertions

Diff-Scoped Mutation (kill rate: 66.7% — 4/6 killed, threshold: 80.0%)
  src/billing/discount.ts:14   [VCH006] Survived mutant: >= replaced with > (comparison_boundary)
  src/billing/discount.ts:21   [VCH006] Survived mutant: + replaced with - (arithmetic_shift)

Gate failed (exit code 1)
```

---

## Quickstart

Requires `Node.js >= 20` and a Git repository with a base branch to diff against.

Run directly via `npx`:

```bash
npx @slxca/vouch init      # creates a commented .vouch.yml
npx @slxca/vouch check     # diffs against base_ref (default: origin/main)
```

Or install it as a dev dependency so `vouch` is available in project scripts:

```bash
npm install -D @slxca/vouch
npx vouch check
```

### CLI flags

| Flag | Effect |
| :--- | :--- |
| `--base <ref>` | Diff against this Git ref instead of `base_ref` in `.vouch.yml` |
| `--no-mutation` | Run static AST/diff guards only (skips mutation testing) |
| `--json` | Print machine-readable JSON instead of the terminal summary |
| `--sarif <path>` | Write a SARIF 2.1.0 report for GitHub Code Scanning |

### Exit codes

* `0` — All guards passed and mutation kill rate meets `min_kill_rate`.
* `1` — One or more gate violations occurred (or the unmodified baseline tests already fail).
* `2` — Invalid configuration or runtime error.

> **Test runner note:** Mutation testing executes your repository's existing test suite. Make sure `vitest` (TypeScript/JavaScript) or `pytest` (Python) works in your checkout. Runners are detected automatically.

---

## GitHub Action

Add `.github/workflows/vouch.yml` to run `vouch` on pull requests and post surviving mutants and test smells as inline PR annotations via SARIF:

```yaml
name: vouch
on:
  pull_request:

permissions:
  contents: read
  security-events: write # required to upload SARIF annotations

jobs:
  vouch:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0 # base ref must be present for git diff

      - uses: actions/setup-node@v4
        with:
          node-version: "22"

      - run: npm ci # install your project's dependencies so tests can run

      - uses: slxca/vouch@v0.1.1
        with:
          base-ref: origin/${{ github.base_ref }}
```

### Action inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `base-ref` | `origin/main` | Git ref to compute the PR diff against |
| `sarif-file` | `vouch.sarif` | Output path for the SARIF 2.1.0 file |
| `upload-sarif` | `true` | Automatically upload `sarif-file` to GitHub Code Scanning |
| `no-mutation` | `false` | Run static guards only without diff-scoped mutation testing |

---

## Rules

| ID | Name | Reported when |
| :--- | :--- | :--- |
| `VCH001` | Test tampering | An existing test lost assertions, downgraded assertion strictness, or gained `.skip` / `.only` |
| `VCH002` | Error masking | A new `catch` / `except` handler is empty, comment-only, or logs without rethrowing/returning |
| `VCH003` | Oracle-less test | A new or modified test contains zero assertions and expects no error |
| `VCH004` | Tautological assertion | An assertion compares identical literals or self-references (e.g., `expect(x).toBe(x)`) |
| `VCH005` | Mock-only test | A test only asserts mock calls (`toHaveBeenCalled*`, `assert_called*`) without checking state or return values |
| `VCH006` | Surviving mutant | A mutation on changed production code was not killed by related tests |

**How `VCH006` scoring works:** Surviving mutants are reported only when the overall kill rate drops below `min_kill_rate`. Mutants that exceed the per-mutant timeout (`max(2s, baseline * 3)`) count as killed (catching infinite loops), while mutants whose runner invocation errors out are excluded from evaluation.

---

## Configuration (`.vouch.yml`)

All keys are optional; the values below show the defaults. Unknown keys are rejected.

```yaml
base_ref: origin/main          # git ref the diff is computed against
languages: [typescript, python]

guards:                        # set any guard to false to disable it
  test_tampering: true         # VCH001
  error_masking: true          # VCH002
  oracle_less_tests: true      # VCH003
  tautological_assertions: true  # VCH004
  mock_only_tests: true        # VCH005

mutation:
  enabled: true
  min_kill_rate: 0.8           # 0-1, share of evaluated mutants tests must kill
  max_runtime_seconds: 50      # wall-clock budget for the full mutation run
  concurrency: 3               # default: CPU count - 1 (minimum 1)
  operators:                   # default: all five
    - comparison_boundary      # < <-> <=, > <-> >=
    - equality_flip            # === <-> !==, == <-> !=
    - logical_negation         # negates if/elif conditions
    - arithmetic_shift         # + <-> -, * <-> /
    - boolean_literal          # true <-> false, True <-> False
```

---

## Escape hatch: `vouch-allow`

Suppress an intentional finding inline by providing a mandatory reason on the same line or the line immediately above:

```ts
// vouch-allow: retry backoff is verified end-to-end in integration tests
```

```python
# vouch-allow: legacy endpoint intentionally swallows malformed webhook payloads
```

A `vouch-allow` comment without a reason is ignored. Suppressed static findings are still recorded in SARIF (`inSource` suppression) for auditability without failing the gate. For `VCH006`, mutants intersecting the commented line or the immediately following line are skipped.

---

## Further documentation

* [ARCHITECTURE.md](ARCHITECTURE.md) — Pipeline stages, Tree-sitter test pairing, and worker sandbox isolation
* [LIMITATIONS.md](LIMITATIONS.md) — Known boundaries (equivalent mutants, dynamic reflection, integration-only paths)
* [CONTRIBUTING.md](CONTRIBUTING.md) — Local setup, strict lint/complexity rules, and PR guidelines
* [SECURITY.md](SECURITY.md) — Vulnerability reporting and security scope

## License & Support

Licensed under [Apache-2.0](LICENSE). If `vouch` saves your team review time or catches broken agent PRs, consider supporting maintenance via [GitHub Sponsors](https://github.com/sponsors/slxca).
