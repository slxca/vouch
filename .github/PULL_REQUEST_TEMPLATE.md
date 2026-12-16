## Summary

<!-- Describe what this PR changes and why. Link the related issue if applicable. -->

Fixes #

## Type of Change

- [ ] Bug fix (non-breaking change fixing an issue)
- [ ] New deterministic guard rule or mutation operator
- [ ] Runner, CLI, or SARIF reporter improvement
- [ ] Documentation update (`README.md`, `ARCHITECTURE.md`, `LIMITATIONS.md`)
- [ ] Refactoring or test coverage improvement

## Quality & Architecture Checklist

- [ ] **Deterministic scope:** Changes require zero LLM API calls, external servers, or non-deterministic behavior.
- [ ] **Code limits:** All modified/added files stay within ESLint limits (`<= 250` lines per file, `<= 35` lines per function, cyclomatic complexity `<= 6`, nesting depth `<= 2`).
- [ ] **Tests added:** Unit and/or integration tests cover happy paths, boundary cases, and regressions.
- [ ] **Local verification passes:** `npm run lint && npm run typecheck && npm test && npm run build` exits with `0`.
- [ ] **Documentation updated:** `README.md`, `ARCHITECTURE.md`, or `LIMITATIONS.md` reflect any changed CLI flags, config keys, or rule behavior.

## AI Assistance & Contributor Disclosure

- [ ] I have personally reviewed every line of this diff and can explain every design and implementation decision in my own words.
- [ ] I confirm that this contribution is submitted under the terms of the [Apache License 2.0](LICENSE).
