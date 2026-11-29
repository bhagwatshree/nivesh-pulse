# Guardrails exceptions and baselines

Spec: `specs/002-guardrails-baseline`. Every waiver of a guardrail finding is
recorded here **and** at the point of use (inline `eslint-disable` with a
reason, or a commented `.gitleaks.toml` allowlist entry). Expired rows must be
fixed or renewed with a fresh reason at review time.

## Exceptions

| Rule | Location | Reason | Expires |
|---|---|---|---|
| `jsx-a11y/no-noninteractive-tabindex` | `src/App.tsx` (Glossary), `src/components/CandlestickChart.tsx` (2 chart-key tooltips) | Tooltip triggers are focusable on purpose so keyboard users can reveal the definition (WCAG 1.4.13). Better fix: give them an interactive role with `aria-describedby`. | 2027-02-27 |
| `security/detect-non-literal-fs-filename` | `scripts/**`, `**/*.test.ts` (rule off by config) | Build/CI scripts and tests use fixed, repo-local paths chosen by the maintainer; no user-controlled path reaches `fs`. | n/a (scoped by config) |
| `security/detect-object-injection` | repo-wide (rule off by config) | Flags every `obj[key]` in typed code; prototype pollution is covered by CodeQL and the boundary schemas. | n/a (scoped by config) |
| security.md: authorization on every request | `GET /evaluation/report` (spec 003) | Read-only route for the Track record screen, which has no sign-in, like the existing `/paper/report`. It returns simulated trades and public market data only; every write needs the shared secret and cannot overwrite. | 2027-02-27 |
| api-design.md: errors as `application/problem+json` | whole Worker incl. `/internal/evaluation/*` (spec 003) | Every route of the proxy answers with the existing `{ "error": "<code>" }` shape (plus `issues` paths on a 400). The evaluation routes follow it so clients handle one format. Moving the whole Worker to Problem Details is a joint change with its callers. | 2027-02-27 |
| api-design.md: pagination and rate limit | `GET /evaluation/report`, `GET /internal/evaluation/ledger` (spec 003) | Responses are bounded by design: one record per trading day, about 130 days in the six months, and the report returns one ranking only. The ledger needs the shared secret. Write bodies are capped at 256 KB. The public report has no extra rate limit beyond Cloudflare's edge; the existing `/paper/report` is the same. If the evaluation outgrows six months, add paging first. | 2027-02-27 |
| observability profile: OpenTelemetry, alerts as code | spec 003 evaluation jobs | No telemetry backend is configured; structured log events and job summaries are used instead (same scope as spec 002). | 2027-02-27 |
| gitleaks `generic-api-key` | `scripts/lib/evaluationSecrets.test.ts` (allowlisted by pattern in `.gitleaks.toml`) | Made-up canary strings (`SECRET-CANARY-…`, `TOKEN-CANARY-…`) used to prove no secret reaches a log or email. Not credentials; only that exact shape is allowed, not the file. | 2027-02-27 |
| `security/detect-unsafe-regex` | `scripts/ci/changed-coverage.ts` (1 line) | Linear regex on a single diff hunk-header line; two bounded digit runs, no nested quantifiers. | 2027-02-27 |

## Baselines and known gaps

| Item | Value | Note |
|---|---|---|
| Coverage baseline (2026-11-29, `npm run test:coverage`) | 51.5% lines, 140 tests | Measured over `src/engine`, `src/data`, `src/lib`, `scripts`, `server/upstox-proxy/src`. The gate applies to *changed* lines only (80%), not this global number. |
| React components and hooks | Not unit-tested | Excluded from the coverage gate. Follow-up: add a DOM test environment and component tests. |
| Worker bundle size | 17 KiB → 790 KiB raw / 124 KiB gzip | zod is bundled into the Worker. Well under Cloudflare's limits; if it ever matters, switch to `zod/mini` or valibot (plan R11). |
| `no-floating-promises` | Enabled as error (type-aware, app/scripts/proxy sources) | Not applied to test files and `scripts/ci`, which are outside the three tsconfig projects. |
| Strict compiler flags (`noUncheckedIndexedAccess`, `noImplicitOverride`) | Not enabled | Phase 2 (spec FR-015). |
| SBOM, licence review, commit-lint, second reviewer | Not in scope | See plan.md Complexity Tracking. |

## Notes

- Node pin: `.nvmrc` = 24 (Node 24 LTS; matches the version used for local development). The previous CI pin of 20 is end-of-life.
- The `tsconfig.scripts.json` check needed `DOM` lib and `vite/client` types because scripts import app code that uses `window` and `import.meta.env`.
- On Windows Git Bash, run `vitest` from PowerShell (or a shell whose cwd uses `D:\` casing); the `/d/...` cwd makes vitest load two copies of itself and fail with "Cannot read properties of undefined (reading 'config')".
