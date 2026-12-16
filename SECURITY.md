# Security Policy

## Supported Versions

Security fixes are backported only to the latest minor release line while `vouch` is in `0.x` development:

| Version | Supported          |
| ------- | ------------------ |
| 0.1.x   | :white_check_mark: |
| < 0.1.0 | :x:                |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues, discussions, or pull requests.

Instead, report vulnerabilities privately via GitHub Security Advisories:

- **Report URL:** https://github.com/slxca/vouch/security/advisories/new

Please include as much of the following as possible so the issue can be reproduced quickly:

- Affected `vouch` version and Node.js / OS environment
- A minimal reproduction repository, `.vouch.yml`, or crafted Git diff / file input
- Description of the security impact (for example, command injection via crafted file paths or Git refs, path traversal outside worker sandboxes, or privilege escalation)

### Response & Disclosure Timeline

- **Acknowledgment:** You can expect an initial response within **72 hours**.
- **Assessment & Updates:** Once reproduced, you will receive status updates at least every **7 days** while a fix is prepared.
- **Coordinated Disclosure:** If accepted, a patched release and advisory will be published before public details are shared. If declined (for example, if the behavior is intentional or out of scope), you will receive a clear explanation.

## Scope & Security Model

`vouch` inspects Git diffs and executes your repository's configured test runner (`vitest`, `jest`, or `pytest`) inside isolated temporary worker directories.

- **In scope:** Command injection in `git` or test-runner invocations, sandbox directory escapes, unintended modification of tracked repository files outside temporary sandboxes, and malicious SARIF output injection.
- **Out of scope:** Arbitrary code executed by a repository's own test suite when running `vouch check` (as running project tests is expected behavior; run untrusted PRs in isolated CI environments without sensitive secrets), as well as false positives or false negatives in AST smell rules (`VCH001`–`VCH006`), which should be filed as regular GitHub issues.
