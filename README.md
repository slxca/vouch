# vouch

A deterministic quality gate for pull requests in TypeScript/JavaScript and Python.

## The problem

A green CI run only says that the tests passed. It does not say that the tests are any good. A PR can pass by weakening an assertion, skipping a test, swallowing an error, or adding a test that asserts nothing. This happens with human authors and, more often, with AI-generated changes that are optimized to make the build pass.

`vouch` looks only at the lines a PR changes and answers two questions:

1. **Were existing tests weakened, and do the new tests assert anything?** Five static guards, `VCH001`–`VCH005`.
2. **Would the tests notice if the changed code were wrong?** Diff-scoped mutation testing, `VCH006`. It makes small changes to the changed production lines (for example `>=` to `>`) and checks that the related tests fail.

There are no LLM calls, no network access and no randomness. The same diff gives the same result.

## Quickstart

Requires Node.js >= 20 and a git repository with a base branch to diff against.

```bash
npx vouch init     # writes a commented .vouch.yml
```

```bash
npx vouch check    # diffs against base_ref (default: origin/main)
```

Useful flags for `check`:

| Flag            | Effect                                                   |
| --------------- | -------------------------------------------------------- |
| `--base <ref>`  | Diff against this git ref instead of `base_ref`          |
| `--no-mutation` | Run the static guards only (fast)                        |
| `--json`        | Print a JSON report instead of the terminal summary      |
| `--sarif <path>`| Also write a SARIF 2.1.0 report                          |

Exit codes: `0` gate passed, `1` gate violation (or the unmodified tests already fail), `2` config or runtime error.

Mutation testing runs your test suite, so `vitest` (TypeScript/JavaScript) or `pytest` (Python) must work in the checkout. Runners are detected automatically.

## `.vouch.yml`

All keys are optional; the values shown are the defaults. Unknown keys are rejected.

```yaml
base_ref: origin/main          # git ref the diff is computed against
languages: [typescript, python]

guards:                        # set one to false to disable it
  test_tampering: true         # VCH001
  error_masking: true          # VCH002
  oracle_less_tests: true      # VCH003
  tautological_assertions: true  # VCH004
  mock_only_tests: true        # VCH005

mutation:
  enabled: true
  min_kill_rate: 0.8           # 0-1, share of evaluated mutants tests must kill
  max_runtime_seconds: 50      # wall-clock budget for the whole mutation run
  concurrency: 3               # default: CPU count - 1 (minimum 1)
  operators:                   # default: all five
    - comparison_boundary      # < <-> <=, > <-> >=
    - equality_flip            # === <-> !==, == <-> !=
    - logical_negation         # negates if/elif conditions
    - arithmetic_shift         # + <-> -, * <-> /
    - boolean_literal          # true <-> false, True <-> False
```

## Rules

| ID       | Name                   | Reported when                                                              |
| -------- | ---------------------- | -------------------------------------------------------------------------- |
| `VCH001` | Test tampering         | A test lost assertions, got weaker assertions, or is newly skipped/focused |
| `VCH002` | Error masking          | An error handler swallows the error (empty, comment-only, logging-only)    |
| `VCH003` | Oracle-less test       | A test has no assertions and expects no error                              |
| `VCH004` | Tautological assertion | An assertion can never fail                                                |
| `VCH005` | Mock-only test         | A test only verifies mock calls, never a result or state                   |
| `VCH006` | Surviving mutant       | A mutation of changed code was not caught by the related tests             |

`VCH006` findings are reported only when the kill rate is below `min_kill_rate`; a few survivors within the allowed budget do not fail the gate. Mutants that time out count as killed; mutants whose test run errors are not evaluated.

## Escape hatch: `vouch-allow`

Suppress a finding on purpose, with a mandatory reason:

```ts
// vouch-allow: the retry loop is exercised by the e2e suite
```

```python
# vouch-allow: legacy API, error is logged upstream
```

A comment without a reason does not suppress anything. Suppressed findings are still reported (SARIF `inSource` suppression) but do not fail the gate. For `VCH006`, mutants on the commented line or the line right after it are skipped.

## GitHub Action

```yaml
name: vouch
on: pull_request

permissions:
  contents: read
  security-events: write   # for the SARIF upload

jobs:
  vouch:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0     # the base ref must be present
      - run: npm ci          # your project's dependencies; tests must run
      - uses: <owner>/vouch@<ref>
```

The action builds vouch, runs `vouch check --base origin/<base branch> --sarif vouch.sarif`, and uploads the SARIF file to code scanning. Replace `<owner>/vouch@<ref>` with the repository and pinned ref you use.

## More

- [ARCHITECTURE.md](ARCHITECTURE.md): how the pipeline works
- [LIMITATIONS.md](LIMITATIONS.md): what vouch cannot do
- [CONTRIBUTING.md](CONTRIBUTING.md): development setup and rules

Licensed under [Apache-2.0](LICENSE).
