# Contributing

Thanks for helping. vouch is deliberately small and deterministic; please keep it that way.

## Setup

Node.js >= 22.18 is needed for development (runtime support is Node >= 20).

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build
```

Run this before every PR. It must report nothing.

Integration tests in `tests/integration` build the CLI and run it on temporary git repositories. The Python ones need `pytest` on `PATH` and are skipped with a clear message otherwise.

## Rules

- TypeScript, ESM only, `strict`. Relative imports use the `.js` extension.
- No `any`, no non-null assertions (`!`), no `eslint-disable` comments.
- ESLint limits apply to source and tests: 250 lines per file, 35 lines per function, complexity 6, nesting depth 2. Split code instead of disabling a rule; prefer early returns.
- Canonical names for languages, guards, rule IDs and operators live in `src/types/domain.ts`. Import them; do not repeat string literals.
- Keep side effects (disk, git, child processes) behind small injectable interfaces so core logic stays pure and unit-testable.
- Every exported symbol gets a concise TSDoc comment. Add inline comments only for non-obvious rules or tree-sitter edge cases.
- Tests live in `tests/unit/**`, mirroring `src/**`. A new guard or operator needs tests for both a positive and a negative case.

## Pull requests

Keep PRs focused, describe the behaviour change, and include tests. By contributing you agree that your contribution is licensed under Apache-2.0.
