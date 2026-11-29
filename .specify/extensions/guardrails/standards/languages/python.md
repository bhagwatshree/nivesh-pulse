# Python: Default Standard

**Baseline**: PEP 8 (style) · PEP 257 (docstrings) · PEP 484/PEP 604 (type hints) · OWASP ASVS for services.

## Tooling (enforce in CI)

- Ruff (lint + format) or Black + Ruff; mypy or pyright in strict mode for new packages.
- pytest + coverage; Bandit and pip-audit (or Safety/Snyk) for security.
- Dependencies pinned with a lock (uv, Poetry, pip-tools).

## Rules

- MUST follow PEP 8 naming: `snake_case` functions/variables, `PascalCase` classes, `UPPER_SNAKE_CASE` constants.
- MUST type-annotate public functions; MUST NOT use bare `except:`; catch specific exceptions.
- MUST NOT use mutable default arguments.
- MUST use context managers for files, locks, connections.
- MUST validate external input (pydantic or equivalent) at boundaries.
- MUST NOT use `eval`/`exec`, `pickle` on untrusted data, `yaml.load` without `SafeLoader`, or `subprocess` with `shell=True` and user input.
- SHOULD use `logging` (structured where possible), not `print`, in libraries and services.
- MUST support only Python versions that are still receiving security fixes.

## Review checklist

- [ ] Ruff/format and type checks pass
- [ ] No bare except, no mutable defaults, no unsafe deserialisation
- [ ] Dependencies locked and scanned
