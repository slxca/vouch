# vouch — project rules

`vouch` is an Apache-2.0, deterministic PR quality gate for TypeScript/JavaScript and Python.
These rules are binding for every session and every subagent working in this repository.

## Project identity

- CLI binary: `vouch` with subcommands `vouch init` and `vouch check`.
- Config file: `.vouch.yml` at the repository root (snake_case keys).
- Escape-hatch comments (a reason is mandatory):
  - TS/JS: `// vouch-allow: <reason>`
  - Python: `# vouch-allow: <reason>`
- SARIF rule IDs: `VCH001`–`VCH006` (VCH001–VCH005 = static guards, VCH006 = surviving mutants).
- Canonical names for languages, guards, rule IDs and mutation operators live in
  `src/types/domain.ts`. Import them from there; never re-declare string literals elsewhere.

## Language and runtime

- TypeScript, ESM only (`"type": "module"`), `strict: true`, `noUncheckedIndexedAccess: true`.
- `NodeNext` module resolution: relative imports must use the `.js` extension.
- Node.js >= 20 at runtime (`engines`). Development needs Node >= 22.18 (vitest 5, tsup 9).
  `@types/node` is v22, so confirm a Node API exists in Node 20 before using it.
- Tests: Vitest (`tests/unit/**` mirrors `src/**`).
- CLI bundling: `tsup` (entry `src/cli/index.ts`, output `dist/cli/index.js`).
- TypeScript is pinned to 6.0.x because `typescript-eslint` does not support 7.x yet.

## Hard ESLint limits (zero warnings allowed)

| Rule                     | Limit                                           |
| ------------------------ | ----------------------------------------------- |
| `max-lines`              | 250 per file (imports and comments included)    |
| `max-lines-per-function` | 35 per function/method (blank lines, comments skipped) |
| `complexity`             | 6 (cyclomatic)                                  |
| `max-depth`              | 2 — prefer early-return guard clauses           |

- No `any`. No non-null assertions (`!`) — validate or narrow instead.
- These limits apply to tests too: split large `describe` blocks and test files instead of
  disabling rules. Never add `eslint-disable` comments to get around a limit.

## Readability

- Write straightforward, junior-developer-friendly code: descriptive names, small pure functions.
- Isolate side effects (disk, git, child processes, OS queries such as CPU count) behind small
  injectable interfaces so the core logic stays pure and unit-testable.
- Prefer returning data over mutating arguments; prefer `readonly` types for domain data.

## Documentation

- Concise TSDoc on every exported symbol.
- Inline comments only to explain non-obvious rules or tree-sitter AST edge cases.

## Verification

Run after every change and fix everything it reports before finishing:

```bash
npm run lint && npm run typecheck && npm test
```
