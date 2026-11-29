# Shell Scripts (Bash / PowerShell): Default Standard

**Baseline**: Google Shell Style Guide · ShellCheck rules · PowerShell Practice and Style guide (for PowerShell).

## Tooling (enforce in CI)

- ShellCheck for Bash; PSScriptAnalyzer for PowerShell.

## Rules

- MUST start Bash scripts with `#!/usr/bin/env bash` and `set -euo pipefail`.
- MUST quote variable expansions (`"$var"`), use `[[ ]]` for tests, and `$(...)` not backticks.
- MUST NOT pass untrusted input to `eval` or unquoted command lines.
- MUST NOT echo secrets; read them from the environment or a secret manager.
- SHOULD keep scripts under ~100 lines; beyond that, use a real language.
- SHOULD provide `--help` and fail with a clear message and non-zero exit code.
- PowerShell: MUST use `Set-StrictMode -Version Latest` and `$ErrorActionPreference = 'Stop'`; approved verbs for function names.
